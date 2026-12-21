const extensions = new Map([
  ["application/json", "json"],
  ["text/plain", "txt"],
  ["text/csv", "csv"],
  ["image/png", "png"],
  ["image/jpeg", "jpg"],
  ["image/webp", "webp"],
  ["image/gif", "gif"],
  ["application/pdf", "pdf"],
  ["application/zip", "zip"],
]);

export async function readResponse(
  response,
  usesVault,
  redact,
  download = false,
) {
  const large = download && !usesVault;
  const chunks = [];
  let size = 0;
  if (response.body) {
    const reader = response.body.getReader();
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > (large ? 25000000 : 2000000)) {
          await reader.cancel();
          if (large) throw Error("Response exceeds the 25 MB download limit.");
          throw Error("Response exceeds the 2 MB preview limit.");
        }
        chunks.push(value);
      }
    } finally {
      reader.releaseLock();
    }
  }
  const type = (response.headers.get("content-type") || "")
    .split(";")[0]
    .trim()
    .toLowerCase();
  const bytes = new Blob(chunks, { type: "application/octet-stream" });
  if (size > 2000000)
    return {
      file: bytes,
      size,
      mime: type,
      downloadOnly: true,
      filename: "response." + (extensions.get(type) || "bin"),
      raw: "Response saved to file. Preview and response scripts are limited to 2 MB.",
    };
  const raw = redact(await bytes.text());
  // Vault responses must never retain unredacted bytes, even for downloads.
  if (usesVault)
    return {
      raw,
      size,
      file: new Blob([raw], { type: "text/plain" }),
      filename: "response-redacted.txt",
    };
  const binary =
    /^(image\/|audio\/|video\/|font\/|application\/(octet-stream|pdf|zip|gzip|wasm)$)/.test(
      type,
    ) || raw.includes("\0");
  const extension = extensions.get(type) || (binary ? "bin" : "txt");
  let hex;
  if (binary && size) {
    const sample = new Uint8Array(await bytes.slice(0, 512).arrayBuffer());
    const lines = [];
    for (let i = 0; i < sample.length; i += 16) {
      const row = sample.slice(i, i + 16);
      const digits = Array.from(row, (b) =>
        b.toString(16).padStart(2, "0"),
      ).join(" ");
      const ascii = Array.from(row, (b) =>
        b >= 32 && b < 127 ? String.fromCharCode(b) : ".",
      ).join("");
      lines.push(
        i.toString(16).padStart(6, "0") +
          "   " +
          digits.padEnd(47) +
          "   " +
          ascii,
      );
    }
    hex = lines.join("\n");
  }
  return {
    raw,
    size,
    mime: type,
    file: bytes,
    filename: "response." + extension,
    hex,
  };
}
