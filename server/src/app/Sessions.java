package app;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Instant;
import java.util.Base64;
import java.util.HashMap;
import java.util.Map;

/** Signed session tokens. The browser holds an opaque HMAC value, not the username. */
final class Sessions {
  static final long TTL_SECONDS = 30L * 24 * 60 * 60;
  private static final SecureRandom RANDOM = new SecureRandom();
  private final byte[] secret;

  /** A verified session: who it belongs to and which account token version it was made for. */
  static final class Token {
    final String username;
    final long version;

    Token(String username, long version) {
      this.username = username;
      this.version = version;
    }
  }

  Sessions(byte[] secret) {
    if (secret == null || secret.length < 32) {
      throw new IllegalArgumentException("The session secret must be at least 32 bytes.");
    }
    this.secret = secret.clone();
  }

  String create(String username) {
    return create(username, 0);
  }

  String create(String username, long version) {
    return create(username, version, TTL_SECONDS);
  }

  String create(String username, long version, long ttlSeconds) {
    String payload = b64(username.getBytes(StandardCharsets.UTF_8))
        + "."
        + (Instant.now().getEpochSecond() + ttlSeconds)
        + "."
        + version;
    return payload + "." + sign(payload);
  }

  /** Returns the username for a valid, unexpired token, else null. */
  String verify(String token) {
    Token parsed = verifyToken(token);
    return parsed == null ? null : parsed.username;
  }

  /** Returns the token data for a valid, unexpired token, else null. Older tokens count as version 0. */
  Token verifyToken(String token) {
    if (token == null || token.isBlank()) {
      return null;
    }
    String[] parts = token.split("\\.", -1);
    if (parts.length != 3 && parts.length != 4) {
      return null;
    }
    boolean versioned = parts.length == 4;
    String payload = versioned ? parts[0] + "." + parts[1] + "." + parts[2] : parts[0] + "." + parts[1];
    String signature = versioned ? parts[3] : parts[2];
    String expected = sign(payload);
    if (!MessageDigest.isEqual(
        expected.getBytes(StandardCharsets.US_ASCII),
        signature.getBytes(StandardCharsets.US_ASCII))) {
      return null;
    }
    long expires;
    long version = 0;
    try {
      expires = Long.parseLong(parts[1]);
      if (versioned) {
        version = Long.parseLong(parts[2]);
      }
    } catch (NumberFormatException error) {
      return null;
    }
    if (expires < Instant.now().getEpochSecond() || version < 0) {
      return null;
    }
    try {
      String username = new String(Base64.getUrlDecoder().decode(parts[0]), StandardCharsets.UTF_8);
      return username.isBlank() ? null : new Token(username, version);
    } catch (IllegalArgumentException error) {
      return null;
    }
  }

  static String cookie(String name, String value, int maxAgeSeconds) {
    StringBuilder out = new StringBuilder();
    out.append(name).append('=').append(value)
        .append("; Path=/; HttpOnly; SameSite=Lax; Max-Age=").append(maxAgeSeconds);
    return out.toString();
  }

  static Map<String, String> cookies(String header) {
    Map<String, String> cookies = new HashMap<>();
    if (header == null || header.isBlank()) {
      return cookies;
    }
    for (String part : header.split(";")) {
      int equals = part.indexOf('=');
      if (equals <= 0) {
        continue;
      }
      String name = part.substring(0, equals).trim();
      String value = part.substring(equals + 1).trim();
      if (!name.isEmpty()) {
        cookies.put(name, value);
      }
    }
    return cookies;
  }

  static byte[] loadOrCreateSecret(Path file) throws IOException {
    String configured = System.getenv("CURA_SESSION_SECRET");
    if (configured != null && configured.length() >= 32) {
      return configured.getBytes(StandardCharsets.UTF_8);
    }
    if (Files.exists(file)) {
      byte[] saved = Files.readAllBytes(file);
      if (saved.length >= 32) {
        return saved;
      }
    }
    byte[] created = new byte[32];
    RANDOM.nextBytes(created);
    Files.createDirectories(file.getParent());
    Files.write(file, created, StandardOpenOption.CREATE, StandardOpenOption.TRUNCATE_EXISTING);
    return created;
  }

  private String sign(String payload) {
    try {
      Mac mac = Mac.getInstance("HmacSHA256");
      mac.init(new SecretKeySpec(secret, "HmacSHA256"));
      return b64(mac.doFinal(payload.getBytes(StandardCharsets.UTF_8)));
    } catch (Exception error) {
      throw new IllegalStateException("Session signing is not available.", error);
    }
  }

  private static String b64(byte[] bytes) {
    return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
  }
}
