package app;

import java.nio.file.Files;
import java.nio.file.Path;
import java.time.LocalTime;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** Run with: java -cp build/server app.Tests */
public final class Tests {
  private static int passed;
  private static final List<String> failures = new ArrayList<>();

  private Tests() {}

  public static void main(String[] args) throws Exception {
    jsonTests();
    passwordTests();
    logicTests();
    sessionTests();
    limiterTests();
    storeTests();
    waitlistTests();
    cookieTests();
    advancedLogicTests();
    sessionVersionTests();
    storeOutcomeTests();
    alertFlowTests();

    if (!failures.isEmpty()) {
      System.err.println(failures.size() + " test(s) failed:");
      failures.forEach(failure -> System.err.println("  - " + failure));
      System.exit(1);
    }
    System.out.println("All " + passed + " checks passed.");
  }

  private static void jsonTests() {
    Map<String, Object> source = new LinkedHashMap<>();
    source.put("name", "Ada \"Lovelace\"\n");
    source.put("count", 3);
    source.put("ratio", 0.5);
    source.put("ok", true);
    source.put("nothing", null);
    source.put("list", List.of("a", 2, false));
    String encoded = Json.write(source);
    Map<String, Object> decoded = Json.object(Json.parse(encoded));
    check("Ada \"Lovelace\"\n".equals(decoded.get("name")), "json: string escapes round trip");
    check(Long.valueOf(3).equals(decoded.get("count")), "json: integer round trip");
    check(Double.valueOf(0.5).equals(decoded.get("ratio")), "json: decimal round trip");
    check(Boolean.TRUE.equals(decoded.get("ok")), "json: boolean round trip");
    check(decoded.containsKey("nothing") && decoded.get("nothing") == null, "json: null kept");
    check(Json.array(decoded.get("list")).size() == 3, "json: list kept");
    check(Json.parse("{\"emoji\":\"\\uD83D\\uDC9A\"}") != null, "json: unicode escape parses");
    expectJsonError("{", "json: open object rejected");
    expectJsonError("{\"a\":}", "json: missing value rejected");
    expectJsonError("{}trailing", "json: trailing text rejected");
    expectJsonError("[1,2", "json: open array rejected");
  }

  private static void passwordTests() {
    String hash = Store.hashPassword("correct horse battery");
    check(hash.startsWith("pbkdf2_sha256$310000$"), "password: format");
    check(Store.verifyPassword("correct horse battery", hash), "password: correct value");
    check(!Store.verifyPassword("wrong", hash), "password: wrong value");
    check(!Store.verifyPassword("correct horse battery", hash + "0"), "password: tampered hash");
    check(!Store.verifyPassword("x", null), "password: missing hash");
    check(!Store.verifyPassword("x", "pbkdf2_sha256$1$00$00"), "password: weak rounds rejected");
    check(!hash.equals(Store.hashPassword("correct horse battery")), "password: random salt");
  }

