package app;

import java.nio.file.Files;
import java.nio.file.Path;
import java.time.LocalTime;
import java.time.OffsetDateTime;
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
