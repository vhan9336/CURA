package app;

import com.sun.net.httpserver.Headers;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.URI;
import java.net.URLDecoder;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.Executors;

/** HTTP surface: JSON API under /api and static files for the browser app. */
final class Api {
  static final String SESSION_COOKIE = "cura_session";
  private static final int MAX_BODY = 32 * 1024;

  private final Store store;
  private final Waitlist waitlist;
  private final Sessions sessions;
  private final AssistantClient assistant;
  private final RateLimiter limiter = new RateLimiter();
  private final Path webRoot;
  private final HttpServer server;

  private Api(Store store, Waitlist waitlist, Sessions sessions, AssistantClient assistant, Path webRoot,
      String host, int port) throws IOException {
    this.store = store;
    this.waitlist = waitlist;
    this.sessions = sessions;
    this.assistant = assistant;
    this.webRoot = webRoot.toAbsolutePath().normalize();
    this.server = HttpServer.create(new InetSocketAddress(InetAddress.getByName(host), port), 0);
    this.server.createContext("/", this::handle);
    this.server.setExecutor(Executors.newFixedThreadPool(8));
    this.server.start();
  }

  static Api start(
      Store store, Waitlist waitlist, Sessions sessions, AssistantClient assistant, Path webRoot,
      String host, int port) throws IOException {
    return new Api(store, waitlist, sessions, assistant, webRoot, host, port);
  }

  int port() {
    return server.getAddress().getPort();
  }

  void stop() {
    server.stop(0);
  }

  private void handle(HttpExchange exchange) {
    try {
      addSecurityHeaders(exchange);
      String path = exchange.getRequestURI().getPath();
      if (path == null || path.isEmpty()) {
        path = "/";
      }
      if (path.startsWith("/api/")) {
        handleApi(exchange, path);
      } else if (path.equals("/") || path.equals("/index.html")) {
        servePage(exchange, "index.html");
      } else if (path.equals("/waitlist") || path.equals("/waitlist/")) {
        servePage(exchange, "waitlist.html");
      } else {
        serveStatic(exchange, path);
      }
    } catch (ApiError error) {
      safeError(exchange, error.status, error.getMessage(), error.field);
    } catch (Json.ParseException error) {
      safeError(exchange, 400, "Send a valid JSON object.");
    } catch (Exception error) {
      System.err.println("[cura] request failed: " + error.getClass().getSimpleName());
      safeError(exchange, 500, "Something went wrong on the server.");
    } finally {
      exchange.close();
    }
  }

  private void handleApi(HttpExchange exchange, String path) throws IOException {
    String method = exchange.getRequestMethod().toUpperCase(Locale.ROOT);
    checkOrigin(exchange);

    switch (path) {
      case "/api/health" -> {
        requireMethod(method, "GET");
        sendJson(exchange, 200, mapOf("status", "ok"));
      }
      case "/api/session" -> {
        requireMethod(method, "GET");
        session(exchange);
      }
      case "/api/register" -> {
        requireMethod(method, "POST");
        register(exchange);
      }
      case "/api/login" -> {
        requireMethod(method, "POST");
        login(exchange);
      }
      case "/api/logout" -> {
        requireMethod(method, "POST");
        logout(exchange);
      }
      case "/api/state" -> {
        requireMethod(method, "GET");
        state(exchange);
      }
      case "/api/history" -> {
        requireMethod(method, "GET");
        history(exchange);
      }
      case "/api/checkin" -> {
        requireMethod(method, "POST");
        checkin(exchange);
      }
      case "/api/schedule" -> {
        requireMethod(method, "POST");
        schedule(exchange);
      }
      case "/api/profile" -> {
        requireMethod(method, "POST");
        profile(exchange);
      }
      case "/api/intro-seen" -> {
        requireMethod(method, "POST");
        introSeen(exchange);
      }
      case "/api/waitlist" -> {
        requireMethod(method, "POST");
        waitlist(exchange);
      }
      case "/api/assistant/chat" -> {
        requireMethod(method, "POST");
        assistant(exchange);
      }
      case "/api/dev/version" -> {
        requireMethod(method, "GET");
        devVersion(exchange);
      }
      default -> sendError(exchange, 404, "No such API route.");
    }
  }

  // ----- account endpoints ------------------------------------------------

