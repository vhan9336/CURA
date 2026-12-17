package app;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** Proxy for the digital helper. The API key stays on this server. */
final class AssistantClient {
  static final String SYSTEM_PROMPT = """
      You are the embedded helper for CURA, a personal safety and check-in app.
      Help only with:
      1. How CURA works: routine check-ins, schedules, sound-level alerts, history, trusted contacts, email alerts.
      2. Wake-up and bedtime times. When the user gives two clear times, the app shows its own Apply button.
         Never claim that you changed a setting yourself, and never ask for a password or full phone numbers.
      3. Finding nearby pharmacies or urgent care when asked.
      4. Calm, supportive information about stress and loneliness.

      Decline unrelated requests politely. Keep replies short, warm and plain.
      You are not an emergency service. If someone may be in danger, say to contact
      local emergency services now. Never claim to send messages, call anyone, or
      monitor the user. Do not give medical diagnoses or dosing advice.
      """;
  private static final Duration CONNECT_TIMEOUT = Duration.ofSeconds(10);
  private static final Duration REQUEST_TIMEOUT = Duration.ofSeconds(35);

  static final class Failure extends Exception {
    private static final long serialVersionUID = 1L;
    final int status;
    final String userMessage;

    Failure(int status, String userMessage) {
      super(userMessage);
      this.status = status;
      this.userMessage = userMessage;
    }
  }

  private final HttpClient client = HttpClient.newBuilder()
      .connectTimeout(CONNECT_TIMEOUT)
      .followRedirects(HttpClient.Redirect.NEVER)
      .build();
  private final String apiKey;
  private final String model;
  private final String baseUrl;

  AssistantClient(String apiKey, String model, String baseUrl) {
    this.apiKey = apiKey == null ? "" : apiKey.trim();
    this.model = model == null || model.isBlank() ? "openai/gpt-oss-20b" : model.trim();
    this.baseUrl = baseUrl == null || baseUrl.isBlank()
        ? "https://api.groq.com/openai/v1"
        : baseUrl.trim().replaceAll("/+$", "");
  }

  boolean configured() {
    return !apiKey.isEmpty();
  }

  String reply(List<Map<String, String>> messages) throws Failure {
    return reply(messages, "");
  }

  /** context is short read-only facts about the account, built by the server. Never includes secrets. */
  String reply(List<Map<String, String>> messages, String context) throws Failure {
    if (!configured()) {
      throw new Failure(503, "The digital helper is not available on this server yet.");
    }

    List<Object> wireMessages = new ArrayList<>();
    Map<String, Object> system = new LinkedHashMap<>();
    system.put("role", "system");
    system.put("content", context == null || context.isBlank()
        ? SYSTEM_PROMPT
        : SYSTEM_PROMPT + "\n\nRead-only facts about this user. Use them only to answer this user:\n" + context);
    wireMessages.add(system);
    wireMessages.addAll(messages);

    Map<String, Object> body = new LinkedHashMap<>();
    body.put("model", model);
    body.put("temperature", 0.3);
    body.put("messages", wireMessages);

    HttpRequest request = HttpRequest.newBuilder(URI.create(baseUrl + "/chat/completions"))
        .timeout(REQUEST_TIMEOUT)
        .header("Authorization", "Bearer " + apiKey)
        .header("Content-Type", "application/json")
        .POST(HttpRequest.BodyPublishers.ofString(Json.write(body)))
        .build();

    HttpResponse<String> response;
    try {
      response = client.send(request, HttpResponse.BodyHandlers.ofString());
    } catch (IOException error) {
      throw new Failure(502, "The digital helper could not reach its AI provider. Try again shortly.");
    } catch (InterruptedException error) {
      Thread.currentThread().interrupt();
      throw new Failure(502, "The digital helper was interrupted. Try again.");
    }

    if (response.statusCode() == 429) {
      throw new Failure(429, "The digital helper is busy. Wait a moment and try again.");
    }
    if (response.statusCode() < 200 || response.statusCode() > 299) {
      throw new Failure(502, "The digital helper's AI provider could not complete that request.");
    }

    String reply;
    try {
      Map<String, Object> root = Json.object(Json.parse(response.body()));
      List<Object> choices = Json.array(root.get("choices"));
      if (choices.isEmpty()) {
        throw new IllegalStateException("No choices.");
      }
      Map<String, Object> choice = Json.object(choices.get(0));
      Map<String, Object> message = Json.object(choice.get("message"));
      reply = Json.text(message, "content");
    } catch (RuntimeException error) {
      throw new Failure(502, "The digital helper returned an empty response.");
    }

    if (reply == null) {
      throw new Failure(502, "The digital helper returned an empty response.");
    }
    reply = reply
        .replaceAll("(?s) think.*?", "")
        .replaceAll("(?s)<thinking>.*?</thinking>", "")
        .trim();
    if (reply.isEmpty()) {
      throw new Failure(502, "The digital helper returned an empty response.");
    }
    if (reply.length() > 8000) {
      reply = reply.substring(0, 8000).trim();
    }
    return reply;
  }
}
