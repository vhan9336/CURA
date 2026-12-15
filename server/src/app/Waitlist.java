package app;

import java.io.IOException;
import java.nio.channels.FileChannel;
import java.nio.charset.StandardCharsets;
import java.nio.file.AtomicMoveNotSupportedException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.nio.file.StandardOpenOption;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/** Email waitlist: one JSON file, newest last, no duplicates. */
final class Waitlist {
  private final Path file;
  private final List<Map<String, Object>> entries = new ArrayList<>();

  Waitlist(Path file) throws IOException {
    this.file = file.toAbsolutePath();
    load();
  }

  Path file() {
    return file;
  }

  /** Returns true when the email is new, false when it was already on the list. */
  synchronized boolean add(String email) throws IOException {
    String clean = email == null ? "" : email.trim().toLowerCase(Locale.ROOT);
    if (clean.isEmpty()) {
      throw new IllegalArgumentException("An email address is required.");
    }
    if (position(clean) > 0) {
      return false;
    }
    Map<String, Object> entry = new LinkedHashMap<>();
    entry.put("email", clean);
    entry.put("at", Logic.nowIso());
    entries.add(entry);
    try {
      save();
    } catch (IOException error) {
      entries.remove(entries.size() - 1);
      throw error;
    }
    return true;
  }

  /** 1-based place on the list, or 0 when the email is not on it. */
  synchronized int position(String email) {
    String clean = email == null ? "" : email.trim().toLowerCase(Locale.ROOT);
    for (int i = 0; i < entries.size(); i++) {
      if (clean.equals(entries.get(i).get("email"))) {
        return i + 1;
      }
    }
    return 0;
  }

  synchronized int size() {
    return entries.size();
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
      throw new IOException("The waitlist file is not valid JSON: " + error.getMessage(), error);
    }
    if (!(root instanceof List<?> list)) {
      throw new IOException("The waitlist file must contain a JSON array.");
    }
    for (Object item : list) {
      if (!(item instanceof Map<?, ?> raw)) {
        continue;
      }
      Object email = raw.get("email");
      if (!(email instanceof String text2) || text2.isBlank()) {
        continue;
      }
      Map<String, Object> entry = new LinkedHashMap<>();
      entry.put("email", text2.trim().toLowerCase(Locale.ROOT));
      Object at = raw.get("at");
      entry.put("at", at instanceof String stamp ? stamp : "");
      entries.add(entry);
    }
  }

  private void save() throws IOException {
    Path parent = file.getParent();
    if (parent != null) {
      Files.createDirectories(parent);
    }
    String text = Json.write(entries);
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
}