  /** Local-only last-modified stamp so an open tab can refresh itself in development. */
  private void devVersion(HttpExchange exchange) throws IOException {
    if (!exchange.getRemoteAddress().getAddress().isLoopbackAddress()) {
      throw new ApiError(404, "No such API route.");
    }
    long version = 0;
    try (var paths = Files.walk(webRoot)) {
      version = paths
          .filter(Files::isRegularFile)
          .mapToLong(path -> {
            try {
              return Files.getLastModifiedTime(path).toMillis();
            } catch (IOException error) {
              return 0;
            }
          })
          .max()
          .orElse(0);
    }
    sendJson(exchange, 200, mapOf("version", version));
  }

  private void session(HttpExchange exchange) throws IOException {
    String username = currentUser(exchange);
    Map<String, Object> info = username == null ? null : store.get(username);
    Map<String, Object> body = new LinkedHashMap<>();
    body.put("user", info == null ? null : userPayload(username, info));
    body.put("serverNow", Logic.nowIso());
    sendJson(exchange, 200, body);
  }

  private void register(HttpExchange exchange) throws IOException {
    if (!limiter.allow(clientKey(exchange) + ":register", 5, 60_000)) {
      throw new ApiError(429, "Too many sign-up attempts. Wait a minute and try again.");
    }
    Map<String, Object> body = readObject(exchange);
    String username = Logic.blankToEmpty(Json.text(body, "username"));
    String password = Json.text(body, "password");
    String email = Logic.blankToEmpty(Json.text(body, "email"));
    String phone = Logic.blankToEmpty(Json.text(body, "phone"));
    String contact1 = Logic.blankToEmpty(Json.text(body, "contact1"));
    String contact2 = Logic.blankToEmpty(Json.text(body, "contact2"));

    checkField("username", Logic.usernameError(username));
    checkField("password", Logic.passwordError(password));
    checkField("email", Logic.emailError(email));
    checkField("phone", Logic.phoneError(phone));
    checkField("contact1", Logic.contactError(contact1));
    checkField("contact2", Logic.contactError(contact2));
    if (store.exists(username)) {
      checkField("username", "That username is already taken. Log in instead.");
    }

    Map<String, Object> info = new LinkedHashMap<>();
    info.put("password", Store.hashPassword(password));
    info.put("email", email);
    info.put("phone", phone);
    info.put("e_contact1", contact1);
    info.put("e_contact2", contact2);
    info.put("intro_shown", false);
    info.put("created_at", Logic.nowIso());
    info.put("last_prompt_at", Logic.nowIso());
    info.put("checkin_history", new ArrayList<>());

    try {
      store.create(username, info);
    } catch (IllegalStateException error) {
      checkField("username", error.getMessage());
    } catch (IOException error) {
      throw new ApiError(500, "The account could not be saved. Try again.");
    }

    setSessionCookie(exchange, username);
    Map<String, Object> saved = store.get(username);
    Map<String, Object> out = new LinkedHashMap<>();
    out.put("user", userPayload(username, saved));
    out.put("serverNow", Logic.nowIso());
    sendJson(exchange, 201, out);
  }

  private void login(HttpExchange exchange) throws IOException {
    if (!limiter.allow(clientKey(exchange) + ":login", 10, 60_000)) {
      throw new ApiError(429, "Too many login attempts. Wait a minute and try again.");
    }
    Map<String, Object> body = readObject(exchange);
    String username = Logic.blankToEmpty(Json.text(body, "username"));
    String password = Json.text(body, "password");
    if (username.isEmpty() || password == null || password.isEmpty()) {
      throw new ApiError(400, "Enter your username and password.");
    }

    Map<String, Object> info = store.get(username);
    boolean valid = info != null && Store.verifyPassword(password, info.get("password"));
    if (!valid) {
      throw new ApiError(401, "That username and password do not match.");
    }

    try {
      store.update(username, saved -> saved.put("last_prompt_at", Logic.nowIso()));
    } catch (IOException error) {
      throw new ApiError(500, "The session could not be started. Try again.");
    }

    setSessionCookie(exchange, username);
    Map<String, Object> fresh = store.get(username);
    Map<String, Object> out = new LinkedHashMap<>();
    out.put("user", userPayload(username, fresh));
    out.put("serverNow", Logic.nowIso());
    sendJson(exchange, 200, out);
  }

  private void logout(HttpExchange exchange) throws IOException {
    Headers headers = exchange.getResponseHeaders();
    headers.add("Set-Cookie", Sessions.cookie(SESSION_COOKIE, "", 0) + secureSuffix(exchange));
    sendJson(exchange, 200, mapOf("ok", true));
  }