  private static void logicTests() {
    check(Logic.usernameError("Ada") == null, "logic: username letters");
    check(Logic.usernameError("Ada1") != null, "logic: username rejects digits");
    check(Logic.usernameError("A") != null, "logic: username too short");
    check(Logic.passwordError("12345678") == null, "logic: password length");
    check(Logic.passwordError("short") != null, "logic: password too short");
    check(Logic.emailError("ada@example.org") == null, "logic: email");
    check(Logic.emailError("ada.example.org") != null, "logic: email without @");
    check(Logic.contactError("+14155550123") == null, "logic: E.164 contact");
    check(Logic.contactError("14155550123") != null, "logic: contact needs plus");
    check(Logic.scheduleError("07:00", "22:00") == null, "logic: valid schedule");
    check(Logic.scheduleError("07:00", "07:00") != null, "logic: equal times rejected");

    LocalTime wake = LocalTime.of(7, 0);
    LocalTime bed = LocalTime.of(22, 0);
    check(Logic.isWithinWakingHours(LocalTime.of(9, 0), wake, bed), "logic: daytime inside");
    check(!Logic.isWithinWakingHours(LocalTime.of(6, 0), wake, bed), "logic: before wake outside");
    check(!Logic.isWithinWakingHours(LocalTime.of(23, 0), wake, bed), "logic: after bed outside");
    check(Logic.isWithinWakingHours(LocalTime.of(23, 30), LocalTime.of(22, 0), LocalTime.of(7, 0)),
        "logic: overnight inside");
    check(!Logic.isWithinWakingHours(LocalTime.of(12, 0), wake, wake), "logic: equal window empty");

    OffsetDateTime now = OffsetDateTime.parse("2026-01-01T09:00:00+00:00");
    check(Logic.checkinDue(now, wake, bed, now.minusMinutes(61), null), "logic: due after 61 minutes");
    check(!Logic.checkinDue(now, wake, bed, now.minusMinutes(59), null), "logic: not due after 59 minutes");
    check(!Logic.checkinDue(now, wake, bed, now.minusMinutes(30), null), "logic: not due after 30");
    check(!Logic.checkinDue(now, wake, bed, now.minusMinutes(90), now.minusMinutes(10)),
        "logic: recent check-in wins");
    check(!Logic.checkinDue(OffsetDateTime.parse("2026-01-01T23:00:00+00:00"), wake, bed,
        now.minusHours(3), null), "logic: never due outside waking hours");

    check(Logic.nextCheckinAt(now, wake, bed, now.minusMinutes(10), null).equals(now.plusMinutes(50)),
        "logic: next check-in after the interval");
    check(Logic.nextCheckinAt(now, wake, bed, now.minusMinutes(90), null).equals(now),
        "logic: overdue check-in is due now");
    check(Logic.nextCheckinAt(now, wake, bed, now.minusMinutes(90), now.minusMinutes(10))
        .equals(now.plusMinutes(50)), "logic: recent check-in moves the next one");
    check(Logic.nextCheckinAt(OffsetDateTime.parse("2026-01-01T23:00:00+00:00"), wake, bed, null, null)
        .equals(OffsetDateTime.parse("2026-01-02T07:00:00+00:00")), "logic: next window tomorrow");
    check(Logic.nextCheckinAt(now, null, null, null, null) == null, "logic: no window, no next");
  }

  private static void sessionTests() {
    byte[] secret = new byte[32];
    secret[0] = 7;
    Sessions sessions = new Sessions(secret);
    String token = sessions.create("Ada");
    check("Ada".equals(sessions.verify(token)), "session: round trip");
    check(sessions.verify(token + "x") == null, "session: tampered token");
    check(sessions.verify("nope") == null, "session: malformed token");
    String expired = sessions.create("Ada", -5);
    check(sessions.verify(expired) == null, "session: expired token");
    check(sessions.verify("") == null, "session: empty token");
    check("Ada".equals(sessions.verify(sessions.create("Ada", 60))), "session: short ttl valid");
  }

  private static void limiterTests() {
    RateLimiter limiter = new RateLimiter();
    check(limiter.allow("a", 2, 60_000), "limiter: first request");
    check(limiter.allow("a", 2, 60_000), "limiter: second request");
    check(!limiter.allow("a", 2, 60_000), "limiter: third blocked");
    check(limiter.allow("b", 2, 60_000), "limiter: other key free");
  }

  private static void storeTests() throws Exception {
    Path dir = Path.of("build", "test-data-" + System.nanoTime());
    Files.createDirectories(dir);
    Path file = dir.resolve("users.json");
    try {
      Store store = new Store(file);
      Map<String, Object> info = new LinkedHashMap<>();
      info.put("password", Store.hashPassword("verysecret"));
      info.put("email", "ada@example.org");
      info.put("checkin_history", new ArrayList<>());
      store.create("Ada", info);
      check(store.exists("Ada"), "store: create");
      check(Files.exists(file), "store: file written");

      Store reopened = new Store(file);
      Map<String, Object> loaded = reopened.get("Ada");
      check(loaded != null && "ada@example.org".equals(loaded.get("email")), "store: reload");
      check(Store.verifyPassword("verysecret", loaded.get("password")), "store: reload password");

      reopened.recordCheckin("Ada", "routine", "2026-01-01T09:00:00+00:00");
      check(reopened.history("Ada").size() == 1, "store: check-in recorded");
      check("routine".equals(reopened.history("Ada").get(0).get("kind")), "store: check-in kind");

      Store again = new Store(file);
      check(again.history("Ada").size() == 1, "store: check-in persisted");
      check(again.countToday("Ada", java.time.LocalDate.of(2026, 1, 1)) == 1,
          "store: countToday finds the event date");
      check(again.countToday("Ada", java.time.LocalDate.now()) == 0,
          "store: countToday ignores other dates");

      boolean rejected = false;
      try {
        again.recordCheckin("Ada", "other", "2026-01-01T09:00:00+00:00");
      } catch (IllegalArgumentException error) {
        rejected = true;
      }
      check(rejected, "store: bad kind rejected");

      Map<String, Object> copy = again.get("Ada");
      copy.put("email", "changed@example.org");
      check("ada@example.org".equals(again.get("Ada").get("email")), "store: get returns a copy");
    } finally {
      try (var files = Files.walk(dir)) {
        files.sorted(java.util.Comparator.reverseOrder()).forEach(path -> {
          try {
            Files.deleteIfExists(path);
          } catch (Exception ignored) {
            // Best effort cleanup.
          }
        });
      }
    }
  }

