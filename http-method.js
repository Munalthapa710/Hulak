// Methods that can be used by the browser composer. The paired agent and
// script broker deliberately retain their narrower, independent allowlists.
export function composerMethod(method) {
  return (
    typeof method === "string" &&
    /^[A-Z][A-Z0-9_-]{0,31}$/.test(method) &&
    !["CONNECT", "TRACE", "TRACK"].includes(method)
  );
}
