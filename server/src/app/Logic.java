package app;

import java.time.Duration;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.LocalTime;
import java.time.format.DateTimeParseException;
import java.util.regex.Pattern;

/** Validation and scheduling rules, kept free of HTTP and files. */
final class Logic {
  static final int CHECKIN_INTERVAL_MINUTES = 60;
  static final Pattern USERNAME = Pattern.compile("[A-Za-z]{2,32}");
  static final Pattern EMAIL = Pattern.compile("[^@\\s]+@[^@\\s]+\\.[^@\\s]+");
  static final Pattern E164 = Pattern.compile("\\+[1-9]\\d{7,14}");
  static final Pattern PHONE = Pattern.compile("\\d{7,15}");
  static final Pattern TIME = Pattern.compile("([01]\\d|2[0-3]):[0-5]\\d");

  private Logic() {}

  /** Returns null when the username is valid, else a short message for the field. */
  static String usernameError(String username) {
    String value = username == null ? "" : username.trim();
    if (value.isEmpty()) {
      return "Choose a username.";
    }
    if (!USERNAME.matcher(value).matches()) {
      return "Use 2 to 32 letters. No numbers or spaces.";
    }
    return null;
  }

  static String passwordError(String password) {
    if (password == null || password.isEmpty()) {
      return "Choose a password.";
    }
    if (password.length() < 8) {
      return "Use at least 8 characters.";
    }
    if (password.length() > 128) {
      return "Use 128 characters or fewer.";
    }
    return null;
  }

  static String emailError(String email) {
    if (email == null || email.isBlank()) {
      return null;
    }
    String value = email.trim();
    if (value.length() > 254 || !EMAIL.matcher(value).matches()) {
      return "Enter an email with an @ sign.";
    }
    return null;
  }

  /** The waitlist needs an email, so an empty value is an error here. */
  static String waitlistEmailError(String email) {
    if (email == null || email.isBlank()) {
      return "Enter your email address.";
    }
    String value = email.trim();
    if (value.length() > 254 || !EMAIL.matcher(value).matches()) {
      return "Enter an email with an @ sign.";
    }
    return null;
  }

  static String phoneError(String phone) {
    if (phone == null || phone.isBlank()) {
      return null;
    }
    if (!PHONE.matcher(phone.trim()).matches()) {
      return "Use digits only, with no spaces.";
    }
    return null;
  }

  static String contactError(String contact) {
    if (contact == null || contact.isBlank()) {
      return null;
    }
    if (!E164.matcher(contact.trim()).matches()) {
      return "Start with + and the country code, like +14155550123.";
    }
    return null;
  }

  static LocalTime parseTime(String value) {
    if (value == null) {
      return null;
    }
    String text = value.trim();
    if (!TIME.matcher(text).matches()) {
      return null;
    }
    try {
      return LocalTime.parse(text);
    } catch (DateTimeParseException error) {
      return null;
    }
  }

  static String scheduleError(String wakeup, String bedtime) {
    LocalTime wake = parseTime(wakeup);
    LocalTime bed = parseTime(bedtime);
    if (wake == null || bed == null) {
      return "Choose a wake-up time and a bedtime.";
    }
    if (wake.equals(bed)) {
      return "Wake-up time and bedtime must be different.";
    }
    return null;
  }

  static boolean isWithinWakingHours(LocalTime now, LocalTime wakeup, LocalTime bedtime) {
    if (wakeup == null || bedtime == null || wakeup.equals(bedtime)) {
      return false;
    }
    if (!wakeup.isAfter(bedtime)) {
      return !now.isBefore(wakeup) && !now.isAfter(bedtime);
    }
    return !now.isBefore(wakeup) || !now.isAfter(bedtime);
  }

  static boolean checkinDue(
      OffsetDateTime now,
      LocalTime wakeup,
      LocalTime bedtime,
      OffsetDateTime lastPrompt,
      OffsetDateTime lastCheckin) {
    if (!isWithinWakingHours(now.toLocalTime(), wakeup, bedtime)) {
      return false;
    }
    OffsetDateTime baseline = lastPrompt;
    if (lastCheckin != null && (baseline == null || lastCheckin.isAfter(baseline))) {
      baseline = lastCheckin;
    }
    if (baseline == null) {
      return true;
    }
    return Duration.between(baseline, now).toMinutes() >= CHECKIN_INTERVAL_MINUTES;
  }

  /** When the next routine check-in is expected, or null when no window is set. */
  static OffsetDateTime nextCheckinAt(
      OffsetDateTime now,
      LocalTime wakeup,
      LocalTime bedtime,
      OffsetDateTime lastPrompt,
      OffsetDateTime lastCheckin) {
    if (wakeup == null || bedtime == null || wakeup.equals(bedtime)) {
      return null;
    }
    if (!isWithinWakingHours(now.toLocalTime(), wakeup, bedtime)) {
      return nextWindowStart(now, wakeup);
    }
    OffsetDateTime baseline = lastPrompt;
    if (lastCheckin != null && (baseline == null || lastCheckin.isAfter(baseline))) {
      baseline = lastCheckin;
    }
    if (baseline == null) {
      return now;
    }
    OffsetDateTime candidate = baseline.plusMinutes(CHECKIN_INTERVAL_MINUTES);
    if (!isWithinWakingHours(candidate.toLocalTime(), wakeup, bedtime)) {
      return nextWindowStart(now, wakeup);
    }
    return candidate.isBefore(now) ? now : candidate;
  }

  /** The next time the waking window opens, today or tomorrow. */
  static OffsetDateTime nextWindowStart(OffsetDateTime now, LocalTime wakeup) {
    OffsetDateTime start = now.toLocalDate().atTime(wakeup).atOffset(now.getOffset());
    if (!start.isAfter(now)) {
      start = start.plusDays(1);
    }
    return start;
  }

  static OffsetDateTime parseInstant(String value) {
    if (value == null || value.isBlank()) {
      return null;
    }
    try {
      return OffsetDateTime.parse(value.trim());
    } catch (DateTimeParseException error) {
      return null;
    }
  }

  static String nowIso() {
    return OffsetDateTime.now().withNano(0).toString();
  }

  static String blankToEmpty(String value) {
    return value == null ? "" : value.trim();
  }
}
