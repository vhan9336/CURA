// Development convenience: an open localhost tab reloads when a web file is saved.
// The server only answers /api/dev/version for loopback requests.

const local =
  location.hostname === "localhost" ||
  location.hostname === "127.0.0.1" ||
  location.hostname === "[::1]";

if (local) {
  let known = null;
  window.setInterval(async () => {
    try {
      const response = await fetch("/api/dev/version", { cache: "no-store" });
      if (!response.ok) {
        return;
      }
      const data = await response.json();
      const version = Number(data?.version) || 0;
      if (known === null) {
        known = version;
        return;
      }
      if (version !== known) {
        window.location.reload();
      }
    } catch (error) {
      // Reload support is optional; the app works without it.
    }
  }, 1200);
}
