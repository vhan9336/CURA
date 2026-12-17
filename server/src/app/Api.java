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
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;

/** HTTP surface: JSON API under /api and static files for the browser app. */
final class Api {
  static final String SESSION_COOKIE = "cura_session";
  private static final int MAX_BODY = 32 * 1024;
  private static final String PUBLIC_SITE_BASE = "https://cura.vihaan-111011.workers.dev/";
  private static final String CRISIS_REPLY = """
      I'm really sorry you are feeling this way. I cannot help with an emergency. Please call your local emergency \
      number now, or contact a crisis line from the Resources page. If you can, reach out to a trusted person near \
      you right now. You are not alone.""";

  private final Store store;
  private final Waitlist waitlist;
  private final Sessions sessions;
  private final AssistantClient assistant;
  private final Notifier notifier;
  private final AlertService alerts;
  private final RateLimiter limiter = new RateLimiter();
  private final Path webRoot;
  private final HttpServer server;
  private final ScheduledExecutorService scheduler;

  private Api(Store store, Waitlist waitlist, Sessions sessions, AssistantClient assistant, Notifier notifier,
      Path webRoot, String host, int port, int defaultGrace, String publicUrl) throws IOException {
    this.store = store;
    this.waitlist = waitlist;
    this.sessions = sessions;
    this.assistant = assistant;
    this.notifier = notifier;
    this.alerts = new AlertService(store, notifier, defaultGrace, publicUrl);
    this.webRoot = webRoot.toAbsolutePath().normalize();
    this.server = HttpServer.create(new InetSocketAddress(InetAddress.getByName(host), port), 0);
    this.server.createContext("/", this::handle);
    this.server.setExecutor(Executors.newFixedThreadPool(8));
    this.scheduler = Executors.newSingleThreadScheduledExecutor(runnable -> {
      Thread thread = new Thread(runnable, "cura-alerts");
      thread.setDaemon(true);
      return thread;
    });
    int tickSeconds = 15;
    try {
      String raw = System.getenv("CURA_ALERT_TICK_SECONDS");
      if (raw != null && !raw.isBlank()) {
        tickSeconds = Math.max(2, Math.min(300, Integer.parseInt(raw.trim())));
      }
    } catch (NumberFormatException ignored) {
      tickSeconds = 15;
    }
    final int every = tickSeconds;
    this.scheduler.scheduleWithFixedDelay(this::tickSafe, 3, every, TimeUnit.SECONDS);
    this.server.start();
  }

  static Api start(
      Store store, Waitlist waitlist, Sessions sessions, AssistantClient assistant, Notifier notifier, Path webRoot,
      String host, int port, int defaultGrace, String publicUrl) throws IOException {
    return new Api(store, waitlist, sessions, assistant, notifier, webRoot, host, port, defaultGrace, publicUrl);
  }

  int port() {
    return server.getAddress().getPort();
  }

  void stop() {
    scheduler.shutdownNow();
    server.stop(0);
  }

  private void tickSafe() {
    try {
      alerts.tick(now());
    } catch (Throwable error) {
      System.err.println("[cura] alert tick failed: " + error.getClass().getSimpleName());
    }
  }

