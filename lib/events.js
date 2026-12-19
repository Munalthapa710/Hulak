import { EventEmitter } from "node:events";
import { head } from "@vercel/blob";
const bus = new EventEmitter();
bus.setMaxListeners(0);
const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const credential =
  process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
const headers = { Authorization: "Bearer " + credential };
export async function publish(id) {
  bus.emit(id);
  if (url && credential)
    await fetch(url + "/publish/relay-" + id + "/changed", {
      method: "POST",
      headers,
      signal: AbortSignal.timeout(2000),
    }).catch(() => {});
}
export async function stream(res, id, etag) {
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  const controller = new AbortController();
  const close = () => controller.abort();
  const send = () => {
    if (!controller.signal.aborted) res.write("data: changed\n\n");
  };
  res.once("close", close);
  bus.on(id, send);
  res.write("data: ready\n\n");
  const end = setTimeout(close, 48000);
  const heartbeat = setInterval(() => res.write(": keepalive\n\n"), 12000);
  let checking = false,
    connected = false,
    last = 0;
  const timer = setInterval(async () => {
    if (checking || Date.now() - last < (connected ? 20000 : 1800)) return;
    checking = true;
    last = Date.now();
    try {
      const current = await head("teams/" + id + ".json");
      if (current.etag !== etag) {
        etag = current.etag;
        send();
      }
    } catch {
    } finally {
      checking = false;
    }
  }, 1000);
  try {
    if (url && credential) {
      const upstream = await fetch(url + "/subscribe/relay-" + id, {
        method: "POST",
        headers: { ...headers, Accept: "text/event-stream" },
        signal: controller.signal,
      });
      if (upstream.ok) {
        let buffer = "";
        for await (const chunk of upstream.body.pipeThrough(
          new TextDecoderStream(),
        )) {
          buffer += chunk;
          const lines = buffer.split("\n");
          buffer = lines.pop();
          for (const line of lines)
            if (/^data:\s*(subscribe|message),/.test(line)) {
              connected = true;
              send();
            }
        }
      }
    }
    if (!controller.signal.aborted)
      await new Promise((resolve) =>
        controller.signal.addEventListener("abort", resolve, { once: true }),
      );
  } catch {
  } finally {
    clearInterval(timer);
    clearTimeout(end);
    clearInterval(heartbeat);
    bus.off(id, send);
    res.off("close", close);
    res.end();
  }
}