  private void state(HttpExchange exchange) throws IOException {
    Map<String, Object> info = requireUser(exchange);
    if (info == null) {
      return;
    }
    String username = Json.text(info, "__name");
    String wakeText = Json.text(info, "wakeup_time");
    String bedText = Json.text(info, "bedtime_time");
    var wake = Logic.parseTime(wakeText);
    var bed = Logic.parseTime(bedText);
    OffsetDateTime now = OffsetDateTime.now().withNano(0);
    var lastPrompt = Logic.parseInstant(Json.text(info, "last_prompt_at"));

    List<Map<String, String>> events = store.history(username);
    OffsetDateTime lastCheckin = null;
    List<Map<String, String>> todayEvents = new ArrayList<>();
    for (Map<String, String> event : events) {
      var at = Logic.parseInstant(event.get("at"));
      if (at == null) {
        continue;
      }
      if (lastCheckin == null || at.isAfter(lastCheckin)) {
        lastCheckin = at;
      }
      if (at.toLocalDate().equals(now.toLocalDate())) {
        Map<String, String> today = new LinkedHashMap<>();
        today.put("kind", event.getOrDefault("kind", "routine"));
        today.put("at", event.get("at"));
        todayEvents.add(today);
      }
    }

    boolean due = wake != null && bed != null
        && Logic.checkinDue(now, wake, bed, lastPrompt, lastCheckin);
    OffsetDateTime next = Logic.nextCheckinAt(now, wake, bed, lastPrompt, lastCheckin);
    if (due) {
      String stamp = now.toString();
      try {
        store.update(username, saved -> saved.put("last_prompt_at", stamp));
      } catch (IOException error) {
        throw new ApiError(500, "The check-in state could not be saved.");
      }
    }

    long todayCount = store.countToday(username, LocalDate.now(ZoneId.systemDefault()));
    Map<String, Object> schedule = null;
    if (wake != null && bed != null) {
      schedule = mapOf("wakeup", String.format("%02d:%02d", wake.getHour(), wake.getMinute()),
          "bedtime", String.format("%02d:%02d", bed.getHour(), bed.getMinute()));
    }
    Map<String, Object> body = new LinkedHashMap<>();
    body.put("checkinDue", due);
    body.put("schedule", schedule);
    body.put("todayCount", todayCount);
    body.put("todayEvents", todayEvents);
    body.put("lastCheckinAt", lastCheckin == null ? null : lastCheckin.toString());
    body.put("nextCheckinAt", next == null ? null : next.toString());
    body.put("serverNow", now.toString());
    sendJson(exchange, 200, body);
  }

  private void history(HttpExchange exchange) throws IOException {
    Map<String, Object> info = requireUser(exchange);
    if (info == null) {
      return;
    }
    String username = Json.text(info, "__name");
    List<Map<String, String>> events = store.history(username);
    Map<String, Object> body = new LinkedHashMap<>();
    body.put("events", events);
    body.put("total", events.size());
    sendJson(exchange, 200, body);
  }

  private void checkin(HttpExchange exchange) throws IOException {
    Map<String, Object> info = requireUser(exchange);
    if (info == null) {
      return;
    }
    String username = Json.text(info, "__name");
    Map<String, Object> body = readObject(exchange);
    String kind = Logic.blankToEmpty(Json.text(body, "kind"));
    if (!kind.equals("routine") && !kind.equals("sound")) {
      throw new ApiError(400, "Check-in kind must be routine or sound.");
    }
    try {
      store.recordCheckin(username, kind, Logic.nowIso());
    } catch (IOException error) {
      throw new ApiError(500, "The check-in could not be saved. Try again.");
    }
    sendJson(exchange, 200, mapOf("ok", true, "total", store.history(username).size()));
  }

  private void schedule(HttpExchange exchange) throws IOException {
    Map<String, Object> info = requireUser(exchange);
    if (info == null) {
      return;
    }
    String username = Json.text(info, "__name");
    Map<String, Object> body = readObject(exchange);
    String wakeup = Logic.blankToEmpty(Json.text(body, "wakeup"));
    String bedtime = Logic.blankToEmpty(Json.text(body, "bedtime"));
    String problem = Logic.scheduleError(wakeup, bedtime);
    if (problem != null) {
      throw new ApiError(400, problem);
    }
    try {
      store.update(username, saved -> {
        saved.put("wakeup_time", wakeup);
        saved.put("bedtime_time", bedtime);
      });
    } catch (IOException error) {
      throw new ApiError(500, "The schedule could not be saved. Try again.");
    }
    sendJson(exchange, 200, mapOf("user", userPayload(username, store.get(username))));
  }

