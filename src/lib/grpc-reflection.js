import pb from "protobufjs";
import descriptor from "protobufjs/ext/descriptor.js";
import { parseSchema, readDescriptor, serviceMethods } from "./grpc-schema.js";
import { sendGrpc } from "./grpc-web.js";

// The reflection RPC is bidirectional. One request followed by a half-close
// gives one response and a complete dependency set on a fresh stream.
const [wire] = parseSchema(`
  syntax="proto3";
  message Query { string symbol=4; string list=7; }
  message Files { repeated bytes file=1; }
  message ServiceName { string name=1; }
  message Services { repeated ServiceName service=1; }
  message Failure { int32 code=1; string message=2; }
  message Answer { Files files=4; Services names=6; Failure error=7; }
  service Reflection { rpc Info(Query) returns(Answer); }
`);
const symbolPattern = /^[A-Za-z_]\w*(?:\.[A-Za-z_]\w*)*$/;

function decode(files, symbol) {
  if (!files?.length || files.length > 64)
    throw Error("Expected 1 to 64 protobuf descriptors.");
  descriptor.root.resolveAll();
  const budget = { left: 50000, descriptor: true };
  const file = files.map((encoded) => {
    const bytes = Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0));
    return readDescriptor(descriptor.FileDescriptorProto, bytes, budget);
  });
  const root = pb.Root.fromDescriptor({ file }, { keepCase: true });
  const selected = serviceMethods(root).filter((m) =>
    m.path.startsWith("/" + symbol + "/"),
  );
  if (!selected.length) throw Error("No methods found on this service.");
  return selected;
}

export async function reflectService(
  { endpoint, agent, metadata, symbol },
  signal,
) {
  const url = new URL(endpoint);
  if (
    url.pathname !== "/" ||
    url.search ||
    url.hash ||
    url.username ||
    url.password
  )
    throw Error(
      "Use a server base URL without credentials, parameters or fragments.",
    );
  if (
    symbol !== undefined &&
    (!symbolPattern.test(symbol) || symbol.length > 512)
  )
    throw Error("Select a valid service name.");
  const basePath = url.pathname.replace(/\/+$/, "");
  for (const version of ["v1", "v1alpha"]) {
    url.pathname =
      basePath +
      "/grpc.reflection." +
      version +
      ".ServerReflection/ServerReflectionInfo";
    const reply = await sendGrpc(
      {
        native: true,
        agent,
        metadata,
        endpoint: url.href,
        codec: wire,
        payload: JSON.stringify(symbol ? { symbol } : { list: "" }),
      },
      signal,
    );
    if (reply.code === 12 && version === "v1") continue;
    if (reply.code !== 0)
      throw Error(
        "Reflection " +
          reply.label +
          (reply.message ? " · " + reply.message.slice(0, 200) : ""),
      );
    const result = JSON.parse(reply.body);
    if (result.error)
      throw Error(
        "Reflection failed · " +
          (result.error.message || result.error.code || "Unknown error"),
      );
    if (symbol) return decode(result.files?.file, symbol);
    const names = new Set();
    for (const { name } of result.names?.service || []) {
      if (
        name?.length <= 512 &&
        symbolPattern.test(name) &&
        !/^grpc\.reflection\.v1(?:alpha)?\.ServerReflection$/.test(name)
      )
        names.add(name);
      if (names.size > 1000) throw Error("More than 1,000 services returned.");
    }
    if (!names.size) throw Error("No services advertised by this server.");
    return [...names].sort();
  }
}
