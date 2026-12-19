export function channelURL(input, kind) {
  const url = new URL(input);
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  const protocols =
    kind === "MQTT"
      ? ["wss:", ...(local ? ["ws:"] : [])]
      : ["https:", ...(local ? ["http:"] : [])];
  if (
    !protocols.includes(url.protocol) ||
    url.username ||
    url.password ||
    url.hash
  )
    throw Error(
      "Use " +
        protocols[0] +
        "// without embedded credentials. Plaintext is limited to loopback.",
    );
  return url.href;
}
export async function sse(url, signal, emit, ready) {
  const res = await fetch(channelURL(url, "SSE"), {
    signal,
    headers: { Accept: "text/event-stream" },
    cache: "no-store",
    credentials: "omit",
    redirect: "error",
    referrerPolicy: "no-referrer",
  });
  if (
    !res.ok ||
    !res.body ||
    !res.headers
      .get("content-type")
      ?.toLowerCase()
      .startsWith("text/event-stream")
  ) {
    await res.body?.cancel();
    throw Error("Expected text/event-stream, received HTTP " + res.status);
  }
  ready();
  let buffer = "",
    data = [],
    event = "",
    id = "",
    size = 0;
  for await (const chunk of res.body.pipeThrough(new TextDecoderStream())) {
    buffer += chunk;
    if (buffer.length > 1048576) throw Error("Event line exceeds 1 MB.");
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop();
    for (const line of lines) {
      if (!line) {
        if (data.length) emit(event || "message", data.join("\n"), id);
        event = "";
        data = [];
        size = 0;
        continue;
      }
      if (line.startsWith(":")) continue;
      const i = line.indexOf(":"),
        name = i < 0 ? line : line.slice(0, i),
        value = i < 0 ? "" : line.slice(i + 1).replace(/^ /, "");
      size += line.length;
      if (size > 1048576) throw Error("Event exceeds 1 MB.");
      if (name === "event") event = value;
      if (name === "id" && !value.includes("\0")) id = value;
      if (name === "data") data.push(value);
    }
  }
}
export function mqttTopic(topic, writing = false) {
  if (
    !topic ||
    topic.length > 1024 ||
    topic.includes("\0") ||
    (writing && /[+#]/.test(topic))
  )
    throw Error("Choose a valid MQTT topic without wildcards when publishing.");
  return topic;
}
export async function channel(kind, input, options, signal, emit, ready, fail) {
  const url = channelURL(input, kind);
  if (kind === "SSE") {
    sse(url, signal, emit, ready).then(
      () => fail("Stream ended."),
      (e) => fail(e.message),
    );
    return null;
  }
  if (kind === "Socket.IO") {
    const { io } = await import("socket.io-client");
    signal.throwIfAborted();
    const socket = io(url, {
      transports: ["websocket"],
      path: options.path || "/socket.io",
      reconnection: false,
      timeout: 12000,
      forceNew: true,
      autoConnect: false,
    });
    signal.addEventListener("abort", () => socket.disconnect(), { once: true });
    socket.on("connect", ready);
    socket.on("connect_error", (e) => fail(e.message));
    socket.on("disconnect", (reason) => fail(reason));
    socket.onAny((event, ...args) => emit(event, JSON.stringify(args)));
    socket.connect();
    return (name, msg) => {
      if (!name.trim()) throw Error("Enter an event name.");
      let payload = msg;
      try {
        payload = JSON.parse(msg);
      } catch {}
      socket.emit(name, payload);
    };
  }
  const mqtt = await import("mqtt");
  signal.throwIfAborted();
  const client = mqtt.connect(url, {
    username: options.username || undefined,
    password: options.password || undefined,
    clean: true,
    reconnectPeriod: 0,
    connectTimeout: 12000,
    protocolVersion: 4,
  });
  signal.addEventListener("abort", () => client.end(true), { once: true });
  client.on("error", (e) => fail(e.message));
  client.on("close", () => fail("Broker closed the connection."));
  client.on("message", (topic, payload) =>
    emit(topic, new TextDecoder().decode(payload.subarray(0, 65536))),
  );
  client.on("connect", () =>
    client.subscribe(options.filter, { qos: options.qos }, (e, grants) =>
      e || grants?.some((g) => g.qos === 128)
        ? fail("Subscription rejected.")
        : ready(),
    ),
  );
  return (name, msg) =>
    client.publish(mqttTopic(name, true), msg, {
      qos: options.qos,
      retain: false,
    });
}