  private static OffsetDateTime now() {
    return OffsetDateTime.now().withNano(0);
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
      } else if (path.equals("/contact") || path.equals("/contact/")) {
        servePage(exchange, "contact.html");
      } else {
        serveStatic(exchange, path);
      }
    } catch (ApiError error) {
      safeError(exchange, error.status, error.getMessage(), error.field);
    } catch (Json.ParseException error) {
      safeError(exchange, 400, "Send a valid JSON object.");
    } catch (Exception error) {
      System.err.println("[cura] request failed: " + error.getClass().getSimpleName()
          + (error.getMessage() == null ? "" : " (" + error.getMessage() + ")"));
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
        sendJson(exchange, 200, mapOf("status", "ok", "emailConfigured", notifier.configured()));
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
      case "/api/recover" -> {
        requireMethod(method, "POST");
        recover(exchange);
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
      case "/api/schedule/pause" -> {
        requireMethod(method, "POST");
        pauseSchedule(exchange);
      }
      case "/api/profile" -> {
        requireMethod(method, "POST");
        profile(exchange);
      }
      case "/api/alert-settings" -> {
        requireMethod(method, "POST");
        alertSettings(exchange);
      }
      case "/api/alerts/test" -> {
        requireMethod(method, "POST");
        testAlert(exchange);
      }
      case "/api/contacts/resend" -> {
        requireMethod(method, "POST");
        resendInvite(exchange);
      }
      case "/api/contact-consent" -> {
        if (method.equals("GET")) {
          consentLookup(exchange);
        } else if (method.equals("POST")) {
          consentDecision(exchange);
        } else {
          requireMethod(method, "GET, POST");
        }
      }
      case "/api/intro-seen" -> {
        requireMethod(method, "POST");
        introSeen(exchange);
      }
      case "/api/recovery-code" -> {
        requireMethod(method, "POST");
        newRecoveryCode(exchange);
      }
      case "/api/sessions/revoke" -> {
        requireMethod(method, "POST");
        revokeOtherSessions(exchange);
      }
      case "/api/account/export" -> {
        requireMethod(method, "GET");
        exportAccount(exchange);
      }
      case "/api/account/delete" -> {
        requireMethod(method, "POST");
        deleteAccount(exchange);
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
    body.put("serverNow", now().toString());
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
    String timezone = Logic.blankToEmpty(Json.text(body, "timezone"));

    checkField("username", Logic.usernameError(username));
    checkField("password", Logic.passwordError(password));
    checkField("email", Logic.emailError(email));
    checkField("phone", Logic.phoneError(phone));
    checkField("contact1", Logic.contactError(contact1));
    checkField("contact2", Logic.contactError(contact2));
    if (!timezone.isEmpty() && !Logic.validZone(timezone)) {
      checkField("timezone", "Choose a valid time zone.");
    }
    if (store.exists(username)) {
      checkField("username", "That username is already taken. Log in instead.");
    }

    String recoveryCode = Codes.recoveryCode();
    List<Object> contacts = new ArrayList<>();
    int index = 0;
    for (String contactPhone : new String[] {contact1, contact2}) {
      if (contactPhone.isEmpty()) {
        continue;
      }
      index++;
      Map<String, Object> contact = new LinkedHashMap<>();
      contact.put("id", Codes.id());
      contact.put("name", "Contact " + index);
      contact.put("phone", contactPhone);
      contact.put("email", "");
      contact.put("status", "local");
      contact.put("token", "");
      contact.put("invitePending", false);
      contact.put("priority", index);
      contacts.add(contact);
    }

    Map<String, Object> info = new LinkedHashMap<>();
    info.put("password", Store.hashPassword(password));
    info.put("recovery_hash", Store.hashPassword(recoveryCode));
    info.put("email", email);
    info.put("phone", phone);
    info.put("emergency_number", "");
    info.put("e_contact1", contact1);
    info.put("e_contact2", contact2);
    info.put("contacts", contacts);
    info.put("timezone", timezone.isEmpty() ? ZoneId.systemDefault().getId() : timezone);
    info.put("interval_minutes", 60L);
    info.put("quiet_days", new ArrayList<>());
    info.put("auto_alert", false);
    info.put("alert_grace_minutes", (long) alerts.defaultGrace());
    info.put("token_version", 0L);
    info.put("intro_shown", false);
    info.put("created_at", now().toString());
    info.put("last_prompt_at", now().toString());
    info.put("checkin_history", new ArrayList<>());
    info.put("alert_log", new ArrayList<>());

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
    out.put("recoveryCode", recoveryCode);
    out.put("serverNow", now().toString());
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
      String stamp = now().toString();
      store.update(username, saved -> {
        saved.put("last_prompt_at", stamp);
        if (!(saved.get("timezone") instanceof String zone) || zone.isBlank()) {
          saved.put("timezone", ZoneId.systemDefault().getId());
        }
      });
    } catch (IOException error) {
      throw new ApiError(500, "The session could not be started. Try again.");
    }

    setSessionCookie(exchange, username);
    Map<String, Object> fresh = store.get(username);
    Map<String, Object> out = new LinkedHashMap<>();
    out.put("user", userPayload(username, fresh));
    out.put("serverNow", now().toString());
    sendJson(exchange, 200, out);
  }

  private void logout(HttpExchange exchange) throws IOException {
    clearSessionCookie(exchange);
    sendJson(exchange, 200, mapOf("ok", true));
  }

  /** Public: reset a password with the recovery code shown at sign-up. */
  private void recover(HttpExchange exchange) throws IOException {
    if (!limiter.allow(clientKey(exchange) + ":recover", 5, 60_000)) {
      throw new ApiError(429, "Too many recovery attempts. Wait a minute and try again.");
    }
    Map<String, Object> body = readObject(exchange);
    String username = Logic.blankToEmpty(Json.text(body, "username"));
    String code = Logic.blankToEmpty(Json.text(body, "code")).toUpperCase(Locale.ROOT);
    String newPassword = Json.text(body, "newPassword");
    if (username.isEmpty() || code.isEmpty()) {
      throw new ApiError(400, "Enter your username and recovery code.");
    }
    checkField("newPassword", Logic.passwordError(newPassword));
    Map<String, Object> info = store.get(username);
    if (info == null || !Store.verifyPassword(code, info.get("recovery_hash"))) {
      throw new ApiError(400, "That username and recovery code do not match.");
    }
    String freshCode = Codes.recoveryCode();
    try {
      store.update(username, saved -> {
        saved.put("password", Store.hashPassword(newPassword));
        saved.put("recovery_hash", Store.hashPassword(freshCode));
        long version = AlertService.intValue(saved.get("token_version"), 0) + 1;
        saved.put("token_version", version);
        saved.remove("pending_prompt");
      });
    } catch (IOException error) {
      throw new ApiError(500, "The password could not be saved. Try again.");
    }
    Map<String, Object> out = new LinkedHashMap<>();
    out.put("ok", true);
    out.put("recoveryCode", freshCode);
    out.put("message", "Password changed. Log in with the new password. Save the new recovery code.");
    sendJson(exchange, 200, out);
  }

  private void newRecoveryCode(HttpExchange exchange) throws IOException {
    Map<String, Object> info = requireUser(exchange);
    if (info == null) {
      return;
    }
    String username = Json.text(info, "__name");
    if (!limiter.allow(clientKey(exchange) + ":recovery-code", 6, 60_000)) {
      throw new ApiError(429, "Too many requests. Wait a minute and try again.");
    }
    Map<String, Object> body = readObject(exchange);
    String password = Json.text(body, "password");
    if (password == null || !Store.verifyPassword(password, info.get("password"))) {
      throw new ApiError(400, "That password is wrong.");
    }
    String freshCode = Codes.recoveryCode();
    try {
      store.update(username, saved -> saved.put("recovery_hash", Store.hashPassword(freshCode)));
    } catch (IOException error) {
      throw new ApiError(500, "The recovery code could not be saved. Try again.");
    }
    sendJson(exchange, 200, mapOf("ok", true, "recoveryCode", freshCode));
  }

  private void revokeOtherSessions(HttpExchange exchange) throws IOException {
    Map<String, Object> info = requireUser(exchange);
    if (info == null) {
      return;
    }
    String username = Json.text(info, "__name");
    long[] version = {0};
    try {
      store.update(username, saved -> {
        long next = AlertService.intValue(saved.get("token_version"), 0) + 1;
        saved.put("token_version", next);
        version[0] = next;
      });
    } catch (IOException error) {
      throw new ApiError(500, "The other sessions could not be closed. Try again.");
    }
    setSessionCookie(exchange, username);
    sendJson(exchange, 200, mapOf("ok", true));
  }

  private void exportAccount(HttpExchange exchange) throws IOException {
    Map<String, Object> info = requireUser(exchange);
    if (info == null) {
      return;
    }
    String username = Json.text(info, "__name");
    Map<String, Object> out = new LinkedHashMap<>();
    out.put("exportedAt", now().toString());
    out.put("account", userPayload(username, info));
    out.put("history", store.history(username));
    out.put("alertLog", Store.alertsOf(info));
    sendJson(exchange, 200, out);
  }

  private void deleteAccount(HttpExchange exchange) throws IOException {
    Map<String, Object> info = requireUser(exchange);
    if (info == null) {
      return;
    }
    String username = Json.text(info, "__name");
    if (!limiter.allow(clientKey(exchange) + ":delete", 5, 60_000)) {
      throw new ApiError(429, "Too many attempts. Wait a minute and try again.");
    }
    Map<String, Object> body = readObject(exchange);
    String password = Json.text(body, "password");
    if (password == null || !Store.verifyPassword(password, info.get("password"))) {
      throw new ApiError(400, "That password is wrong.");
    }
    try {
      store.delete(username);
    } catch (IOException error) {
      throw new ApiError(500, "The account could not be deleted. Try again.");
    }
    clearSessionCookie(exchange);
    sendJson(exchange, 200, mapOf("ok", true));
  }

  // ----- check-ins, state, schedule ---------------------------------------

  private void state(HttpExchange exchange) throws IOException {
    Map<String, Object> info = requireUser(exchange);
    if (info == null) {
      return;
    }
    String username = Json.text(info, "__name");
    try {
      sendJson(exchange, 200, alerts.state(username, now(), true));
    } catch (IllegalStateException error) {
      throw new ApiError(401, "Please log in to continue.");
    }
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
    Map<String, Object> result;
    try {
      result = alerts.answer(username, body, now());
    } catch (IllegalArgumentException error) {
      throw new ApiError(400, error.getMessage());
    } catch (IllegalStateException error) {
      throw new ApiError(401, "Please log in to continue.");
    }
    result.put("user", userPayload(username, store.get(username)));
    sendJson(exchange, 200, result);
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
    String timezone = Logic.blankToEmpty(Json.text(body, "timezone"));
    if (timezone.isEmpty()) {
      timezone = info.get("timezone") instanceof String existing && !existing.isBlank()
          ? existing
          : ZoneId.systemDefault().getId();
    } else if (!Logic.validZone(timezone)) {
      throw new ApiError(400, "Choose a valid time zone.", "timezone");
    }
    int interval = body.containsKey("intervalMinutes")
        ? AlertService.intValue(body.get("intervalMinutes"), -1)
        : AlertService.intValue(info.get("interval_minutes"), 60);
    String intervalProblem = Logic.intervalError(interval);
    if (intervalProblem != null) {
      throw new ApiError(400, intervalProblem, "intervalMinutes");
    }
    List<Integer> quietDays = Logic.quietDays(body.get("quietDays"));
    final String zoneValue = timezone;
    try {
      store.update(username, saved -> {
        saved.put("wakeup_time", wakeup);
        saved.put("bedtime_time", bedtime);
        saved.put("timezone", zoneValue);
        saved.put("interval_minutes", (long) interval);
        saved.put("quiet_days", new ArrayList<>(quietDays));
      });
    } catch (IOException error) {
      throw new ApiError(500, "The schedule could not be saved. Try again.");
    }
    sendJson(exchange, 200, mapOf("user", userPayload(username, store.get(username))));
  }

  private void pauseSchedule(HttpExchange exchange) throws IOException {
    Map<String, Object> info = requireUser(exchange);
    if (info == null) {
      return;
    }
    String username = Json.text(info, "__name");
    Map<String, Object> body = readObject(exchange);
    String action = Logic.blankToEmpty(Json.text(body, "action"));
    int minutes = AlertService.intValue(body.get("minutes"), 0);
    try {
      alerts.pause(username, action, minutes, now());
    } catch (IllegalArgumentException error) {
      throw new ApiError(400, error.getMessage());
    }
    sendJson(exchange, 200, mapOf("user", userPayload(username, store.get(username))));
  }

  // ----- contacts and alert settings --------------------------------------

  private void profile(HttpExchange exchange) throws IOException {
    Map<String, Object> info = requireUser(exchange);
    if (info == null) {
      return;
    }
    String username = Json.text(info, "__name");
    if (!limiter.allow(clientKey(exchange) + ":profile", 30, 60_000)) {
      throw new ApiError(429, "Too many saves. Wait a minute and try again.");
    }
    Map<String, Object> body = readObject(exchange);
    String email = Logic.blankToEmpty(Json.text(body, "email"));
    String phone = Logic.blankToEmpty(Json.text(body, "phone"));
    String emergencyNumber = Logic.blankToEmpty(Json.text(body, "emergencyNumber"));
    checkField("email", Logic.emailError(email));
    checkField("phone", Logic.phoneError(phone));
    checkField("emergencyNumber", Logic.emergencyError(emergencyNumber));

    List<Map<String, Object>> contacts = new ArrayList<>();
    Object rawContacts = body.get("contacts");
    if (rawContacts instanceof List<?> list) {
      if (list.size() > 3) {
        throw new ApiError(400, "Keep up to three trusted contacts.", "contacts");
      }
      int index = 0;
      for (Object item : list) {
        index++;
        if (!(item instanceof Map<?, ?>)) {
          continue;
        }
        Map<String, Object> raw = Json.object(item);
        String name = Logic.blankToEmpty(Json.text(raw, "name"));
        String contactPhone = Logic.blankToEmpty(Json.text(raw, "phone"));
        String contactEmail = Logic.blankToEmpty(Json.text(raw, "email"));
        String prefix = "Contact " + index + ": ";
        String nameProblem = Logic.contactNameError(name);
        if (nameProblem != null) {
          throw new ApiError(400, prefix + nameProblem, "contacts");
        }
        String phoneProblem = Logic.contactError(contactPhone);
        if (phoneProblem != null) {
          throw new ApiError(400, prefix + phoneProblem, "contacts");
        }
        String emailProblem = Logic.emailError(contactEmail);
        if (emailProblem != null) {
          throw new ApiError(400, prefix + emailProblem, "contacts");
        }
        if (contactPhone.isEmpty() && contactEmail.isEmpty()) {
          continue;
        }
        Map<String, Object> contact = new LinkedHashMap<>();
        contact.put("id", Logic.blankToEmpty(Json.text(raw, "id")));
        contact.put("name", name);
        contact.put("phone", contactPhone);
        contact.put("email", contactEmail);
        contacts.add(contact);
      }
    } else {
      String contact1 = Logic.blankToEmpty(Json.text(body, "contact1"));
      String contact2 = Logic.blankToEmpty(Json.text(body, "contact2"));
      checkField("contact1", Logic.contactError(contact1));
      checkField("contact2", Logic.contactError(contact2));
      for (String contactPhone : new String[] {contact1, contact2}) {
        if (contactPhone.isEmpty()) {
          continue;
        }
        Map<String, Object> contact = new LinkedHashMap<>();
        contact.put("id", "");
        contact.put("name", "");
        contact.put("phone", contactPhone);
        contact.put("email", "");
        contacts.add(contact);
      }
    }

    try {
      store.update(username, saved -> {
        saved.put("email", email);
        saved.put("phone", phone);
        saved.put("emergency_number", emergencyNumber);
      });
    } catch (IOException error) {
      throw new ApiError(500, "The contact details could not be saved. Try again.");
    }
    Map<String, Object> savedContacts;
    try {
      savedContacts = alerts.saveContacts(username, contacts, canonicalBase(exchange), now());
    } catch (IOException error) {
      throw new ApiError(500, "The trusted contacts could not be saved. Try again.");
    }
    Map<String, Object> out = new LinkedHashMap<>();
    out.put("user", userPayload(username, store.get(username)));
    out.put("invites", savedContacts.get("invites"));
    sendJson(exchange, 200, out);
  }

  private void alertSettings(HttpExchange exchange) throws IOException {
    Map<String, Object> info = requireUser(exchange);
    if (info == null) {
      return;
    }
    String username = Json.text(info, "__name");
    Map<String, Object> body = readObject(exchange);
    boolean autoAlert = Json.bool(body, "autoAlert");
    int grace = body.containsKey("graceMinutes")
        ? AlertService.intValue(body.get("graceMinutes"), -1)
        : AlertService.intValue(info.get("alert_grace_minutes"), alerts.defaultGrace());
    String problem = Logic.graceError(grace);
    if (problem != null) {
      throw new ApiError(400, problem, "graceMinutes");
    }
    try {
      store.update(username, saved -> {
        saved.put("auto_alert", autoAlert);
        saved.put("alert_grace_minutes", (long) grace);
      });
    } catch (IOException error) {
      throw new ApiError(500, "The alert settings could not be saved. Try again.");
    }
    sendJson(exchange, 200, mapOf("user", userPayload(username, store.get(username))));
  }

  private void testAlert(HttpExchange exchange) throws IOException {
    Map<String, Object> info = requireUser(exchange);
    if (info == null) {
      return;
    }
    String username = Json.text(info, "__name");
    if (!limiter.allow(clientKey(exchange) + ":test-alert", 4, 60_000)) {
      throw new ApiError(429, "Too many test alerts. Wait a minute and try again.");
    }
    Map<String, Object> result;
    try {
      result = alerts.testAlert(username, now());
    } catch (IOException error) {
      throw new ApiError(500, "The test alert could not be sent. Try again.");
    }
    result.put("user", userPayload(username, store.get(username)));
    sendJson(exchange, 200, result);
  }

  private void resendInvite(HttpExchange exchange) throws IOException {
    Map<String, Object> info = requireUser(exchange);
    if (info == null) {
      return;
    }
    String username = Json.text(info, "__name");
    if (!limiter.allow(clientKey(exchange) + ":invite", 10, 60_000)) {
      throw new ApiError(429, "Too many emails. Wait a minute and try again.");
    }
    Map<String, Object> body = readObject(exchange);
    String id = Logic.blankToEmpty(Json.text(body, "id"));
    Map<String, Object> result;
    try {
      result = alerts.resendInvite(username, id, canonicalBase(exchange), now());
    } catch (IllegalArgumentException error) {
      throw new ApiError(400, error.getMessage());
    } catch (IOException error) {
      throw new ApiError(500, "The confirmation email could not be sent. Try again.");
    }
    result.put("user", userPayload(username, store.get(username)));
    sendJson(exchange, 200, result);
  }

  private void consentLookup(HttpExchange exchange) throws IOException {
    String token = queryParam(exchange, "token");
    Map<String, Object> found = alerts.consentLookup(token);
    if (found == null) {
      throw new ApiError(404, "This confirmation link is not valid or was replaced. Ask for a new link.");
    }
    sendJson(exchange, 200, found);
  }

  private void consentDecision(HttpExchange exchange) throws IOException {
    if (!limiter.allow(clientKey(exchange) + ":consent", 30, 60_000)) {
      throw new ApiError(429, "Too many requests. Wait a minute and try again.");
    }
    Map<String, Object> body = readObject(exchange);
    String token = Logic.blankToEmpty(Json.text(body, "token"));
    String decision = Logic.blankToEmpty(Json.text(body, "decision"));
    Map<String, Object> result;
    try {
      result = alerts.consentDecision(token, decision);
    } catch (IllegalArgumentException error) {
      throw new ApiError(400, error.getMessage());
    }
    sendJson(exchange, 200, result);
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
    String username = Json.text(info, "__name");
    Map<String, Object> body = readObject(exchange);
    Object rawMessages = body.get("messages");
    if (!(rawMessages instanceof List<?> list) || list.isEmpty() || list.size() > 12) {
      throw new ApiError(400, "Provide between 1 and 12 chat messages.");
    }

    List<Map<String, String>> messages = new ArrayList<>();
    String lastUserText = "";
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
      if (role.equals("user")) {
        lastUserText = trimmed;
      }
    }

    if (Logic.crisisText(lastUserText)) {
      Map<String, Object> out = new LinkedHashMap<>();
      out.put("reply", CRISIS_REPLY);
      out.put("crisis", true);
      out.put("action", null);
      sendJson(exchange, 200, out);
      return;
    }

    String reply;
    try {
      reply = assistant.reply(messages, assistantContext(username, info));
    } catch (AssistantClient.Failure failure) {
      sendError(exchange, failure.status, failure.userMessage);
      return;
    }
    Map<String, Object> out = new LinkedHashMap<>();
    out.put("reply", reply);
    out.put("crisis", false);
    out.put("action", scheduleAction(lastUserText));
    sendJson(exchange, 200, out);
  }

  private Map<String, Object> scheduleAction(String text) {
    String[] suggested = Logic.suggestSchedule(text);
    if (suggested == null) {
      return null;
    }
    Map<String, Object> action = new LinkedHashMap<>();
    action.put("type", "schedule");
    action.put("wakeup", suggested[0]);
    action.put("bedtime", suggested[1]);
    return action;
  }

  private String assistantContext(String username, Map<String, Object> info) {
    ZoneId zone = Logic.zone(info.get("timezone") instanceof String text ? text : "");
    OffsetDateTime local = now().atZoneSameInstant(zone).toOffsetDateTime();
    StringBuilder context = new StringBuilder();
    context.append("First name: ").append(username).append(". ");
    context.append("Local time: ")
        .append(DateTimeFormatter.ofPattern("EEE HH:mm", Locale.ENGLISH).format(local))
        .append(" (").append(zone.getId()).append("). ");
    String wake = info.get("wakeup_time") instanceof String text ? text : "";
    String bed = info.get("bedtime_time") instanceof String text ? text : "";
    if (!wake.isEmpty() && !bed.isEmpty()) {
      context.append("Waking hours: ").append(wake).append(" to ").append(bed).append(". ");
      context.append("Check-in gap: ").append(AlertService.intValue(info.get("interval_minutes"), 60)).append(" minutes. ");
    } else {
      context.append("No waking hours are set yet. ");
    }
    int confirmed = 0;
    int saved = 0;
    for (Map<String, Object> contact : AlertService.contactsOf(info)) {
      saved++;
      if ("confirmed".equals(contact.get("status"))) {
        confirmed++;
      }
    }
    context.append("Trusted contacts: ").append(saved).append(" saved, ").append(confirmed)
        .append(" confirmed for email alerts. ");
    context.append("Automatic missed check-in emails: ")
        .append(Boolean.TRUE.equals(info.get("auto_alert")) ? "on" : "off").append(". ");
    context.append("Email alerts are ").append(notifier.configured() ? "set up" : "not set up").append(". ");
    context.append("An emergency number is ").append(
        info.get("emergency_number") instanceof String number && !number.isBlank() ? "saved" : "not saved").append(".");
    return context.toString();
  }

  // ----- helpers ----------------------------------------------------------

  /** Adds the internal account name, verifies the session, and reports 401. */
  private Map<String, Object> requireUser(HttpExchange exchange) throws IOException {
    Sessions.Token token = verifySession(exchange);
    if (token == null) {
      sendError(exchange, 401, "Please log in to continue.");
      return null;
    }
    Map<String, Object> info = store.get(token.username);
    if (info == null) {
      clearSessionCookie(exchange);
      sendError(exchange, 401, "This account no longer exists.");
      return null;
    }
    info.put("__name", token.username);
    return info;
  }

  private Sessions.Token verifySession(HttpExchange exchange) {
    String header = exchange.getRequestHeaders().getFirst("Cookie");
    String raw = Sessions.cookies(header).get(SESSION_COOKIE);
    Sessions.Token token = sessions.verifyToken(raw);
    if (token == null) {
      return null;
    }
    Map<String, Object> info = store.get(token.username);
    if (info == null) {
      return null;
    }
    long version = AlertService.intValue(info.get("token_version"), 0);
    return token.version == version ? token : null;
  }

  private String currentUser(HttpExchange exchange) {
    Sessions.Token token = verifySession(exchange);
    return token == null ? null : token.username;
  }

  private void setSessionCookie(HttpExchange exchange, String username) {
    Map<String, Object> info = store.get(username);
    long version = info == null ? 0 : AlertService.intValue(info.get("token_version"), 0);
    String token = sessions.create(username, version);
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
    out.put("emergencyNumber", stringOrEmpty(info.get("emergency_number")));
    List<Map<String, Object>> contacts = new ArrayList<>();
    for (Map<String, Object> contact : AlertService.contactsOf(info)) {
      Map<String, Object> view = new LinkedHashMap<>();
      view.put("id", contact.get("id"));
      view.put("name", contact.get("name"));
      view.put("phone", contact.get("phone"));
      view.put("email", contact.get("email"));
      view.put("status", contact.get("status"));
      view.put("priority", contact.get("priority"));
      contacts.add(view);
    }
    out.put("contacts", contacts);

    ZoneId zone = Logic.zone(info.get("timezone") instanceof String text ? text : "");
    var wake = Logic.parseTime(stringOrEmpty(info.get("wakeup_time")));
    var bed = Logic.parseTime(stringOrEmpty(info.get("bedtime_time")));
    if (wake != null && bed != null && !wake.equals(bed)) {
      Map<String, Object> schedule = new LinkedHashMap<>();
      schedule.put("wakeup", String.format("%02d:%02d", wake.getHour(), wake.getMinute()));
      schedule.put("bedtime", String.format("%02d:%02d", bed.getHour(), bed.getMinute()));
      schedule.put("timezone", zone.getId());
      schedule.put("intervalMinutes", AlertService.clamp(
          AlertService.intValue(info.get("interval_minutes"), 60), Logic.MIN_INTERVAL_MINUTES,
          Logic.MAX_INTERVAL_MINUTES));
      schedule.put("quietDays", Logic.quietDays(info.get("quiet_days")));
      out.put("schedule", schedule);
    } else {
      out.put("schedule", null);
    }
    out.put("introShown", Boolean.TRUE.equals(info.get("intro_shown")));
    out.put("autoAlert", Boolean.TRUE.equals(info.get("auto_alert")));
    out.put("graceMinutes", AlertService.clamp(
        AlertService.intValue(info.get("alert_grace_minutes"), alerts.defaultGrace()), Logic.MIN_GRACE_MINUTES,
        Logic.MAX_GRACE_MINUTES));
    out.put("pausedUntil", stringOrNull(info.get("paused_until")));
    out.put("snoozeUntil", stringOrNull(info.get("snooze_until")));
    out.put("emailConfigured", notifier.configured());
    out.put("createdAt", stringOrEmpty(info.get("created_at")));

    List<Map<String, Object>> log = Store.alertsOf(info);
    int from = Math.max(0, log.size() - 8);
    out.put("alertLog", new ArrayList<>(log.subList(from, log.size())));
    return out;
  }

  private static String stringOrEmpty(Object value) {
    return value instanceof String text ? text : "";
  }

  private static String stringOrNull(Object value) {
    return value instanceof String text && !text.isBlank() ? text : null;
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
    String base = canonicalBase(exchange);
    html = html
        .replace(PUBLIC_SITE_BASE, base)
        .replace("{{CANONICAL}}", base)
        .replace("data-server=\"off\"", "data-server=\"on\"");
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
          .replace(PUBLIC_SITE_BASE, canonicalBase(exchange))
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
    headers.set("Permissions-Policy", "camera=(), geolocation=(self), microphone=(self)");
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

  private static String queryParam(HttpExchange exchange, String name) {
    String query = exchange.getRequestURI().getRawQuery();
    if (query == null || query.isBlank()) {
      return "";
    }
    for (String pair : query.split("&")) {
      int equals = pair.indexOf('=');
      if (equals > 0 && pair.substring(0, equals).equals(name)) {
        try {
          return URLDecoder.decode(pair.substring(equals + 1), StandardCharsets.UTF_8);
        } catch (IllegalArgumentException error) {
          return "";
        }
      }
    }
    return "";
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