  private void profile(HttpExchange exchange) throws IOException {
    Map<String, Object> info = requireUser(exchange);
    if (info == null) {
      return;
    }
    String username = Json.text(info, "__name");
    Map<String, Object> body = readObject(exchange);
    String email = Logic.blankToEmpty(Json.text(body, "email"));
    String phone = Logic.blankToEmpty(Json.text(body, "phone"));
    String contact1 = Logic.blankToEmpty(Json.text(body, "contact1"));
    String contact2 = Logic.blankToEmpty(Json.text(body, "contact2"));

    checkField("email", Logic.emailError(email));
    checkField("phone", Logic.phoneError(phone));
    checkField("contact1", Logic.contactError(contact1));
    checkField("contact2", Logic.contactError(contact2));

    try {
      store.update(username, saved -> {
        saved.put("email", email);
        saved.put("phone", phone);
        saved.put("e_contact1", contact1);
        saved.put("e_contact2", contact2);
      });
    } catch (IOException error) {
      throw new ApiError(500, "The contact details could not be saved. Try again.");
    }
    sendJson(exchange, 200, mapOf("user", userPayload(username, store.get(username))));
  }

  private void introSeen(HttpExchange exchange) throws IOException {
    Map<String, Object> info = requireUser(exchange);
    if (info == null) {
      return;
    }
    String username = Json.text(info, "__name");
    try {
      store.update(username, saved -> saved.put("intro_shown", true));
    } catch (IOException error) {
      throw new ApiError(500, "The welcome state could not be saved.");
    }
    sendJson(exchange, 200, mapOf("ok", true));
  }

  /** Public route: the preview site collects emails for the app release. */
  private void waitlist(HttpExchange exchange) throws IOException {
    if (!limiter.allow(clientKey(exchange) + ":waitlist", 5, 60_000)) {
      throw new ApiError(429, "Too many sign-ups from this device. Wait a minute and try again.");
    }
    Map<String, Object> body = readObject(exchange);
    String email = Logic.blankToEmpty(Json.text(body, "email"));
    checkField("email", Logic.waitlistEmailError(email));

    boolean added;
    try {
      added = waitlist.add(email);
    } catch (IOException error) {
      throw new ApiError(500, "The email could not be saved. Try again.");
    }
    Map<String, Object> out = new LinkedHashMap<>();
    out.put("ok", true);
    out.put("added", added);
    out.put("position", waitlist.position(email));
    sendJson(exchange, added ? 201 : 200, out);
  }

  private void assistant(HttpExchange exchange) throws IOException {
    Map<String, Object> info = requireUser(exchange);
    if (info == null) {
      return;
    }
    if (!limiter.allow(clientKey(exchange) + ":chat", 10, 60_000)) {
      throw new ApiError(429, "The digital helper is busy. Wait a moment and try again.");
    }

    Map<String, Object> body = readObject(exchange);
    Object rawMessages = body.get("messages");
    if (!(rawMessages instanceof List<?> list) || list.isEmpty() || list.size() > 12) {
      throw new ApiError(400, "Provide between 1 and 12 chat messages.");
    }

    List<Map<String, String>> messages = new ArrayList<>();
    for (Object item : list) {
      if (!(item instanceof Map<?, ?> raw)) {
        throw new ApiError(400, "Each message must be an object.");
      }
      Object roleValue = raw.get("role");
      Object contentValue = raw.get("content");
      if (!(roleValue instanceof String role) || !(role.equals("user") || role.equals("assistant"))) {
        throw new ApiError(400, "Message role must be user or assistant.");
      }
      if (!(contentValue instanceof String content)) {
        throw new ApiError(400, "Message content must be text.");
      }
      String trimmed = content.trim();
      if (trimmed.isEmpty() || trimmed.length() > 4000) {
        throw new ApiError(400, "Message content must be 1 to 4000 characters.");
      }
      Map<String, String> message = new LinkedHashMap<>();
      message.put("role", role);
      message.put("content", trimmed);
      messages.add(message);
    }

    try {
      String reply = assistant.reply(messages);
      sendJson(exchange, 200, mapOf("reply", reply));
    } catch (AssistantClient.Failure failure) {
      sendError(exchange, failure.status, failure.userMessage);
    }
  }