  private static void waitlistTests() throws Exception {
    check(Logic.waitlistEmailError("ada@example.org") == null, "waitlist: valid email");
    check(Logic.waitlistEmailError("") != null, "waitlist: empty email rejected");
    check(Logic.waitlistEmailError("ada.example.org") != null, "waitlist: email without @ rejected");
    check(Logic.waitlistEmailError("ada@example") != null, "waitlist: email without dot rejected");

    Path dir = Path.of("build", "test-waitlist-" + System.nanoTime());
    Files.createDirectories(dir);
    Path file = dir.resolve("waitlist.json");
    try {
      Waitlist list = new Waitlist(file);
      check(list.size() == 0, "waitlist: starts empty");
      check(list.add("ada@example.org"), "waitlist: first email added");
      check(!list.add("Ada@Example.org "), "waitlist: duplicate ignored");
      check(list.size() == 1, "waitlist: one entry after duplicate");
      check(list.position("ada@example.org") == 1, "waitlist: first place");
      check(list.add("grace@example.org"), "waitlist: second email added");
      check(list.position("grace@example.org") == 2, "waitlist: second place");
      check(list.position("nobody@example.org") == 0, "waitlist: unknown email has no place");
      check(Files.exists(file), "waitlist: file written");

      Waitlist reopened = new Waitlist(file);
      check(reopened.size() == 2, "waitlist: reload keeps entries");
      check(reopened.position("grace@example.org") == 2, "waitlist: reload keeps order");
      check(!reopened.add("ada@example.org"), "waitlist: reload keeps duplicates out");
    } finally {
      try (var files = Files.walk(dir)) {
        files.sorted(java.util.Comparator.reverseOrder()).forEach(path -> {
          try {
            Files.deleteIfExists(path);
          } catch (Exception ignored) {
            // Best effort cleanup.
          }
        });
      }
    }
  }

  private static void cookieTests() {
    String cookie = Sessions.cookie("cura_session", "abc.def.ghi", 60);
    check(cookie.contains("HttpOnly"), "cookie: http only");
    check(cookie.contains("SameSite=Lax"), "cookie: same site");
    check(cookie.contains("Path=/"), "cookie: path");
    Map<String, String> parsed = Sessions.cookies("a=1; cura_session=abc.def.ghi; b=2");
    check("abc.def.ghi".equals(parsed.get("cura_session")), "cookie: parse");
    check(Sessions.cookies(null).isEmpty(), "cookie: no header");
  }

