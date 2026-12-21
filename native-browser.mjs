// Browser regression for an actual native gRPC bidirectional call. No pairing
// credentials or build artifacts are written to disk. All traffic is local.
import { build } from "vite";
import { chromium } from "playwright-core";
import { createServer } from "node:http2";
import pb from "protobufjs";
import descriptor from "protobufjs/ext/descriptor.js";
import { frame } from "./src/lib/grpc-web.js";
import { startAgent } from "./public/relay-agent.mjs";
import assert from "node:assert/strict";
import { resolve } from "node:path";
const entry = resolve("native-fixture.jsx").replaceAll("\\", "/");
const output = await build({
  configFile: false,
  logLevel: "error",
  plugins: [
    {
      name: "native-fixture",
      resolveId(id) {
        if (id === entry) return id;
      },
      load(id) {
        if (id === entry)
          return 'import React from "react"; import {createRoot} from "react-dom/client"; import {GrpcTool} from "./src/components/GrpcTool.jsx"; createRoot(document.getElementById("app")).render(<GrpcTool agent={window.fixtureAgent}/>);';
      },
    },
  ],
  build: { write: false, rollupOptions: { input: entry } },
});
const chunks = output.output.filter((asset) => asset.type === "chunk");
const script = chunks.find((asset) => asset.isEntry);
const origin = "http://127.0.0.1:4167";
const echo = createServer();
const schema =
  'syntax="proto3"; package demo; message Msg{string name=1; map<string, int32> counts=2;} service Echo{rpc Chat(stream Msg) returns(stream Msg);}';
const serviceFile = descriptor.FileDescriptorProto.encode(
  pb.parse(schema).root.resolveAll().toDescriptor("proto3").file[0],
).finish();
echo.on("stream", (rpc, h) => {
  rpc.on("error", () => {});
  rpc.respond(
    { ":status": 200, "content-type": "application/grpc+proto" },
    { waitForTrailers: true },
  );
  rpc.on("wantTrailers", () => rpc.sendTrailers({ "grpc-status": "0" }));
  if (
    h[":path"] === "/grpc.reflection.v1.ServerReflection/ServerReflectionInfo"
  ) {
    const chunks = [];
    rpc.on("data", (chunk) => chunks.push(chunk));
    rpc.on("end", () => {
      const tag = Buffer.concat(chunks)[5];
      const w = pb.Writer.create();
      if (tag === 58)
        w.uint32(50)
          .fork()
          .uint32(10)
          .fork()
          .uint32(10)
          .string("demo.Echo")
          .ldelim()
          .ldelim();
      else if (tag === 34)
        w.uint32(34).fork().uint32(10).bytes(serviceFile).ldelim();
      else throw Error("Unknown reflection method");
      rpc.end(frame(w.finish()));
    });
    return;
  }
  assert.equal(h[":path"], "/demo.Echo/Chat");
  rpc.on("data", (chunk) => rpc.write(chunk));
  rpc.on("end", () => rpc.end());
});
await new Promise((resolve) => echo.listen(0, "127.0.0.1", resolve));
const base = "http://127.0.0.1:" + echo.address().port;
let agent, browser;
try {
  agent = await startAgent([base], 0);
  browser = await chromium.launch({ channel: "chrome" });
  const page = await browser.newPage();
  page.setDefaultTimeout(10000);
  await page.context().grantPermissions(["local-network-access"], { origin });
  await page.addInitScript(
    (a) => {
      window.fixtureAgent = a;
    },
    { code: agent.code, targets: agent.targets, port: agent.port },
  );
  // Only the test page is intercepted. Agent communication and HTTP/2 are real.
  await page.route(origin + "/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/")
      return route.fulfill({
        contentType: "text/html",
        headers: {
          "Content-Security-Policy":
            "default-src 'self'; connect-src http://127.0.0.1:*; style-src 'unsafe-inline'",
        },
        body:
          '<!doctype html><div id="app"></div><script type="module" src="/' +
          script.fileName +
          '"></script>',
      });
    const found = chunks.find((c) => "/" + c.fileName === path);
    return found
      ? route.fulfill({
          contentType: "application/javascript",
          body: found.code,
        })
      : route.fulfill({ status: 404 });
  });
  await page.goto(origin);
  await page.getByLabel("Transport").selectOption("native");
  await page.getByLabel("Method URL or server base URL").fill(base);
  await page.getByRole("button", { name: "Use server reflection" }).click();
  await page.getByLabel(/^Service/).selectOption("demo.Echo");
  await page.getByText(/counts · map<string, int32>/).waitFor();
  await page.getByLabel(/Load a local .proto file/).setInputFiles([
    {
      name: "chat.proto",
      mimeType: "text/plain",
      buffer: Buffer.from(
        'syntax="proto3"; package demo; import "msg.proto"; service Echo{rpc Chat(stream Msg) returns(stream Msg);}',
      ),
    },
    {
      name: "msg.proto",
      mimeType: "text/plain",
      buffer: Buffer.from(
        'syntax="proto3"; package demo; message Msg{string name=1;}',
      ),
    },
  ]);
  await page.getByLabel("Server base URL").fill(base);
  await page.getByLabel("JSON message").fill('{"name":"first"}');
  await page.getByRole("button", { name: "Invoke method" }).click();
  await page.getByText("Message 1", { exact: true }).click();
  await page
    .getByText(/"first"/)
    .first()
    .waitFor();
  await page.getByLabel("JSON message").fill('{"name":"second"}');
  await page.getByRole("button", { name: "Send message" }).click();
  await page.getByText("Message 2", { exact: true }).click();
  await page
    .getByText(/"second"/)
    .first()
    .waitFor();
  await page.getByRole("button", { name: "Finish stream" }).click();
  await page.getByText(/0 · OK/).waitFor();
  console.log("Chrome gRPC reflection, local imports, bidirectional messages and trailers passed");
} finally {
  await browser?.close();
  agent?.server.closeAllConnections();
  agent?.server.close();
  echo.close();
}
