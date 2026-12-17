package app;

import javax.crypto.SecretKeyFactory;
import javax.crypto.spec.PBEKeySpec;
import java.io.IOException;
import java.nio.channels.FileChannel;
import java.nio.charset.StandardCharsets;
import java.nio.file.AtomicMoveNotSupportedException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.nio.file.StandardOpenOption;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.security.spec.InvalidKeySpecException;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.NoSuchElementException;
import java.util.Set;
import java.util.function.Consumer;

/** Account store: one JSON file, PBKDF2 passwords, atomic writes. */
final class Store {
  static final int ITERATIONS = 310_000;
  static final Set<String> KINDS = Set.of("routine", "sound");
  static final Set<String> OUTCOMES = Set.of("okay", "help", "missed");
  static final Set<String> TRIGGERS = Set.of("routine", "sound", "manual");
  private static final int MAX_EVENTS = 5000;
  private static final int MAX_ALERTS = 100;
  private static final SecureRandom RANDOM = new SecureRandom();
  private final Path file;
  private final Map<String, Map<String, Object>> users = new LinkedHashMap<>();

  Store(Path file) throws IOException {
    this.file = file.toAbsolutePath();
    load();
  }

  Path file() {
    return file;
  }

  synchronized boolean exists(String username) {
    return users.containsKey(username);
  }

  synchronized List<String> usernames() {
    return new ArrayList<>(users.keySet());
  }

  synchronized Map<String, Object> get(String username) {
    Map<String, Object> info = users.get(username);
    return info == null ? null : deepCopy(info);
  }

  synchronized void create(String username, Map<String, Object> info) throws IOException {
    if (users.containsKey(username)) {
      throw new IllegalStateException("That username is already taken.");
    }
    Map<String, Object> copy = deepCopy(info);
    users.put(username, copy);
    try {
      save();
    } catch (IOException error) {
      users.remove(username);
      throw error;
    }
  }

  synchronized void delete(String username) throws IOException {
    Map<String, Object> old = users.remove(username);
    if (old == null) {
      return;
    }
    try {
      save();
    } catch (IOException error) {
      users.put(username, old);
      throw error;
    }
  }

  synchronized void update(String username, Consumer<Map<String, Object>> change) throws IOException {
    Map<String, Object> info = users.get(username);
    if (info == null) {
      throw new NoSuchElementException("Unknown account.");
    }
    Map<String, Object> backup = deepCopy(info);
    Map<String, Object> working = deepCopy(info);
    change.accept(working);
    users.put(username, working);
    try {
      save();
    } catch (IOException error) {
      users.put(username, backup);
      throw error;
    }
  }

  /** Older callers: records an "okay" answer with the kind as its trigger. */
  synchronized void recordCheckin(String username, String kind, String nowIso) throws IOException {
    recordCheckin(username, kind, kind, "okay", nowIso, "", "");
  }

  synchronized void recordCheckin(
      String username, String kind, String trigger, String outcome, String at, String note, String location)
      throws IOException {
    if (!OUTCOMES.contains(outcome) || outcome.equals("missed")) {
      throw new IllegalArgumentException("Check-in outcome must be okay or help.");
    }
    update(username, info -> {
      appendEvent(info, kind, trigger, outcome, at, note, location);
      info.put("last_checkin_at", at);
      info.put("last_prompt_at", at);
      info.remove("pending_prompt");
    });
  }

  /** Adds one check-in event to an account map. Used inside a store update. */
  static void appendEvent(
      Map<String, Object> info, String kind, String trigger, String outcome, String at, String note, String location) {
    if (kind == null || !KINDS.contains(kind)) {
      throw new IllegalArgumentException("Check-in kind must be routine or sound.");
    }
    if (trigger == null || !TRIGGERS.contains(trigger)) {
      throw new IllegalArgumentException("Check-in trigger must be routine, sound or manual.");
    }
    if (outcome == null || !OUTCOMES.contains(outcome)) {
      throw new IllegalArgumentException("Check-in outcome must be okay, help or missed.");
    }
    List<Object> events = eventsOf(info);
    Map<String, Object> event = new LinkedHashMap<>();
    event.put("id", Codes.id());
    event.put("at", at);
    event.put("kind", kind);
    event.put("trigger", trigger);
    event.put("outcome", outcome);
    if (note != null && !note.isBlank()) {
      event.put("note", note.trim());
    }
    if (location != null && !location.isBlank()) {
      event.put("location", location.trim());
    }
    events.add(event);
    if (events.size() > MAX_EVENTS) {
      events.subList(0, events.size() - MAX_EVENTS).clear();
    }
    info.put("checkin_history", events);
  }

