(() => {
  const params = new URLSearchParams(location.search);
  history.replaceState(null, "", location.pathname);
  const state = params.get("state");
  if (!/^[A-Za-z0-9_-]{43}$/.test(state) || !window.BroadcastChannel) return;
  const channel = new BroadcastChannel("relay-pkce-" + state);
  channel.postMessage({
    state,
    code: params.get("code"),
    error: params.has("error"),
  });
  channel.close();
  setTimeout(() => window.close(), 250);
})();