  // ----- helpers ----------------------------------------------------------

  /** Adds the internal account name, verifies the session, and reports 401. */
  private Map<String, Object> requireUser(HttpExchange exchange) throws IOException {
    String username = currentUser(exchange);
    if (username == null) {
      sendError(exchange, 401, "Please log in to continue.");
      return null;
    }
    Map<String, Object> info = store.get(username);
    if (info == null) {
      clearSessionCookie(exchange);
      sendError(exchange, 401, "This account no longer exists.");
      return null;
    }
    info.put("__name", username);
    return info;
  }

  private String currentUser(HttpExchange exchange) {
    String header = exchange.getRequestHeaders().getFirst("Cookie");
    String token = Sessions.cookies(header).get(SESSION_COOKIE);
    return sessions.verify(token);
  }

  private void setSessionCookie(HttpExchange exchange, String username) {
    String token = sessions.create(username);
    exchange.getResponseHeaders()
        .add("Set-Cookie", Sessions.cookie(SESSION_COOKIE, token, (int) Sessions.TTL_SECONDS)
            + secureSuffix(exchange));
  }

  private void clearSessionCookie(HttpExchange exchange) {
    exchange.getResponseHeaders()
        .add("Set-Cookie", Sessions.cookie(SESSION_COOKIE, "", 0) + secureSuffix(exchange));
  }

  private Map<String, Object> userPayload(String username, Map<String, Object> info) {
    Map<String, Object> out = new LinkedHashMap<>();
    out.put("name", username);
    out.put("email", stringOrEmpty(info.get("email")));
    out.put("phone", stringOrEmpty(info.get("phone")));
    List<String> contacts = new ArrayList<>();
    for (String key : new String[] {"e_contact1", "e_contact2"}) {
      String value = stringOrEmpty(info.get(key));
      if (!value.isEmpty()) {
        contacts.add(value);
      }
    }
    out.put("contacts", contacts);
    var wake = Logic.parseTime(stringOrEmpty(info.get("wakeup_time")));
    var bed = Logic.parseTime(stringOrEmpty(info.get("bedtime_time")));
    if (wake != null && bed != null) {
      out.put("schedule", mapOf(
          "wakeup", String.format("%02d:%02d", wake.getHour(), wake.getMinute()),
          "bedtime", String.format("%02d:%02d", bed.getHour(), bed.getMinute())));
    } else {
      out.put("schedule", null);
    }
    out.put("introShown", Boolean.TRUE.equals(info.get("intro_shown")));
    return out;
  }

  private static String stringOrEmpty(Object value) {
    return value instanceof String text ? text : "";
  }

  private Map<String, Object> readObject(HttpExchange exchange) throws IOException {
    String type = exchange.getRequestHeaders().getFirst("Content-Type");
    if (type == null || !type.toLowerCase(Locale.ROOT).startsWith("application/json")) {
      throw new ApiError(415, "Send this request as JSON.");
    }
    byte[] bytes = exchange.getRequestBody().readNBytes(MAX_BODY + 1);
    if (bytes.length > MAX_BODY) {
      throw new ApiError(413, "That request is too large.");
    }
    if (bytes.length == 0) {
      throw new ApiError(400, "Send a JSON object.");
    }
    return Json.object(Json.parse(new String(bytes, StandardCharsets.UTF_8)));
  }

  private static void checkField(String field, String message) {
    if (message != null) {
      throw new ApiError(400, message, field);
    }
  }

  private void checkOrigin(HttpExchange exchange) {
    if (exchange.getRequestMethod().equalsIgnoreCase("GET")
        || exchange.getRequestMethod().equalsIgnoreCase("HEAD")) {
      return;
    }
    String origin = exchange.getRequestHeaders().getFirst("Origin");
    if (origin == null || origin.isBlank() || origin.equals("null")) {
      if ("null".equals(origin)) {
        throw new ApiError(403, "This request came from an untrusted origin.");
      }
      return;
    }
    String host = exchange.getRequestHeaders().getFirst("Host");
    try {
      String originHost = URI.create(origin).getRawAuthority();
      if (host == null || originHost == null || !originHost.equalsIgnoreCase(host)) {
        throw new ApiError(403, "This request came from an untrusted origin.");
      }
    } catch (IllegalArgumentException error) {
      throw new ApiError(403, "This request came from an untrusted origin.");
    }
  }

