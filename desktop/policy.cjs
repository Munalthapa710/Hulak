const APP_URL = "https://hulak.munalthapa710.com.np/";

// The application and its sign-in providers require HTTPS. In particular,
// remote pages must never navigate the shell to local files or OS protocols.
function allowedNavigation(value) {
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}

function allowedPopup(value) {
  return value === "about:blank" || allowedNavigation(value);
}

module.exports = { APP_URL, allowedNavigation, allowedPopup };
