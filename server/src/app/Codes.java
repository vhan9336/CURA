package app;

import java.security.SecureRandom;
import java.util.Base64;

/** Random codes and tokens for recovery, contact consent and event ids. */
final class Codes {
  private static final SecureRandom RANDOM = new SecureRandom();
  private static final char[] RECOVERY = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789".toCharArray();
  private static final char[] ID = "abcdefghijkmnpqrstuvwxyz23456789".toCharArray();

  private Codes() {}

  /** Human-friendly recovery code: CURA-XXXX-XXXX-XXXX. */
  static String recoveryCode() {
    StringBuilder out = new StringBuilder("CURA-");
    for (int group = 0; group < 3; group++) {
      if (group > 0) {
        out.append('-');
      }
      for (int i = 0; i < 4; i++) {
        out.append(RECOVERY[RANDOM.nextInt(RECOVERY.length)]);
      }
    }
    return out.toString();
  }

  /** URL-safe token for contact consent links. */
  static String token() {
    byte[] bytes = new byte[24];
    RANDOM.nextBytes(bytes);
    return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
  }

  /** Short id for contacts and history events. */
  static String id() {
    StringBuilder out = new StringBuilder(12);
    for (int i = 0; i < 12; i++) {
      out.append(ID[RANDOM.nextInt(ID.length)]);
    }
    return out.toString();
  }
}