  private static void advancedLogicTests() {
    ZoneId kolkata = ZoneId.of("Asia/Kolkata");
    LocalTime wake = LocalTime.of(7, 0);
    LocalTime bed = LocalTime.of(22, 0);
    OffsetDateTime utcMorning = OffsetDateTime.parse("2026-01-01T02:00:00+00:00");
    check(Logic.checkinDue(utcMorning, wake, bed, kolkata, List.of(), 60, utcMorning.minusMinutes(61), null, null),
        "logic: timezone moves 02:00 UTC into 07:30 local");
    check(!Logic.checkinDue(utcMorning, wake, bed, ZoneId.of("UTC"), List.of(), 60,
        utcMorning.minusMinutes(61), null, null), "logic: same instant outside UTC window");
    // 2026-01-01 is a Thursday (day 4).
    OffsetDateTime localMorning = OffsetDateTime.parse("2026-01-01T09:00:00+00:00");
    check(Logic.checkinDue(localMorning, wake, bed, ZoneId.of("UTC"), List.of(2, 4), 60,
        localMorning.minusMinutes(61), null, null) == false, "logic: quiet day skips prompts");
    check(Logic.checkinDue(localMorning, wake, bed, ZoneId.of("UTC"), List.of(2), 60,
        localMorning.minusMinutes(61), null, null), "logic: other quiet day still prompts");
    check(Logic.checkinDue(localMorning, wake, bed, ZoneId.of("UTC"), List.of(), 30,
        localMorning.minusMinutes(31), null, null), "logic: shorter interval is due");
    check(!Logic.checkinDue(localMorning, wake, bed, ZoneId.of("UTC"), List.of(), 60,
        localMorning.minusMinutes(31), null, null), "logic: shorter gap not due on 60 minutes");
    check(!Logic.checkinDue(localMorning, wake, bed, ZoneId.of("UTC"), List.of(), 60,
        localMorning.minusMinutes(90), null, localMorning.plusMinutes(30)), "logic: snooze blocks prompt");
    check(Logic.nextCheckinAt(localMorning, wake, bed, ZoneId.of("UTC"), List.of(1, 2, 3, 4, 5, 6, 7), 60,
        null, null, null) == null, "logic: no next prompt when every day is quiet");
    OffsetDateTime overnight = OffsetDateTime.parse("2026-01-02T06:00:00+00:00");
    OffsetDateTime active = Logic.nextCheckinAt(overnight, LocalTime.of(22, 0), wake, ZoneId.of("UTC"), List.of(),
        60, null, null, null);
    check(overnight.equals(active), "logic: next prompt inside an overnight window is now");
    OffsetDateTime snoozed = Logic.nextCheckinAt(localMorning, wake, bed, ZoneId.of("UTC"), List.of(), 60,
        localMorning.minusMinutes(10), null, localMorning.plusMinutes(90));
    check(snoozed.equals(localMorning.plusMinutes(90)), "logic: next prompt waits for snooze to end");

    check(Logic.emergencyError("911") == null, "logic: short emergency number");
    check(Logic.emergencyError("+44112") == null, "logic: emergency number with plus");
    check(Logic.emergencyError("call now") != null, "logic: emergency number rejects letters");
    check(Logic.locationValue("https://maps.google.com/?q=51.5,-0.1") != null, "logic: map link accepted");
    check(Logic.locationValue("javascript:alert(1)") == null, "logic: non-map link rejected");
    check(Logic.locationValue("") != null, "logic: empty location allowed");

    String[] suggested = Logic.suggestSchedule("Change my wake time to 7:30 am and bedtime to 10:45 pm");
    check(suggested != null && suggested[0].equals("07:30") && suggested[1].equals("22:45"),
        "logic: suggest schedule from 12-hour times");
    String[] plain = Logic.suggestSchedule("Set my schedule to 08:00 and 23:00");
    check(plain != null && plain[0].equals("08:00") && plain[1].equals("23:00"),
        "logic: suggest schedule from 24-hour times");
    check(Logic.suggestSchedule("How do check-ins work?") == null, "logic: no schedule action without times");
    check(Logic.crisisText("I want to die"), "logic: crisis phrase detected");
    check(!Logic.crisisText("The TV is too loud"), "logic: normal text is not a crisis");
  }

  private static void sessionVersionTests() {
    byte[] secret = new byte[32];
    secret[1] = 9;
    Sessions sessions = new Sessions(secret);
    String versioned = sessions.create("Ada", 4);
    Sessions.Token token = sessions.verifyToken(versioned);
    check(token != null && token.username.equals("Ada") && token.version == 4, "session: version round trip");
    check("Ada".equals(sessions.verify(versioned)), "session: plain verify still works");
    String plain = sessions.create("Ada");
    Sessions.Token zero = sessions.verifyToken(plain);
    check(zero != null && zero.version == 0, "session: default version is zero");
    check(sessions.verifyToken(versioned + "x") == null, "session: versioned token tamper rejected");
  }

