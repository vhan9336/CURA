package app;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;

/** Start CURA: a small Java server for the safety companion. */
public final class Main {
  private Main() {}

  public static void main(String[] args) throws Exception {
    int port = intEnv("PORT", 8080);
    if (args.length > 0) {
      try {
        port = Integer.parseInt(args[0]);
      } catch (NumberFormatException error) {
        System.err.println("Usage: java app.Main [port]");
        System.exit(2);
      }
    }
    String host = env("CURA_HOST", "127.0.0.1");
    Path dataDir = Path.of(env("CURA_DATA_DIR", "data")).toAbsolutePath().normalize();
    Path webDir = Path.of(env("CURA_WEB_DIR", "web")).toAbsolutePath().normalize();
    Files.createDirectories(dataDir);

    if (!Files.isRegularFile(webDir.resolve("index.html"))) {
      System.err.println("CURA cannot start: no index.html in " + webDir);
      System.err.println("Run the server from the repository root, or set CURA_WEB_DIR.");
      System.exit(1);
    }

    Store store;
    try {
      store = new Store(dataDir.resolve("users.json"));
    } catch (IOException error) {
      System.err.println("CURA cannot read " + dataDir.resolve("users.json") + ": " + error.getMessage());
      System.exit(1);
      return;
    }
    Waitlist waitlist;
    try {
      waitlist = new Waitlist(dataDir.resolve("waitlist.json"));
    } catch (IOException error) {
      System.err.println("CURA cannot read " + dataDir.resolve("waitlist.json") + ": " + error.getMessage());
      System.exit(1);
      return;
    }
    Sessions sessions = new Sessions(Sessions.loadOrCreateSecret(dataDir.resolve("session.key")));
    AssistantClient assistant = new AssistantClient(
        System.getenv("GROQ_API_KEY"),
        env("CURA_MODEL", "openai/gpt-oss-20b"),
        env("CURA_GROQ_URL", "https://api.groq.com/openai/v1"));
    Notifier notifier = Notifier.fromEnv(dataDir, env("CURA_EMAIL_FROM", "CURA <onboarding@resend.dev>"));
    int grace = intEnv("CURA_ALERT_GRACE_MINUTES", 15);
    String publicUrl = env("CURA_PUBLIC_URL", "");

    Api api = Api.start(store, waitlist, sessions, assistant, notifier, webDir, host, port, grace, publicUrl);
    Runtime.getRuntime().addShutdownHook(new Thread(api::stop));
    System.out.println("CURA is running at http://localhost:" + api.port() + "/");
    System.out.println("Accounts: " + store.file());
    System.out.println("Waitlist: " + waitlist.file() + " (" + waitlist.size() + " emails)");
    System.out.println("Digital helper: " + (assistant.configured() ? "configured" : "off (set GROQ_API_KEY)"));
    System.out.println("Email alerts: " + (notifier.configured()
        ? "configured (" + notifier.provider() + ")"
        : "off (set RESEND_API_KEY, or CURA_EMAIL_TRANSPORT=outbox for local tests)"));
    Thread.currentThread().join();
  }

  private static String env(String key, String fallback) {
    String value = System.getenv(key);
    return value == null || value.isBlank() ? fallback : value.trim();
  }

  private static int intEnv(String key, int fallback) {
    try {
      return Integer.parseInt(env(key, String.valueOf(fallback)));
    } catch (NumberFormatException error) {
      return fallback;
    }
  }
}