  synchronized List<Map<String, String>> history(String username) {
    Map<String, Object> info = users.get(username);
    if (info == null) {
      return List.of();
    }
    List<Map<String, String>> clean = new ArrayList<>();
    for (Object item : eventsOf(info)) {
      Map<String, String> event = cleanEvent(item);
      if (event != null) {
        clean.add(event);
      }
    }
    clean.sort(Comparator.comparing(event -> {
      OffsetDateTime at = Logic.parseInstant(event.get("at"));
      return at == null ? OffsetDateTime.MIN : at;
    }));
    return clean;
  }

  /** Normalizes one stored event. Old records without outcome or trigger still read as an okay routine check-in. */
  static Map<String, String> cleanEvent(Object item) {
    if (!(item instanceof Map<?, ?> raw)) {
      return null;
    }
    Object atValue = raw.get("at");
    Object kindValue = raw.get("kind");
    if (!(atValue instanceof String at) || !(kindValue instanceof String kind)) {
      return null;
    }
    if (!KINDS.contains(kind) || Logic.parseInstant(at) == null) {
      return null;
    }
    Map<String, String> event = new LinkedHashMap<>();
    String id = raw.get("id") instanceof String text && !text.isBlank() ? text : Codes.id();
    event.put("id", id);
    event.put("at", at);
    event.put("kind", kind);
    Object triggerValue = raw.get("trigger");
    String trigger = triggerValue instanceof String text && TRIGGERS.contains(text) ? text : "routine";
    event.put("trigger", trigger);
    Object outcomeValue = raw.get("outcome");
    String outcome = outcomeValue instanceof String text && OUTCOMES.contains(text) ? text : "okay";
    event.put("outcome", outcome);
    if (raw.get("note") instanceof String note && !note.isBlank()) {
      event.put("note", note);
    }
    if (raw.get("location") instanceof String location && !location.isBlank()) {
      event.put("location", location);
    }
    return event;
  }

  synchronized void addAlert(String username, Map<String, Object> alert) throws IOException {
    update(username, info -> {
      List<Object> alerts = alertsOfRaw(info);
      Map<String, Object> copy = deepCopy(alert);
      copy.putIfAbsent("id", Codes.id());
      alerts.add(copy);
      if (alerts.size() > MAX_ALERTS) {
        alerts.subList(0, alerts.size() - MAX_ALERTS).clear();
      }
      info.put("alert_log", alerts);
    });
  }

  static List<Map<String, Object>> alertsOf(Map<String, Object> info) {
    List<Map<String, Object>> clean = new ArrayList<>();
    Object raw = info.get("alert_log");
    if (raw instanceof List<?> list) {
      for (Object item : list) {
        if (item instanceof Map<?, ?> map) {
          Map<String, Object> copy = new LinkedHashMap<>();
          for (Map.Entry<?, ?> entry : map.entrySet()) {
            copy.put(String.valueOf(entry.getKey()), entry.getValue());
          }
          clean.add(copy);
        }
      }
    }
    return clean;
  }

  synchronized long countToday(String username, LocalDate day) {
    return history(username).stream()
        .filter(event -> {
          try {
            return OffsetDateTime.parse(event.get("at"))
                .atZoneSameInstant(ZoneId.systemDefault())
                .toLocalDate()
                .equals(day);
          } catch (DateTimeParseException error) {
            return false;
          }
        })
        .count();
  }

  static String hashPassword(String password) {
    byte[] salt = new byte[16];
    RANDOM.nextBytes(salt);
    byte[] digest = pbkdf2(password, salt, ITERATIONS);
    return "pbkdf2_sha256$" + ITERATIONS + "$" + hex(salt) + "$" + hex(digest);
  }

  static boolean verifyPassword(String password, Object stored) {
    if (!(stored instanceof String text)) {
      return false;
    }
    String[] parts = text.split("\\$");
    if (parts.length != 4 || !parts[0].equals("pbkdf2_sha256")) {
      return false;
    }
    int rounds;
    byte[] salt;
    byte[] expected;
    try {
      rounds = Integer.parseInt(parts[1]);
      if (rounds < 1000 || rounds > 2_000_000) {
        return false;
      }
      salt = fromHex(parts[2]);
      expected = fromHex(parts[3]);
    } catch (IllegalArgumentException error) {
      return false;
    }
    byte[] actual = pbkdf2(password, salt, rounds);
    return MessageDigest.isEqual(actual, expected);
  }

