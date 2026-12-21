import "../styles/dialogs.css";

function showDialog(message, initialValue, isPrompt) {
  return new Promise((resolve) => {
    const previousFocus = document.activeElement;
    const dialog = document.createElement("dialog");
    dialog.className = "relayConfirm";
    dialog.setAttribute("aria-labelledby", "relay-confirm-message");
    const form = document.createElement("form");
    form.method = "dialog";
    const title = document.createElement("strong");
    title.textContent = isPrompt ? "Enter details" : "Please confirm";
    const text = document.createElement("p");
    text.id = "relay-confirm-message";
    text.textContent = message;
    form.append(title, text);
    let input;
    if (isPrompt) {
      input = document.createElement("input");
      input.setAttribute("aria-label", message);
      input.value = String(initialValue ?? "");
      form.append(input);
    }
    const actions = document.createElement("div");
    actions.className = "relayConfirmActions";
    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.textContent = "Cancel";
    const accept = document.createElement("button");
    accept.type = "submit";
    accept.className = "primary";
    accept.textContent = "Confirm";
    actions.append(cancel, accept);
    form.append(actions);
    dialog.append(form);
    document.body.append(dialog);
    let accepted = false;
    cancel.addEventListener("click", () => dialog.close());
    form.addEventListener("submit", () => { accepted = true; });
    dialog.addEventListener("close", () => {
      const value = accepted ? (isPrompt ? input.value : true) : (isPrompt ? null : false);
      dialog.remove();
      if (previousFocus?.isConnected) previousFocus.focus();
      resolve(value);
    }, { once: true });
    dialog.showModal();
    if (input) { input.focus(); input.select(); } else cancel.focus();
  });
}

export const confirmDialog = (message) => showDialog(message, "", false);
export const promptDialog = (message, initialValue = "") => showDialog(message, initialValue, true);