  private static void storeOutcomeTests() throws Exception {
    Path dir = Path.of("build", "test-outcomes-" + System.nanoTime());
    Files.createDirectories(dir);
    try {
      Store store = new Store(dir.resolve("users.json"));
      Map<String, Object> info = new LinkedHashMap<>();
      info.put("password", Store.hashPassword("verysecret"));
      List<Object> legacy = new ArrayList<>();
      Map<String, Object> old = new LinkedHashMap<>();
      old.put("at", "2025-12-31T09:00:00+00:00");
      old.put("kind", "routine");
      legacy.add(old);
      info.put("checkin_history", legacy);
      store.create("Ada", info);

      List<Map<String, String>> history = store.history("Ada");
      check(history.size() == 1 && "okay".equals(history.get(0).get("outcome"))
          && "routine".equals(history.get(0).get("trigger")), "store: legacy event reads as okay routine");

      store.recordCheckin("Ada", "sound", "sound", "help", "2026-01-01T10:00:00+00:00", "fell in kitchen",
          "https://maps.google.com/?q=1,2");
      history = store.history("Ada");
      Map<String, String> last = history.get(history.size() - 1);
      check("help".equals(last.get("outcome")), "store: help outcome saved");
      check("sound".equals(last.get("trigger")), "store: sound trigger saved");
      check("fell in kitchen".equals(last.get("note")), "store: note saved");
      check(store.get("Ada").get("pending_prompt") == null, "store: answer clears pending prompt");

      Store reopened = new Store(dir.resolve("users.json"));
      check(reopened.history("Ada").size() == 2, "store: outcomes persist after reload");
      reopened.delete("Ada");
      check(!reopened.exists("Ada"), "store: delete removes account");
      check(!new Store(dir.resolve("users.json")).exists("Ada"), "store: delete persists");
    } finally {
      try (var files = Files.walk(dir)) {
        files.sorted(java.util.Comparator.reverseOrder()).forEach(path -> {
          try {
            Files.deleteIfExists(path);
          } catch (Exception ignored) {
            // Best effort cleanup.
          }
        });
      }
    }
  }

