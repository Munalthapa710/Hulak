import React, { useState, useEffect } from "react";
import { createPortal } from "react-dom";

// The browser may offer installation before the workspace has loaded.
let pendingInstall;
window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  pendingInstall = event;
});
window.addEventListener("appinstalled", () => {
  pendingInstall = null;
});

export function InstallWebApp({ system }) {
  const [showHelp, setShowHelp] = useState(false);
  const [installed, setInstalled] = useState(false);
  useEffect(() => {
    const done = () => setInstalled(true);
    window.addEventListener("appinstalled", done);
    return () => window.removeEventListener("appinstalled", done);
  }, []);
  if (!system || installed || /Electron\//.test(navigator.userAgent) ||
      matchMedia("(display-mode: standalone)").matches) return null;

  async function install() {
    const offer = pendingInstall;
    pendingInstall = null;
    if (offer) {
      try {
        await offer.prompt();
        return;
      } catch {
        // A browser can expire the one-time offer.
      }
    }
    setShowHelp(true);
  }

  return (
    <>
      <button className="installWebApp outline" onClick={install} title="Install Hulak as a web app">
        Install web app
      </button>
      {showHelp && createPortal(
        <dialog className="relayConfirm" ref={(el) => el?.showModal()} onClose={() => setShowHelp(false)} aria-label="Install Hulak">
          <strong>Install Hulak as a web app</strong>
          <p>Open Hulak in its own window without downloading a desktop installer. Internet access is required.</p>
          {system === "macOS" && (
            <p><b>Safari on macOS Sonoma or later:</b> Choose File → Add to Dock.</p>
          )}
          <p><b>Chrome or Edge:</b> Open this site in a regular window and choose Install from the address bar or browser menu. If it’s already installed, open Hulak from your apps.</p>
          <form method="dialog" className="relayConfirmActions">
            <button className="primary">Done</button>
          </form>
        </dialog>,
        document.body,
      )}
    </>
  );
}