  private static byte[] pbkdf2(String password, byte[] salt, int rounds) {
    try {
      PBEKeySpec spec = new PBEKeySpec(password.toCharArray(), salt, rounds, 256);
      SecretKeyFactory factory = SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256");
      return factory.generateSecret(spec).getEncoded();
    } catch (NoSuchAlgorithmException | InvalidKeySpecException error) {
      throw new IllegalStateException("Password hashing is not available.", error);
    }
  }

  private static String hex(byte[] bytes) {
    StringBuilder out = new StringBuilder(bytes.length * 2);
    for (byte value : bytes) {
      out.append(Character.forDigit((value >> 4) & 0xF, 16));
      out.append(Character.forDigit(value & 0xF, 16));
    }
    return out.toString();
  }

  private static byte[] fromHex(String text) {
    if (text.length() % 2 != 0) {
      throw new IllegalArgumentException("Bad hex text.");
    }
    byte[] bytes = new byte[text.length() / 2];
    for (int i = 0; i < bytes.length; i++) {
      int high = Character.digit(text.charAt(i * 2), 16);
      int low = Character.digit(text.charAt(i * 2 + 1), 16);
      if (high < 0 || low < 0) {
        throw new IllegalArgumentException("Bad hex text.");
      }
      bytes[i] = (byte) ((high << 4) | low);
    }
    return bytes;
  }

  private void load() throws IOException {
    if (!Files.exists(file)) {
      return;
    }
    String text = Files.readString(file, StandardCharsets.UTF_8);
    if (text.isBlank()) {
      return;
    }
    Object root;
    try {
      root = Json.parse(text);
    } catch (Json.ParseException error) {
      throw new IOException("The user database is not valid JSON: " + error.getMessage(), error);
    }
    if (!(root instanceof Map<?, ?> map)) {
      throw new IOException("The user database must contain a JSON object.");
    }
    for (Map.Entry<?, ?> entry : map.entrySet()) {
      if (!(entry.getKey() instanceof String username) || !(entry.getValue() instanceof Map<?, ?> raw)) {
        throw new IOException("The user database contains an invalid account.");
      }
      Map<String, Object> info = new LinkedHashMap<>();
      for (Map.Entry<?, ?> field : raw.entrySet()) {
        info.put(String.valueOf(field.getKey()), field.getValue());
      }
      users.put(username, info);
    }
  }

  private void save() throws IOException {
    Path parent = file.getParent();
    if (parent != null) {
      Files.createDirectories(parent);
    }
    Map<String, Object> root = new LinkedHashMap<>(users);
    String text = Json.write(root);
    Path temporary = file.resolveSibling(file.getFileName() + ".tmp");
    Files.writeString(
        temporary,
        text,
        StandardCharsets.UTF_8,
        StandardOpenOption.CREATE,
        StandardOpenOption.TRUNCATE_EXISTING,
        StandardOpenOption.WRITE);
    try (FileChannel channel = FileChannel.open(temporary, StandardOpenOption.WRITE)) {
      channel.force(true);
    }
    try {
      Files.move(temporary, file, StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
    } catch (AtomicMoveNotSupportedException error) {
      Files.move(temporary, file, StandardCopyOption.REPLACE_EXISTING);
    }
  }

  private static List<Object> eventsOf(Map<String, Object> info) {
    Object raw = info.get("checkin_history");
    List<Object> events = new ArrayList<>();
    if (raw instanceof List<?> list) {
      events.addAll(list);
    }
    return events;
  }

  private static List<Object> alertsOfRaw(Map<String, Object> info) {
    Object raw = info.get("alert_log");
    List<Object> alerts = new ArrayList<>();
    if (raw instanceof List<?> list) {
      alerts.addAll(list);
    }
    return alerts;
  }

  @SuppressWarnings("unchecked")
  static Map<String, Object> deepCopy(Map<String, Object> source) {
    Map<String, Object> copy = new LinkedHashMap<>();
    for (Map.Entry<String, Object> entry : source.entrySet()) {
      copy.put(entry.getKey(), copyValue(entry.getValue()));
    }
    return copy;
  }

  static Object copyValue(Object value) {
    if (value instanceof Map<?, ?> map) {
      Map<String, Object> copy = new LinkedHashMap<>();
      for (Map.Entry<?, ?> entry : map.entrySet()) {
        copy.put(String.valueOf(entry.getKey()), copyValue(entry.getValue()));
      }
      return copy;
    }
    if (value instanceof List<?> list) {
      List<Object> copy = new ArrayList<>(list.size());
      for (Object item : list) {
        copy.add(copyValue(item));
      }
      return copy;
    }
    return value;
  }
}
