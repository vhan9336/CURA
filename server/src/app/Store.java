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
import java.time.OffsetDateTime;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.NoSuchElementException;
import java.util.function.Consumer;

/** Account store: one JSON file, PBKDF2 passwords, atomic writes. */
final class Store {
  static final int ITERATIONS = 310_000;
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

  synchronized void recordCheckin(String username, String kind, String nowIso) throws IOException {
    if (!kind.equals("routine") && !kind.equals("sound")) {
      throw new IllegalArgumentException("Check-in kind must be routine or sound.");
    }
    update(username, info -> {
      List<Object> events = eventsOf(info);
      Map<String, Object> event = new LinkedHashMap<>();
      event.put("at", nowIso);
      event.put("kind", kind);
      events.add(event);
      if (events.size() > 5000) {
        events.subList(0, events.size() - 5000).clear();
      }
      info.put("checkin_history", events);
      info.put("last_prompt_at", nowIso);
    });
  }

  synchronized List<Map<String, String>> history(String username) {
    Map<String, Object> info = users.get(username);
    if (info == null) {
      return List.of();
    }
    List<Map<String, String>> clean = new ArrayList<>();
    for (Object item : eventsOf(info)) {
      if (!(item instanceof Map<?, ?> raw)) {
        continue;
      }
      Object atValue = raw.get("at");
      Object kindValue = raw.get("kind");
      if (!(atValue instanceof String at) || !(kindValue instanceof String kind)) {
        continue;
      }
      if (!kind.equals("routine") && !kind.equals("sound")) {
        continue;
      }
      try {
        OffsetDateTime.parse(at);
      } catch (DateTimeParseException error) {
        continue;
      }
      Map<String, String> event = new LinkedHashMap<>();
      event.put("at", at);
      event.put("kind", kind);
      clean.add(event);
    }
    clean.sort(Comparator.comparing(event -> event.get("at")));
    return clean;
  }

  synchronized long countToday(String username, java.time.LocalDate day) {
    return history(username).stream()
        .filter(event -> {
          try {
            return OffsetDateTime.parse(event.get("at"))
                .atZoneSameInstant(java.time.ZoneId.systemDefault())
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

  @SuppressWarnings("unchecked")
  private static Map<String, Object> deepCopy(Map<String, Object> source) {
    Map<String, Object> copy = new LinkedHashMap<>();
    for (Map.Entry<String, Object> entry : source.entrySet()) {
      copy.put(entry.getKey(), copyValue(entry.getValue()));
    }
    return copy;
  }

  private static Object copyValue(Object value) {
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
