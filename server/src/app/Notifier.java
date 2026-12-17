package app;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Sends alert emails through an HTTP email provider (Resend by default).
 * Every message is also written to data/outbox.jsonl so a local install can inspect it.
 * With CURA_EMAIL_TRANSPORT=outbox and no API key, the outbox counts as delivery for local tests.
 */
final class Notifier {
  interface Transport {
    Result send(String from, String to, String subject, String text);
  }

  static final class Result {
    final boolean ok;
    final String error;
    final String id;

    Result(boolean ok, String error, String id) {
      this.ok = ok;
      this.error = error == null ? "" : error;
      this.id = id == null ? "" : id;
    }

    static Result ok(String id) {
      return new Result(true, "", id);
    }

    static Result fail(String error) {
      return new Result(false, error, "");
    }
  }

  private final Transport transport;
  private final Path outbox;
  private final boolean configured;
  private final boolean outboxOnly;
  private final String from;
  private final String provider;

  /** Production constructor: reads env. Without a key, messages still land in the outbox but report a failure. */
  static Notifier fromEnv(Path dataDir, String defaultFrom) {
    String key = trim(System.getenv("RESEND_API_KEY"));
    String from = trimOrDefault(System.getenv("CURA_EMAIL_FROM"), defaultFrom);
    String url = trimOrDefault(System.getenv("CURA_EMAIL_URL"), "https://api.resend.com/emails");
    boolean outboxMode = "outbox".equalsIgnoreCase(trim(System.getenv("CURA_EMAIL_TRANSPORT")));
    Path outbox = dataDir.resolve("outbox.jsonl");
    if (!key.isEmpty()) {
      return new Notifier(httpTransport(key, url), outbox, from, true, false, "resend");
    }
    if (outboxMode) {
      return new Notifier((f, t, s, b) -> Result.ok("outbox"), outbox, from, true, true, "outbox");
    }
    return new Notifier(null, outbox, from, false, false, "none");
  }

  /** Test or custom transport. The outbox is still written. */
  Notifier(Transport transport, Path outbox, String from, boolean configured) {
    this(transport, outbox, from, configured, false, "custom");
  }

  private Notifier(Transport transport, Path outbox, String from, boolean configured, boolean outboxOnly,
      String provider) {
    this.transport = transport;
    this.outbox = outbox;
    this.from = from;
    this.configured = configured;
    this.outboxOnly = outboxOnly;
    this.provider = provider;
  }

  boolean configured() {
    return configured;
  }

  String provider() {
    return provider;
  }

  String from() {
    return from;
  }

  Result send(String to, String subject, String text) {
    String error = "";
    Result result;
    if (!configured) {
      result = Result.fail("Email alerts are not set up on this server. Set RESEND_API_KEY or CURA_EMAIL_TRANSPORT=outbox.");
    } else if (outboxOnly) {
      result = Result.ok("outbox");
    } else {
      result = transport.send(from, to, subject, text);
    }
    writeOutbox(to, subject, text, result);
    return result;
  }

  private void writeOutbox(String to, String subject, String text, Result result) {
    try {
      if (outbox.getParent() != null) {
        Files.createDirectories(outbox.getParent());
      }
      Map<String, Object> entry = new LinkedHashMap<>();
      entry.put("at", Logic.nowIso());
      entry.put("from", from);
      entry.put("to", to);
      entry.put("subject", subject);
      entry.put("text", text);
      entry.put("provider", provider);
      entry.put("ok", result.ok);
      entry.put("error", result.error);
      entry.put("id", result.id);
      Files.writeString(
          outbox,
          Json.write(entry) + "\n",
          StandardCharsets.UTF_8,
          StandardOpenOption.CREATE,
          StandardOpenOption.APPEND);
    } catch (IOException error) {
      System.err.println("[cura] could not write the email outbox: " + error.getMessage());
    }
  }

  private static Transport httpTransport(String apiKey, String url) {
    HttpClient client = HttpClient.newBuilder()
        .connectTimeout(Duration.ofSeconds(8))
        .followRedirects(HttpClient.Redirect.NEVER)
        .build();
    return (from, to, subject, text) -> {
      Map<String, Object> body = new LinkedHashMap<>();
      body.put("from", from);
      body.put("to", java.util.List.of(to));
      body.put("subject", subject);
      body.put("text", text);
      String payload = Json.write(body);
      String lastError = "The email provider could not send the message.";
      for (int attempt = 1; attempt <= 3; attempt++) {
        try {
          HttpRequest request = HttpRequest.newBuilder(URI.create(url))
              .timeout(Duration.ofSeconds(15))
              .header("Authorization", "Bearer " + apiKey)
              .header("Content-Type", "application/json")
              .POST(HttpRequest.BodyPublishers.ofString(payload))
              .build();
          HttpResponse<String> response = client.send(request, HttpResponse.BodyHandlers.ofString());
          int status = response.statusCode();
          if (status >= 200 && status <= 299) {
            String id = "";
            try {
              Map<String, Object> root = Json.object(Json.parse(response.body()));
              id = Json.text(root, "id") == null ? "" : Json.text(root, "id");
            } catch (RuntimeException ignored) {
              // The message was accepted; the id is optional.
            }
            return Result.ok(id);
          }
          if (status == 429 || status >= 500) {
            lastError = "The email provider is busy (HTTP " + status + ").";
          } else {
            lastError = "The email provider refused the message (HTTP " + status + "). Check RESEND_API_KEY and CURA_EMAIL_FROM.";
            return Result.fail(lastError);
          }
        } catch (IOException error) {
          lastError = "The email provider could not be reached.";
        } catch (InterruptedException error) {
          Thread.currentThread().interrupt();
          return Result.fail("Sending the email was interrupted.");
        }
        if (attempt < 3) {
          try {
            Thread.sleep(attempt == 1 ? 400L : 1000L);
          } catch (InterruptedException error) {
            Thread.currentThread().interrupt();
            return Result.fail("Sending the email was interrupted.");
          }
        }
      }
      return Result.fail(lastError);
    };
  }

  private static String trim(String value) {
    return value == null ? "" : value.trim();
  }

  private static String trimOrDefault(String value, String fallback) {
    return value == null || value.isBlank() ? fallback : value.trim();
  }
}