  private void servePage(HttpExchange exchange, String name) throws IOException {
    Path file = webRoot.resolve(name);
    if (!Files.isRegularFile(file)) {
      sendText(exchange, 404, "The web build is missing " + name + ".");
      return;
    }
    String html = Files.readString(file, StandardCharsets.UTF_8);
    html = html.replace("{{CANONICAL}}", canonicalBase(exchange));
    byte[] bytes = html.getBytes(StandardCharsets.UTF_8);
    exchange.getResponseHeaders().set("Content-Type", "text/html; charset=utf-8");
    exchange.getResponseHeaders().set("Cache-Control", "no-store");
    boolean head = exchange.getRequestMethod().equalsIgnoreCase("HEAD");
    exchange.sendResponseHeaders(200, head ? -1 : bytes.length);
    if (!head) {
      try (OutputStream out = exchange.getResponseBody()) {
        out.write(bytes);
      }
    }
  }

  private void serveStatic(HttpExchange exchange, String path) throws IOException {
    if (!exchange.getRequestMethod().equalsIgnoreCase("GET")
        && !exchange.getRequestMethod().equalsIgnoreCase("HEAD")) {
      exchange.getResponseHeaders().set("Allow", "GET, HEAD");
      sendText(exchange, 405, "Method not allowed.");
      return;
    }
    String decoded;
    try {
      decoded = URLDecoder.decode(path, StandardCharsets.UTF_8);
    } catch (IllegalArgumentException error) {
      sendText(exchange, 400, "Bad path.");
      return;
    }
    if (decoded.contains("..") || decoded.contains("\\") || decoded.startsWith("/.")) {
      sendText(exchange, 404, "Not found.");
      return;
    }
    Path target = webRoot.resolve(decoded.substring(1)).normalize();
    if (!target.startsWith(webRoot) || !Files.isRegularFile(target)) {
      sendText(exchange, 404, "Not found.");
      return;
    }
    if (target.getFileName().toString().startsWith(".")) {
      sendText(exchange, 404, "Not found.");
      return;
    }
    byte[] bytes = Files.readAllBytes(target);
    String type = mimeType(target.getFileName().toString());
    if (type.equals("application/vnd.android.package-archive")) {
      exchange.getResponseHeaders().set("Content-Disposition", "attachment; filename=\"cura.apk\"");
    }
    if (type.equals("text/html; charset=utf-8")
        || type.equals("application/xml; charset=utf-8")
        || type.equals("text/plain; charset=utf-8")) {
      String text = new String(bytes, StandardCharsets.UTF_8)
          .replace("{{CANONICAL}}", canonicalBase(exchange))
          .replace("{{HOST}}", hostBase(exchange));
      bytes = text.getBytes(StandardCharsets.UTF_8);
    }
    exchange.getResponseHeaders().set("Content-Type", type);
    exchange.getResponseHeaders().set("Cache-Control", "no-cache");
    boolean head = exchange.getRequestMethod().equalsIgnoreCase("HEAD");
    exchange.sendResponseHeaders(200, head ? -1 : bytes.length);
    if (!head) {
      try (OutputStream out = exchange.getResponseBody()) {
        out.write(bytes);
      }
    }
  }

  private void addSecurityHeaders(HttpExchange exchange) {
    Headers headers = exchange.getResponseHeaders();
    headers.set("X-Content-Type-Options", "nosniff");
    headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
    headers.set("X-Frame-Options", "DENY");
    headers.set("Permissions-Policy", "camera=(), geolocation=(), microphone=(self)");
    headers.set("Content-Security-Policy",
        "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; "
            + "font-src 'self'; connect-src 'self'; media-src 'self'; object-src 'none'; "
            + "base-uri 'none'; form-action 'self'; frame-ancestors 'none'");
  }

  private static void requireMethod(String method, String expected) {
    if (!method.equals(expected)) {
      throw new ApiError(405, "Use " + expected + " for this route.");
    }
  }

  private static void sendJson(HttpExchange exchange, int status, Object payload) {
    try {
      byte[] bytes = Json.write(payload).getBytes(StandardCharsets.UTF_8);
      Headers headers = exchange.getResponseHeaders();
      headers.set("Content-Type", "application/json; charset=utf-8");
      headers.set("Cache-Control", "no-store");
      exchange.sendResponseHeaders(status, bytes.length);
      try (OutputStream out = exchange.getResponseBody()) {
        out.write(bytes);
      }
    } catch (IOException error) {
      // The client went away.
    }
  }

