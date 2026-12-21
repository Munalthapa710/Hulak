import { build } from "./core.js";
import { expand } from "./variables.js";

const sessions = new WeakMap();
const encoder = new TextEncoder();
export const lockAfter = 5 * 60 * 1000;
export function vaultKey(account) {
  return "relay-vault-v1:" + account;
}
function random(length) {
  return crypto.getRandomValues(new Uint8Array(length));
}
function pack(bytes) {
  let s = "";
  for (const byte of bytes) s += String.fromCharCode(byte);
  return btoa(s);
}
const unpack = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

async function derive(password, salt) {
  const bytes = encoder.encode(password);
  try {
    const material = await crypto.subtle.importKey(
      "raw",
      bytes,
      "PBKDF2",
      false,
      ["deriveKey"],
    );
    return await crypto.subtle.deriveKey(
      { name: "PBKDF2", salt, iterations: 600000, hash: "SHA-256" },
      material,
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"],
    );
  } finally {
    bytes.fill(0);
  }
}
export function normalizeOrigin(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw Error("Enter an exact origin such as https://api.example.com.");
  }
  const local = ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname);
  if (
    (url.protocol !== "https:" && !(url.protocol === "http:" && local)) ||
    url.username ||
    url.password ||
    url.hostname.includes("*") ||
    url.pathname !== "/" ||
    url.search ||
    url.hash
  )
    throw Error(
      "Use an HTTPS origin without a path, wildcard, credentials or query. HTTP is limited to loopback.",
    );
  return url.origin;
}
function validate(rows) {
  if (!Array.isArray(rows) || rows.length > 100)
    throw Error("Use at most 100 secrets.");
  const names = new Set();
  return rows.map(({ name, value, origin }) => {
    if (
      typeof name !== "string" ||
      !/^[-A-Za-z0-9_.]{1,80}$/.test(name) ||
      names.has(name)
    )
      throw Error(
        "Use unique names with letters, numbers, periods, underscores or hyphens.",
      );
    names.add(name);
    if (
      typeof value !== "string" ||
      !value ||
      value.length > 8192 ||
      /[\r\n]|\{\{/.test(value)
    )
      throw Error(
        "Use a single literal value of up to 8192 characters without nested variables.",
      );
    return { name, origin: normalizeOrigin(origin), value };
  });
}
function get(vault) {
  const state = sessions.get(vault);
  if (!state || Date.now() >= state.expires) {
    lockVault(vault);
    throw Error("Unlock your local vault to continue.");
  }
  return state;
}
export function lockVault(vault) {
  const state = sessions.get(vault);
  if (state) {
    state.rows.length = 0;
    state.key = null;
    sessions.delete(vault);
  }
}
export function metadata(vault) {
  return get(vault).rows.map(({ name, origin }) => ({ name, origin }));
}
export async function unlockVault(account, password, storage = localStorage) {
  if (!crypto.subtle)
    throw Error("Use HTTPS or localhost to access your vault.");
  const keyName = vaultKey(account),
    snapshot = storage.getItem(keyName);
  if (snapshot === null && password.length < 12)
    throw Error("Use a passphrase with at least 12 characters.");
  const vault = {};
  try {
    const record = snapshot === null ? null : JSON.parse(snapshot);
    const salt = record ? unpack(record.salt) : random(16);
    const key = await derive(password, salt);
    let rows = [];
    if (record) {
      const bytes = new Uint8Array(
        await crypto.subtle.decrypt(
          {
            name: "AES-GCM",
            iv: unpack(record.iv),
            additionalData: encoder.encode(keyName),
          },
          key,
          unpack(record.payload),
        ),
      );
      try {
        rows = validate(JSON.parse(new TextDecoder().decode(bytes)));
      } finally {
        bytes.fill(0);
      }
    }
    sessions.set(vault, {
      keyName,
      key,
      storage,
      rows,
      salt,
      snapshot,
      expires: Date.now() + lockAfter,
    });
  } catch {
    throw Error("Could not unlock. Check the passphrase and local vault data.");
  }
  if (snapshot === null) await saveVault(vault, []);
  return vault;
}
async function saveVault(vault, entries) {
  const state = get(vault),
    rows = validate(entries),
    iv = random(12),
    bytes = encoder.encode(JSON.stringify(rows));
  const snapshot = state.snapshot;
  try {
    const encrypted = await crypto.subtle.encrypt(
      { name: "AES-GCM", iv, additionalData: encoder.encode(state.keyName) },
      state.key,
      bytes,
    );
    get(vault);
    if (snapshot !== state.storage.getItem(state.keyName))
      throw Error("The vault changed in another tab. Lock and reopen it.");
    const record = JSON.stringify({
      salt: pack(state.salt),
      iv: pack(iv),
      payload: pack(new Uint8Array(encrypted)),
    });
    state.storage.setItem(state.keyName, record);
    state.snapshot = record;
    state.rows = rows;
  } finally {
    bytes.fill(0);
  }
}
export async function saveSecret(vault, entry) {
  const rows = get(vault).rows.filter((r) => r.name !== entry.name);
  await saveVault(vault, [...rows, entry]);
}
export async function removeSecret(vault, name) {
  await saveVault(
    vault,
    get(vault).rows.filter((r) => r.name !== name),
  );
}

// Return a request-scoped expansion dictionary. Secret getters are non-enumerable
// so ordinary object spreads, JSON serialization and scripts never receive them.
export function buildVaultRequest(
  vault,
  r,
  vars = {},
  auth,
  collectionAuth,
  files,
) {
  const ordinary = Object.fromEntries(
    Object.entries(vars).filter(([key]) => !key.startsWith("vault:")),
  );
  const forbidden = new Proxy(ordinary, {
    getOwnPropertyDescriptor(target, k) {
      if (typeof k === "string" && k.startsWith("vault:"))
        throw Error(
          "Vault secrets cannot be used in URLs or query parameters.",
        );
      return Reflect.getOwnPropertyDescriptor(target, k);
    },
  });
  const chosen = !auth || auth.type === "inherit" ? collectionAuth : auth;
  if (chosen?.type === "apiKey" && chosen.location === "query") {
    expand(chosen.name || "", forbidden);
    expand(chosen.value || "", forbidden);
  }
  const used = new Set();
  let origin;
  const guarded = new Proxy(ordinary, {
    getOwnPropertyDescriptor(target, k) {
      if (typeof k === "string" && k.startsWith("vault:"))
        return { configurable: true, enumerable: false };
      return Reflect.getOwnPropertyDescriptor(target, k);
    },
    get(target, k) {
      if (typeof k !== "string" || !k.startsWith("vault:")) return target[k];
      const record = get(vault).rows.find((row) => row.name === k.slice(6));
      if (!record) throw Error("The requested vault secret was not found.");
      origin ??= new URL(expand(r.url, forbidden)).origin;
      if (record.origin !== origin)
        throw Error(
          "This vault secret is not allowed for the destination origin.",
        );
      used.add(record.value);
      return record.value;
    },
  });
  let url, opts;
  try {
    [url, opts] = build(r, guarded, auth, collectionAuth, files, forbidden);
  } catch (e) {
    if (used.size)
      throw Error(
        "Check the vault references, destination and request format.",
      );
    throw e;
  }
  if (used.size) {
    if (new URL(url).origin !== origin)
      throw Error("The request origin changed during expansion.");
    opts.redirect = "error";
  }
  const redact = (text) => {
    for (const v of used) text = text.replaceAll(v, "[REDACTED]");
    return text;
  };
  return [url, opts, !!used.size, redact];
}
