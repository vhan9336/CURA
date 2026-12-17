package app;

import java.time.DayOfWeek;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Validation and scheduling rules, kept free of HTTP and files. */
final class Logic {
  static final int CHECKIN_INTERVAL_MINUTES = 60;
  static final int MIN_INTERVAL_MINUTES = 30;
  static final int MAX_INTERVAL_MINUTES = 180;
  static final int MIN_GRACE_MINUTES = 5;
  static final int MAX_GRACE_MINUTES = 60;
  static final Pattern USERNAME = Pattern.compile("[A-Za-z]{2,32}");
  static final Pattern EMAIL = Pattern.compile("[^@\\s]+@[^@\\s]+\\.[^@\\s]+");
  static final Pattern E164 = Pattern.compile("\\+[1-9]\\d{7,14}");
  static final Pattern PHONE = Pattern.compile("\\d{7,15}");
  static final Pattern EMERGENCY = Pattern.compile("\\+?\\d{2,15}");
  static final Pattern TIME = Pattern.compile("([01]\\d|2[0-3]):[0-5]\\d");
  static final Pattern LOCATION = Pattern.compile(
      "https://(www\\.)?(maps\\.google\\.com|google\\.com/maps|maps\\.apple\\.com|www\\.openstreetmap\\.org|osm\\.org)/[^\\s<>\"']{1,400}");
  private static final Pattern CRISIS = Pattern.compile(
      "(?i)\\b(suicid\\w*|kill (myself|me)|end (my life|it all)|want to die|don'?t want to (live|be here)|"
          + "hurt myself|self[- ]?harm\\w*|overdose\\w*|cut myself|no reason to live)\\b");
  private static final Pattern TIME12 = Pattern.compile(
      "(?i)(?<![\\d:])(1[0-2]|0?[1-9])(?::([0-5]\\d))?\\s*(a\\.?m\\.?|p\\.?m\\.?)");
  private static final Pattern TIME24 = Pattern.compile(
      "(?<![\\d:])([01]?\\d|2[0-3]):([0-5]\\d)(?![\\d:])");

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

  static String emergencyError(String number) {
    if (number == null || number.isBlank()) {
      return null;
    }
    if (!EMERGENCY.matcher(number.trim()).matches()) {
      return "Use digits only. You can start with +.";
    }
    return null;
  }

  static String contactNameError(String name) {
    if (name == null || name.isBlank()) {
      return null;
    }
    if (name.trim().length() > 60) {
      return "Keep the name under 60 characters.";
    }
    return null;
  }

  static String noteError(String note) {
    if (note != null && note.trim().length() > 500) {
      return "Keep the note under 500 characters.";
    }
    return null;
  }

  static String locationValue(String value) {
    if (value == null || value.isBlank()) {
      return "";
    }
    String clean = value.trim();
    return LOCATION.matcher(clean).matches() ? clean : null;
  }

  static String intervalError(int minutes) {
    if (minutes < MIN_INTERVAL_MINUTES || minutes > MAX_INTERVAL_MINUTES) {
      return "Choose a check-in gap between 30 and 180 minutes.";
    }
    return null;
  }

  static String graceError(int minutes) {
    if (minutes < MIN_GRACE_MINUTES || minutes > MAX_GRACE_MINUTES) {
      return "Choose an alert delay between 5 and 60 minutes.";
    }
    return null;
  }

  static ZoneId zone(String text) {
    if (text == null || text.isBlank()) {
      return ZoneId.systemDefault();
    }
    try {
      return ZoneId.of(text.trim());
    } catch (RuntimeException error) {
      return ZoneId.systemDefault();
    }
  }

  static boolean validZone(String text) {
    if (text == null || text.isBlank() || text.length() > 64) {
      return false;
    }
    try {
      ZoneId.of(text.trim());
      return true;
    } catch (RuntimeException error) {
      return false;
    }
  }