  private static void alertFlowTests() throws Exception {
    Path dir = Path.of("build", "test-alerts-" + System.nanoTime());
    Files.createDirectories(dir);
    try {
      Store store = new Store(dir.resolve("users.json"));
      List<String[]> sent = new ArrayList<>();
      Notifier notifier = new Notifier((from, to, subject, text) -> {
        sent.add(new String[] {to, subject, text});
        return Notifier.Result.ok("fake-" + sent.size());
      }, dir.resolve("outbox.jsonl"), "CURA <test@example.org>", true);
      AlertService alerts = new AlertService(store, notifier, 15, "https://cura.test/");

      Map<String, Object> info = new LinkedHashMap<>();
      info.put("password", Store.hashPassword("verysecret"));
      info.put("timezone", "UTC");
      info.put("wakeup_time", "07:00");
      info.put("bedtime_time", "22:00");
      info.put("interval_minutes", 60L);
      info.put("auto_alert", true);
      info.put("alert_grace_minutes", 15L);
      info.put("last_prompt_at", "2026-01-01T09:00:00+00:00");
      info.put("checkin_history", new ArrayList<>());
      info.put("alert_log", new ArrayList<>());
      Map<String, Object> contact = new LinkedHashMap<>();
      contact.put("id", "c1");
      contact.put("name", "Grace");
      contact.put("phone", "+14155550124");
      contact.put("email", "grace@example.org");
      contact.put("status", "pending");
      contact.put("token", "tok-grace");
      contact.put("invitePending", false);
      List<Object> contacts = new ArrayList<>();
      contacts.add(contact);
      info.put("contacts", contacts);
      store.create("Ada", info);

      OffsetDateTime t0 = OffsetDateTime.parse("2026-01-01T10:01:00+00:00");
      Map<String, Object> state = alerts.state("Ada", t0, false);
      check(Boolean.TRUE.equals(state.get("checkinDue")), "alerts: auto-alert account gets a server-side prompt");
      check(state.get("prompt") instanceof Map<?, ?>, "alerts: state includes prompt details");
      check(state.get("schedule") instanceof Map<?, ?>, "alerts: state includes schedule");

      Map<String, Object> answerBody = new LinkedHashMap<>();
      answerBody.put("kind", "routine");
      answerBody.put("trigger", "routine");
      answerBody.put("outcome", "okay");
      Map<String, Object> answer = alerts.answer("Ada", answerBody, t0.plusSeconds(20));
      check(Boolean.TRUE.equals(answer.get("ok")), "alerts: okay answer accepted");
      List<Map<String, String>> history = store.history("Ada");
      check(history.size() == 1 && "okay".equals(history.get(0).get("outcome"))
          && "routine".equals(history.get(0).get("trigger")), "alerts: okay answer stored with trigger");
      check(Boolean.FALSE.equals(store.get("Ada").get("auto_alert").equals(false)), "alerts: auto alert stays on");

      // Next prompt is due at 11:01:20. At 11:18 it turns into a missed check-in.
      OffsetDateTime t1 = OffsetDateTime.parse("2026-01-01T11:02:00+00:00");
      alerts.state("Ada", t1, false);
      alerts.tick(OffsetDateTime.parse("2026-01-01T11:18:00+00:00"));
      history = store.history("Ada");
      check("missed".equals(history.get(history.size() - 1).get("outcome")), "alerts: overdue prompt stored as missed");
      check(sent.isEmpty(), "alerts: unconfirmed contact gets no missed email");
      state = alerts.state("Ada", OffsetDateTime.parse("2026-01-01T11:19:00+00:00"), true);
      check(Boolean.TRUE.equals(state.get("urgent")), "alerts: missed prompt is urgent on the next poll");

      // The user answers late, so the missed prompt is cleared.
      alerts.answer("Ada", answerBody, OffsetDateTime.parse("2026-01-01T11:19:30+00:00"));

      // Contact confirms through the emailed token.
      Map<String, Object> lookup = alerts.consentLookup("tok-grace");
      check(lookup != null && "Ada".equals(lookup.get("userName")), "alerts: consent token lookup");
      Map<String, Object> confirmed = alerts.consentDecision("tok-grace", "confirm");
      check("confirmed".equals(confirmed.get("status")), "alerts: contact confirms");
      List<Map<String, Object>> afterConsent = AlertService.contactsOf(store.get("Ada"));
      check("confirmed".equals(afterConsent.get(0).get("status")), "alerts: confirmed status saved");

      // Next prompt at 12:20. At 12:35 it is missed and the confirmed contact gets an email.
      OffsetDateTime t2 = OffsetDateTime.parse("2026-01-01T12:20:00+00:00");
      alerts.state("Ada", t2, false);
      alerts.tick(OffsetDateTime.parse("2026-01-01T12:35:30+00:00"));
      check(sent.size() == 1, "alerts: missed check-in sends one email");
      check(sent.size() == 1 && sent.get(0)[0].equals("grace@example.org") && sent.get(0)[1].contains("missed a check-in"),
          "alerts: missed email goes to confirmed contact");
      check(sent.size() == 1 && sent.get(0)[2].contains("Grace"), "alerts: missed email greets contact by name");

      // Answering after the alert sends an all-clear update.
      Map<String, Object> resolved = alerts.answer("Ada", answerBody, OffsetDateTime.parse("2026-01-01T12:36:00+00:00"));
      check(Integer.valueOf(1).equals(resolved.get("resolvedNotified")), "alerts: late okay sends one all-clear");
      check(sent.size() == 2 && sent.get(1)[1].contains("is okay"), "alerts: all-clear subject");

      // Help sends an email right away with the shared location.
      Map<String, Object> helpBody = new LinkedHashMap<>();
      helpBody.put("kind", "sound");
      helpBody.put("trigger", "sound");
      helpBody.put("outcome", "help");
      helpBody.put("location", "https://maps.google.com/?q=51.5,-0.1");
      Map<String, Object> help = alerts.answer("Ada", helpBody, OffsetDateTime.parse("2026-01-01T12:40:00+00:00"));
      check(help.get("deliveries") instanceof List<?> list && list.size() == 1, "alerts: help emails confirmed contact");
      check(sent.size() == 3 && sent.get(2)[1].contains("asked for help"), "alerts: urgent help subject");
      check(sent.size() == 3 && sent.get(2)[2].contains("maps.google.com"), "alerts: help email includes location");
      history = store.history("Ada");
      Map<String, String> helpEvent = history.get(history.size() - 1);
      check("help".equals(helpEvent.get("outcome")) && "sound".equals(helpEvent.get("trigger")),
          "alerts: help outcome and trigger stored");
      check("https://maps.google.com/?q=51.5,-0.1".equals(helpEvent.get("location")), "alerts: location stored");

      Map<String, Object> test = alerts.testAlert("Ada", OffsetDateTime.parse("2026-01-01T12:45:00+00:00"));
      check(Boolean.TRUE.equals(test.get("ok")) && Integer.valueOf(1).equals(test.get("sent")),
          "alerts: test alert sent");
      check(sent.size() == 4 && sent.get(3)[1].contains("test alert"), "alerts: test subject");

      // Saving a new email queues a confirmation invite with the token link.
      Map<String, Object> newContact = new LinkedHashMap<>();
      newContact.put("id", "");
      newContact.put("name", "Sam");
      newContact.put("phone", "+14155550125");
      newContact.put("email", "sam@example.org");
      Map<String, Object> saved = alerts.saveContacts("Ada", List.of(newContact), "https://cura.test/",
          OffsetDateTime.parse("2026-01-01T13:00:00+00:00"));
      check(saved.get("invites") instanceof List<?> invites && invites.size() == 1, "alerts: new email queues invite");
      check(sent.size() == 5 && sent.get(4)[0].equals("sam@example.org") && sent.get(4)[2].contains(
          "https://cura.test/contact?token="), "alerts: invite includes confirmation link");
      List<Map<String, Object>> savedContacts = AlertService.contactsOf(store.get("Ada"));
      check(savedContacts.size() == 1 && "pending".equals(savedContacts.get(0).get("status")),
          "alerts: saving a contact list replaces old contacts");
      String token = String.valueOf(savedContacts.get(0).get("token"));
      check(alerts.consentLookup(token) != null, "alerts: invite token is valid");
      Map<String, Object> declined = alerts.consentDecision(token, "decline");
      check("declined".equals(declined.get("status")), "alerts: contact can decline");
      int before = sent.size();
      Map<String, Object> helpAfterDecline = alerts.answer("Ada", helpBody,
          OffsetDateTime.parse("2026-01-01T13:05:00+00:00"));
      check(helpAfterDecline.get("deliveries") instanceof List<?> list && list.isEmpty(),
          "alerts: declined contact gets no help email");
      check(sent.size() == before, "alerts: declined contact sends nothing");

      // Pause and resume.
      alerts.pause("Ada", "pause", 60, OffsetDateTime.parse("2026-01-01T13:10:00+00:00"));
      Map<String, Object> paused = alerts.state("Ada", OffsetDateTime.parse("2026-01-01T14:00:00+00:00"), true);
      check(Boolean.FALSE.equals(paused.get("checkinDue")), "alerts: pause blocks check-ins while active");
      // The pause ends at 14:10; at 14:31 the overdue check-in is prompted again.
      alerts.pause("Ada", "resume", 0, OffsetDateTime.parse("2026-01-01T14:31:00+00:00"));
      Map<String, Object> resumed = alerts.state("Ada", OffsetDateTime.parse("2026-01-01T14:31:00+00:00"), true);
      check(Boolean.TRUE.equals(resumed.get("checkinDue")), "alerts: resumed account prompts when overdue");

      check(Files.exists(dir.resolve("outbox.jsonl")), "alerts: every email is written to the outbox");
    } finally {
      try (var files = Files.walk(dir)) {
        files.sorted(java.util.Comparator.reverseOrder()).forEach(path -> {
          try {
            Files.deleteIfExists(path);
          } catch (Exception ignored) {
            // Best effort cleanup.
          }
        });
      }
    }
  }

  private static void expectJsonError(String text, String label) {
    try {
      Json.parse(text);
      check(false, label);
    } catch (Json.ParseException error) {
      check(true, label);
    }
  }

  private static void check(boolean condition, String label) {
    if (condition) {
      passed++;
    } else {
      failures.add(label);
    }
  }
}