  private static void sendError(HttpExchange exchange, int status, String message) {
    sendError(exchange, status, message, null);
  }

  private static void sendError(HttpExchange exchange, int status, String message, String field) {
    Map<String, Object> body = new LinkedHashMap<>();
    body.put("error", message);
    if (field != null) {
      body.put("field", field);
    }
    sendJson(exchange, status, body);
  }

  private static void safeError(HttpExchange exchange, int status, String message) {
    safeError(exchange, status, message, null);
  }

  private static void safeError(HttpExchange exchange, int status, String message, String field) {
    try {
      sendError(exchange, status, message, field);
    } catch (RuntimeException ignored) {
      // A partial response is already on the wire.
    }
  }

  private static void sendText(HttpExchange exchange, int status, String message) {
    try {
      byte[] bytes = message.getBytes(StandardCharsets.UTF_8);
      exchange.getResponseHeaders().set("Content-Type", "text/plain; charset=utf-8");
      exchange.sendResponseHeaders(status, bytes.length);
      try (OutputStream out = exchange.getResponseBody()) {
        out.write(bytes);
      }
    } catch (IOException ignored) {
      // The client went away.
    }
  }

  private String canonicalBase(HttpExchange exchange) {
    String proto = exchange.getRequestHeaders().getFirst("X-Forwarded-Proto");
    String host = hostBase(exchange);
    if (proto == null || proto.isBlank()) {
      proto = (host.startsWith("localhost") || host.startsWith("127.") || host.startsWith("[::1]"))
          ? "http" : "https";
    }
    return proto + "://" + host + "/";
  }

  private String hostBase(HttpExchange exchange) {
    String host = exchange.getRequestHeaders().getFirst("Host");
    if (host == null || !host.matches("[A-Za-z0-9.:\\[\\]-]{1,120}")) {
      return "localhost:" + port();
    }
    String forwarded = exchange.getRequestHeaders().getFirst("X-Forwarded-Host");
    if (forwarded != null && forwarded.matches("[A-Za-z0-9.:\\[\\]-]{1,120}")) {
      host = forwarded;
    }
    return host;
  }

  private String secureSuffix(HttpExchange exchange) {
    String proto = exchange.getRequestHeaders().getFirst("X-Forwarded-Proto");
    return "https".equalsIgnoreCase(proto) ? "; Secure" : "";
  }

  private static String clientKey(HttpExchange exchange) {
    try {
      return exchange.getRemoteAddress().getAddress().getHostAddress();
    } catch (RuntimeException error) {
      return "unknown";
    }
  }

  private static Map<String, Object> mapOf(Object... pairs) {
    Map<String, Object> map = new LinkedHashMap<>();
    for (int i = 0; i + 1 < pairs.length; i += 2) {
      map.put(String.valueOf(pairs[i]), pairs[i + 1]);
    }
    return map;
  }

  private static String mimeType(String name) {
    String lower = name.toLowerCase(Locale.ROOT);
    if (lower.endsWith(".html")) return "text/html; charset=utf-8";
    if (lower.endsWith(".css")) return "text/css; charset=utf-8";
    if (lower.endsWith(".js") || lower.endsWith(".mjs")) return "text/javascript; charset=utf-8";
    if (lower.endsWith(".json")) return "application/json; charset=utf-8";
    if (lower.endsWith(".svg")) return "image/svg+xml";
    if (lower.endsWith(".png")) return "image/png";
    if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
    if (lower.endsWith(".webp")) return "image/webp";
    if (lower.endsWith(".ico")) return "image/x-icon";
    if (lower.endsWith(".txt")) return "text/plain; charset=utf-8";
    if (lower.endsWith(".xml")) return "application/xml; charset=utf-8";
    if (lower.endsWith(".webmanifest")) return "application/manifest+json";
    if (lower.endsWith(".apk")) return "application/vnd.android.package-archive";
    return "application/octet-stream";
  }

    private static final class ApiError extends RuntimeException {
    private static final long serialVersionUID = 1L;
    final int status;
    final String field;

    ApiError(int status, String message) {
      this(status, message, null);
    }

    ApiError(int status, String message, String field) {
      super(message);
      this.status = status;
      this.field = field;
    }
  }
}