  static List<Integer> quietDays(Object raw) {
    List<Integer> clean = new ArrayList<>();
    if (raw instanceof List<?> list) {
      for (Object item : list) {
        int day = -1;
        if (item instanceof Number number) {
          day = number.intValue();
        } else if (item instanceof String text) {
          try {
            day = Integer.parseInt(text.trim());
          } catch (NumberFormatException error) {
            day = -1;
          }
        }
        if (day >= 1 && day <= 7 && !clean.contains(day)) {
          clean.add(day);
        }
      }
    }
    clean.sort(Comparator.naturalOrder());
    return clean;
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

  static LocalTime localTime(OffsetDateTime now, ZoneId zone) {
    return now.atZoneSameInstant(zone == null ? ZoneId.systemDefault() : zone).toLocalTime();
  }

  /** Local day on which the current waking window started. Overnight windows start the day before. */
  static LocalDate windowStartDate(OffsetDateTime now, LocalTime wake, LocalTime bed, ZoneId zone) {
    ZoneId use = zone == null ? ZoneId.systemDefault() : zone;
    LocalDate date = now.atZoneSameInstant(use).toLocalDate();
    LocalTime time = now.atZoneSameInstant(use).toLocalTime();
    if (wake != null && bed != null && wake.isAfter(bed) && !time.isAfter(bed)) {
      return date.minusDays(1);
    }
    return date;
  }

  static boolean isQuietDay(OffsetDateTime now, LocalTime wake, LocalTime bed, ZoneId zone, List<Integer> quietDays) {
    if (quietDays == null || quietDays.isEmpty()) {
      return false;
    }
    Set<Integer> quiet = new HashSet<>(quietDays);
    DayOfWeek day = windowStartDate(now, wake, bed, zone).getDayOfWeek();
    return quiet.contains(day.getValue());
  }

  static boolean checkinDue(
      OffsetDateTime now,
      LocalTime wakeup,
      LocalTime bedtime,
      OffsetDateTime lastPrompt,
      OffsetDateTime lastCheckin) {
    return checkinDue(now, wakeup, bedtime, now.getOffset(), List.of(), CHECKIN_INTERVAL_MINUTES, lastPrompt,
        lastCheckin, null);
  }

  static boolean checkinDue(
      OffsetDateTime now,
      LocalTime wakeup,
      LocalTime bedtime,
      ZoneId zone,
      List<Integer> quietDays,
      int intervalMinutes,
      OffsetDateTime lastPrompt,
      OffsetDateTime lastCheckin,
      OffsetDateTime notBefore) {
    if (wakeup == null || bedtime == null || wakeup.equals(bedtime)) {
      return false;
    }
    if (notBefore != null && notBefore.isAfter(now)) {
      return false;
    }
    if (isQuietDay(now, wakeup, bedtime, zone, quietDays)) {
      return false;
    }
    if (!isWithinWakingHours(localTime(now, zone), wakeup, bedtime)) {
      return false;
    }
    OffsetDateTime baseline = lastPrompt;
    if (lastCheckin != null && (baseline == null || lastCheckin.isAfter(baseline))) {
      baseline = lastCheckin;
    }
    if (baseline == null) {
      return true;
    }
    return Duration.between(baseline, now).toMinutes() >= intervalMinutes;
  }

  /** When the next routine check-in is expected, or null when no window is set. */
  static OffsetDateTime nextCheckinAt(
      OffsetDateTime now,
      LocalTime wakeup,
      LocalTime bedtime,
      OffsetDateTime lastPrompt,
      OffsetDateTime lastCheckin) {
    return nextCheckinAt(now, wakeup, bedtime, now.getOffset(), List.of(), CHECKIN_INTERVAL_MINUTES, lastPrompt,
        lastCheckin, null);
  }

  static OffsetDateTime nextCheckinAt(
      OffsetDateTime now,
      LocalTime wakeup,
      LocalTime bedtime,
      ZoneId zone,
      List<Integer> quietDays,
      int intervalMinutes,
      OffsetDateTime lastPrompt,
      OffsetDateTime lastCheckin,
      OffsetDateTime notBefore) {
    if (wakeup == null || bedtime == null || wakeup.equals(bedtime)) {
      return null;
    }
    ZoneId use = zone == null ? ZoneId.systemDefault() : zone;
    OffsetDateTime earliest = now;
    if (notBefore != null && notBefore.isAfter(earliest)) {
      earliest = notBefore;
    }
    OffsetDateTime baseline = lastPrompt;
    if (lastCheckin != null && (baseline == null || lastCheckin.isAfter(baseline))) {
      baseline = lastCheckin;
    }
    if (baseline != null) {
      OffsetDateTime afterInterval = baseline.plusMinutes(intervalMinutes);
      if (afterInterval.isAfter(earliest)) {
        earliest = afterInterval;
      }
    }
    Set<Integer> quiet = quietDays == null ? Set.of() : new HashSet<>(quietDays);
    LocalDate startDate = earliest.atZoneSameInstant(use).toLocalDate();
    for (int offset = -1; offset <= 15; offset++) {
      LocalDate day = startDate.plusDays(offset);
      if (quiet.contains(day.getDayOfWeek().getValue())) {
        continue;
      }
      OffsetDateTime windowStart = day.atTime(wakeup).atZone(use).toOffsetDateTime();
      LocalDate endDay = wakeup.isBefore(bedtime) ? day : day.plusDays(1);
      OffsetDateTime windowEnd = endDay.atTime(bedtime).atZone(use).toOffsetDateTime();
      OffsetDateTime slot = earliest.isAfter(windowStart) ? earliest : windowStart;
      if (!slot.isAfter(windowEnd)) {
        return slot;
      }
    }
    return null;
  }

  /** The next time the waking window opens, today or tomorrow. */
  static OffsetDateTime nextWindowStart(OffsetDateTime now, LocalTime wakeup) {
    return nextWindowStart(now, wakeup, now.getOffset());
  }

  static OffsetDateTime nextWindowStart(OffsetDateTime now, LocalTime wakeup, ZoneId zone) {
    ZoneId use = zone == null ? ZoneId.systemDefault() : zone;
    OffsetDateTime start = now.atZoneSameInstant(use).toLocalDate().atTime(wakeup).atZone(use).toOffsetDateTime();
    if (!start.isAfter(now)) {
      start = start.plusDays(1);
    }
    return start;
  }

  /** True when the text asks for emergency or crisis help. */
  static boolean crisisText(String text) {
    return text != null && CRISIS.matcher(text).find();
  }

  /** Reads two clock times from a schedule request. Returns {wakeup, bedtime} or null. */
  static String[] suggestSchedule(String text) {
    if (text == null || text.isBlank()) {
      return null;
    }
    String lower = text.toLowerCase(Locale.ROOT);
    boolean explicit = lower.contains("wake") && (lower.contains("bed") || lower.contains("sleep"));
    boolean loose = lower.contains("schedule") || lower.contains("window") || lower.contains("check-in")
        || lower.contains("check in");
    if (!explicit && !loose) {
      return null;
    }
    List<int[]> spans = new ArrayList<>();
    Matcher twelve = TIME12.matcher(text);
    while (twelve.find()) {
      int hour = Integer.parseInt(twelve.group(1));
      int minute = twelve.group(2) == null ? 0 : Integer.parseInt(twelve.group(2));
      String marker = twelve.group(3).toLowerCase(Locale.ROOT);
      int value = (hour % 12 + (marker.startsWith("p") ? 12 : 0)) * 60 + minute;
      spans.add(new int[] {twelve.start(), twelve.end(), value});
    }
    Matcher twentyFour = TIME24.matcher(text);
    while (twentyFour.find()) {
      boolean covered = false;
      for (int[] span : spans) {
        if (twentyFour.start() >= span[0] && twentyFour.start() < span[1]) {
          covered = true;
          break;
        }
      }
      if (covered) {
        continue;
      }
      int value = Integer.parseInt(twentyFour.group(1)) * 60 + Integer.parseInt(twentyFour.group(2));
      spans.add(new int[] {twentyFour.start(), twentyFour.end(), value});
    }
    spans.sort(Comparator.comparingInt(span -> span[0]));
    List<Integer> times = new ArrayList<>();
    for (int[] span : spans) {
      if (!times.contains(span[2])) {
        times.add(span[2]);
      }
    }
    if (times.size() < 2 || times.get(0).equals(times.get(1))) {
      return null;
    }
    return new String[] {clock(times.get(0)), clock(times.get(1))};
  }

  private static String clock(int minutes) {
    return String.format("%02d:%02d", (minutes / 60) % 24, minutes % 60);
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
