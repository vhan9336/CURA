package app;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

/**
 * The check-in and alert engine. It owns the pending-prompt lifecycle, missed check-in detection,
 * trusted-contact emails and the alert log. All public methods that change state are synchronized
 * so the 15-second background tick and browser requests cannot double-send an alert.
 */
final class AlertService {
  static final Set<String> CONTACT_STATUSES = Set.of("pending", "confirmed", "declined", "local");
  private static final DateTimeFormatter WHEN = DateTimeFormatter.ofPattern("HH:mm 'on' d MMM yyyy", Locale.ENGLISH);

  private final Store store;
  private final Notifier notifier;
  private final int defaultGrace;
  private final String publicUrl;

  AlertService(Store store, Notifier notifier, int defaultGrace, String publicUrl) {
    this.store = store;
    this.notifier = notifier;
    this.defaultGrace = clamp(defaultGrace, Logic.MIN_GRACE_MINUTES, Logic.MAX_GRACE_MINUTES);
    String base = publicUrl == null ? "" : publicUrl.trim();
    if (!base.isEmpty() && !base.endsWith("/")) {
      base = base + "/";
    }
    this.publicUrl = base;
  }

  boolean emailConfigured() {
    return notifier.configured();
  }

  int defaultGrace() {
    return defaultGrace;
  }

  // ----- state and prompts -------------------------------------------------

  /** Builds the payload for /api/state. Creates a pending prompt when one is due. */
  synchronized Map<String, Object> state(String username, OffsetDateTime now, boolean clientPoll) throws IOException {
    Map<String, Object> info = store.get(username);
    if (info == null) {
      throw new IllegalStateException("Unknown account.");
    }
    ZoneId zone = Logic.zone(str(info, "timezone", ""));
    Schedule schedule = schedule(info, zone);
    OffsetDateTime pausedUntil = pausedUntil(info);
    OffsetDateTime lastPrompt = Logic.parseInstant(str(info, "last_prompt_at", ""));
    OffsetDateTime lastCheckin = lastAnswered(username, info);
    Map<String, Object> pending = asMap(info.get("pending_prompt"));

    if (pending != null) {
      boolean active = schedule.valid()
          && !Logic.isQuietDay(now, schedule.wake, schedule.bed, zone, schedule.quietDays)
          && Logic.isWithinWakingHours(Logic.localTime(now, zone), schedule.wake, schedule.bed)
          && (pausedUntil == null || !pausedUntil.isAfter(now));
      if (!active) {
        store.update(username, saved -> saved.remove("pending_prompt"));
        info = store.get(username);
        pending = null;
      }
    }

    if (pending == null && schedule.valid() && (clientPoll || autoAlert(info))) {
      boolean due = Logic.checkinDue(now, schedule.wake, schedule.bed, zone, schedule.quietDays, schedule.interval,
          lastPrompt, lastCheckin, pausedUntil);
      if (due) {
        Map<String, Object> created = newPrompt("routine", "routine", now, grace(info));
        String stamp = now.toString();
        store.update(username, saved -> {
          saved.put("pending_prompt", created);
          saved.put("last_prompt_at", stamp);
        });
        info = store.get(username);
        pending = created;
      }
    }

    OffsetDateTime next = null;
    if (pending == null && schedule.valid()) {
      next = Logic.nextCheckinAt(now, schedule.wake, schedule.bed, zone, schedule.quietDays, schedule.interval,
          lastPrompt, lastCheckin, pausedUntil);
    }

    Map<String, Object> body = new LinkedHashMap<>();
    body.put("checkinDue", pending != null);
    body.put("urgent", pending != null && promptUrgent(pending, now));
    body.put("prompt", pending == null ? null : promptPayload(pending, now));
    body.put("schedule", schedule.valid() ? schedule.payload(zone) : null);
    List<Map<String, String>> todayEvents = new ArrayList<>();
    long todayCount = 0;
    String today = now.atZoneSameInstant(zone).toLocalDate().toString();
    for (Map<String, String> event : store.history(username)) {
      OffsetDateTime at = Logic.parseInstant(event.get("at"));
      if (at != null && at.atZoneSameInstant(zone).toLocalDate().toString().equals(today)) {
        todayEvents.add(event);
        todayCount++;
      }
    }
    body.put("todayCount", todayCount);
    body.put("todayEvents", todayEvents);
    body.put("lastCheckinAt", lastCheckin == null ? null : lastCheckin.toString());
    body.put("nextCheckinAt", next == null ? null : next.toString());
    body.put("serverNow", now.toString());
    body.put("pausedUntil", pausedUntil == null ? null : pausedUntil.toString());
    body.put("autoAlert", autoAlert(info));
    body.put("emailConfigured", notifier.configured());
    return body;
  }

  /** Background worker: starts prompts for automatic-alert users and turns overdue prompts into missed alerts. */
  synchronized void tick(OffsetDateTime now) {
    for (String username : store.usernames()) {
      try {
        tickUser(username, now);
      } catch (Exception error) {
        System.err.println("[cura] alert tick failed for one account: " + error.getClass().getSimpleName()
            + (error.getMessage() == null ? "" : " (" + error.getMessage() + ")"));
      }
    }
  }

  private void tickUser(String username, OffsetDateTime now) throws IOException {
    Map<String, Object> info = store.get(username);
    if (info == null) {
      return;
    }
    Map<String, Object> pending = asMap(info.get("pending_prompt"));
    if (pending == null) {
      if (autoAlert(info)) {
        state(username, now, false);
      }
      return;
    }
    ZoneId zone = Logic.zone(str(info, "timezone", ""));
    Schedule schedule = schedule(info, zone);
    OffsetDateTime pausedUntil = pausedUntil(info);
    boolean active = schedule.valid()
        && !Logic.isQuietDay(now, schedule.wake, schedule.bed, zone, schedule.quietDays)
        && Logic.isWithinWakingHours(Logic.localTime(now, zone), schedule.wake, schedule.bed)
        && (pausedUntil == null || !pausedUntil.isAfter(now));
    if (!active) {
      store.update(username, saved -> saved.remove("pending_prompt"));
      return;
    }
    if (!"pending".equals(str(pending, "status", "pending"))) {
      return;
    }
    OffsetDateTime graceAt = Logic.parseInstant(str(pending, "graceAt", ""));
    if (graceAt == null || now.isBefore(graceAt)) {
      return;
    }

    boolean[] changed = {false};
    store.update(username, saved -> {
      Map<String, Object> current = asMap(saved.get("pending_prompt"));
      if (current == null || !"pending".equals(str(current, "status", ""))) {
        return;
      }
      current.put("status", "missed");
      current.put("missedAt", now.toString());
      saved.put("pending_prompt", current);
      Store.appendEvent(saved, str(current, "kind", "routine"), str(current, "trigger", "routine"), "missed",
          now.toString(), "", "");
      changed[0] = true;
    });
    if (!changed[0]) {
      return;
    }
    info = store.get(username);
    pending = asMap(info.get("pending_prompt"));
    if (pending == null || !autoAlert(info)) {
      return;
    }
    List<Map<String, Object>> deliveries = notifyMissed(username, info, pending, now);
    List<String> sentTo = new ArrayList<>();
    for (Map<String, Object> delivery : deliveries) {
      if (Boolean.TRUE.equals(delivery.get("ok")) && delivery.get("email") instanceof String email) {
        sentTo.add(email);
      }
    }
    List<String> finalSentTo = sentTo;
    String stamp = now.toString();
    store.update(username, saved -> {
      Map<String, Object> current = asMap(saved.get("pending_prompt"));
      if (current != null) {
        current.put("alertedAt", stamp);
        current.put("alertedContacts", new ArrayList<>(finalSentTo));
        saved.put("pending_prompt", current);
      }
    });
  }

  /** Records an answer (okay or help) and sends the matching alert emails. */
  synchronized Map<String, Object> answer(String username, Map<String, Object> body, OffsetDateTime now)
      throws IOException {
    Map<String, Object> info = store.get(username);
    if (info == null) {
      throw new IllegalStateException("Unknown account.");
    }
    Map<String, Object> pending = asMap(info.get("pending_prompt"));
    String pendingKind = pending == null ? "" : str(pending, "kind", "");
    String pendingTrigger = pending == null ? "" : str(pending, "trigger", "");
    boolean wasMissed = pending != null && "missed".equals(str(pending, "status", ""));
    List<String> alertedBefore = new ArrayList<>(stringList(pending == null ? null : pending.get("alertedContacts")));

    String kind = trim(Json.text(body, "kind"));
    if (kind.isEmpty()) {
      kind = pendingKind.isEmpty() ? "routine" : pendingKind;
    }
    if (!Store.KINDS.contains(kind)) {
      throw new IllegalArgumentException("Check-in kind must be routine or sound.");
    }
    String trigger = trim(Json.text(body, "trigger"));
    if (trigger.isEmpty()) {
      trigger = pendingTrigger.isEmpty() ? "manual" : pendingTrigger;
    }
    if (!Store.TRIGGERS.contains(trigger)) {
      throw new IllegalArgumentException("Check-in trigger must be routine, sound or manual.");
    }
    String outcome = trim(Json.text(body, "outcome"));
    if (outcome.isEmpty()) {
      outcome = "okay";
    }
    if (!outcome.equals("okay") && !outcome.equals("help")) {
      throw new IllegalArgumentException("Check-in outcome must be okay or help.");
    }
    String note = trim(Json.text(body, "note"));
    String noteProblem = Logic.noteError(note);
    if (noteProblem != null) {
      throw new IllegalArgumentException(noteProblem);
    }
    String location = Logic.locationValue(Json.text(body, "location"));
    if (location == null) {
      throw new IllegalArgumentException("The location link is not valid.");
    }

    final String finalKind = kind;
    final String finalTrigger = trigger;
    final String finalOutcome = outcome;
    final String stamp = now.toString();
    store.update(username, saved -> {
      Store.appendEvent(saved, finalKind, finalTrigger, finalOutcome, stamp, note, location);
      saved.put("last_checkin_at", stamp);
      saved.put("last_prompt_at", stamp);
      saved.remove("pending_prompt");
      saved.remove("snooze_until");
    });
    info = store.get(username);

    List<Map<String, Object>> deliveries = List.of();
    int resolvedNotified = 0;
    if (outcome.equals("help")) {
      deliveries = notifyHelp(username, info, pending, kind, trigger, now, location, note);
    } else if (wasMissed && !alertedBefore.isEmpty()) {
      deliveries = notifyResolved(username, info, alertedBefore, now);
      for (Map<String, Object> delivery : deliveries) {
        if (Boolean.TRUE.equals(delivery.get("ok"))) {
          resolvedNotified++;
        }
      }
    }

    Map<String, Object> result = new LinkedHashMap<>();
    result.put("ok", true);
    result.put("outcome", outcome);
    result.put("kind", kind);
    result.put("trigger", trigger);
    result.put("at", stamp);
    result.put("wasMissed", wasMissed);
    result.put("deliveries", deliveries);
    result.put("resolvedNotified", resolvedNotified);
    result.put("emailConfigured", notifier.configured());
    return result;
  }

  /** Sends a test email to every confirmed contact. */
  synchronized Map<String, Object> testAlert(String username, OffsetDateTime now) throws IOException {
    Map<String, Object> info = store.get(username);
    if (info == null) {
      throw new IllegalStateException("Unknown account.");
    }
    List<Map<String, Object>> contacts = confirmedEmailContacts(info);
    Map<String, Object> result = new LinkedHashMap<>();
    if (contacts.isEmpty()) {
      result.put("ok", false);
      result.put("sent", 0);
      result.put("failed", 0);
      result.put("deliveries", List.of());
      result.put("message", "No confirmed email contacts yet. Save a contact email, then ask them to confirm the link.");
      return result;
    }
    String subject = "CURA test alert for " + username;
    String text = "Hello,\n\nThis is a test alert from CURA. " + username
        + " listed you as a trusted contact for safety alerts. No action is needed.\n\n"
        + "When alerts are on, you will get an email if " + username
        + " misses a check-in or taps \"I need help\".\n\n" + signature(username);
    List<Map<String, Object>> deliveries = deliver(username, "test", contacts, subject, text, now);
    int sent = 0;
    int failed = 0;
    for (Map<String, Object> delivery : deliveries) {
      if (Boolean.TRUE.equals(delivery.get("ok"))) {
        sent++;
      } else {
        failed++;
      }
    }
    result.put("ok", sent > 0 && failed == 0);
    result.put("sent", sent);
    result.put("failed", failed);
    result.put("deliveries", deliveries);
    result.put("message", sent > 0 && failed == 0
        ? "Test alert sent to " + sent + (sent == 1 ? " contact." : " contacts.")
        : failed > 0 ? "Some test alerts failed. Check the alert log for the reason." : "The test alert could not be sent.");
    return result;
  }

  // ----- contacts and consent ----------------------------------------------

  /** Saves up to three trusted contacts, preserving confirmation when an email stays the same. */
  synchronized Map<String, Object> saveContacts(String username, List<Map<String, Object>> incoming, String baseUrl,
      OffsetDateTime now) throws IOException {
    Map<String, Object> info = store.get(username);
    if (info == null) {
      throw new IllegalStateException("Unknown account.");
    }
    List<Map<String, Object>> current = contactsOf(info);
    List<Map<String, Object>> savedContacts = new ArrayList<>();
    for (int index = 0; index < incoming.size(); index++) {
      Map<String, Object> raw = incoming.get(index);
      String name = trim(Json.text(raw, "name"));
      String phone = trim(Json.text(raw, "phone"));
      String email = trim(Json.text(raw, "email"));
      if (phone.isEmpty() && email.isEmpty()) {
        continue;
      }
      String wantedId = trim(Json.text(raw, "id"));
      Map<String, Object> existing = findContact(current, wantedId, email, phone);
      Map<String, Object> contact = new LinkedHashMap<>();
      String id = existing != null ? str(existing, "id", "") : (wantedId.isEmpty() ? Codes.id() : wantedId);
      contact.put("id", id);
      contact.put("name", name.isEmpty() ? "Contact " + (savedContacts.size() + 1) : name);
      contact.put("phone", phone);
      contact.put("email", email);
      contact.put("priority", savedContacts.size() + 1);
      String status;
      String token;
      boolean invitePending;
      if (email.isEmpty()) {
        status = "local";
        token = "";
        invitePending = false;
      } else if (existing != null && email.equalsIgnoreCase(str(existing, "email", ""))) {
        status = str(existing, "status", "pending");
        if (!Set.of("pending", "confirmed", "declined").contains(status)) {
          status = "pending";
        }
        token = str(existing, "token", "");
        invitePending = Boolean.TRUE.equals(existing.get("invitePending"));
        if (!str(existing, "inviteSentAt", "").isEmpty()) {
          contact.put("inviteSentAt", str(existing, "inviteSentAt", ""));
        }
        if (!str(existing, "confirmedAt", "").isEmpty()) {
          contact.put("confirmedAt", str(existing, "confirmedAt", ""));
        }
        if (!str(existing, "inviteError", "").isEmpty()) {
          contact.put("inviteError", str(existing, "inviteError", ""));
        }
      } else {
        status = "pending";
        token = Codes.token();
        invitePending = true;
      }
      if (email.isEmpty()) {
        status = "local";
      } else if (token.isEmpty()) {
        token = Codes.token();
        invitePending = true;
      }
      contact.put("status", status);
      contact.put("token", token);
      contact.put("invitePending", invitePending);
      savedContacts.add(contact);
    }
    List<Map<String, Object>> stored = new ArrayList<>();
    for (Map<String, Object> contact : savedContacts) {
      stored.add(new LinkedHashMap<>(contact));
    }
    store.update(username, saved -> {
      saved.put("contacts", stored);
      saved.put("e_contact1", savedContacts.size() > 0 ? str(savedContacts.get(0), "phone", "") : "");
      saved.put("e_contact2", savedContacts.size() > 1 ? str(savedContacts.get(1), "phone", "") : "");
    });
    List<Map<String, Object>> invites = deliverInvites(username, baseUrl, now);
    Map<String, Object> result = new LinkedHashMap<>();
    result.put("invites", invites);
    return result;
  }

  /** Sends or resends the confirmation email for one pending contact. */
  synchronized Map<String, Object> resendInvite(String username, String contactId, String baseUrl, OffsetDateTime now)
      throws IOException {
    Map<String, Object> info = store.get(username);
    if (info == null) {
      throw new IllegalStateException("Unknown account.");
    }
    List<Map<String, Object>> contacts = contactsOf(info);
    boolean found = false;
    for (Map<String, Object> contact : contacts) {
      if (contactId != null && contactId.equals(str(contact, "id", ""))) {
        if (str(contact, "email", "").isEmpty()) {
          throw new IllegalArgumentException("Add an email address for this contact first.");
        }
        contact.put("status", "pending");
        contact.put("invitePending", true);
        if (str(contact, "token", "").isEmpty()) {
          contact.put("token", Codes.token());
        }
        found = true;
        break;
      }
    }
    if (!found) {
      throw new IllegalArgumentException("That contact was not found.");
    }
    store.update(username, saved -> saved.put("contacts", contacts));
    List<Map<String, Object>> invites = deliverInvites(username, baseUrl, now);
    Map<String, Object> result = new LinkedHashMap<>();
    result.put("invites", invites);
    return result;
  }

  /** Public lookup for the contact-consent page. Returns null when the token is not valid. */
  synchronized Map<String, Object> consentLookup(String token) {
    if (token == null || token.isBlank() || token.length() > 200) {
      return null;
    }
    for (String username : store.usernames()) {
      Map<String, Object> info = store.get(username);
      if (info == null) {
        continue;
      }
      for (Map<String, Object> contact : contactsOf(info)) {
        String savedToken = str(contact, "token", "");
        if (!savedToken.isEmpty() && MessageDigest.isEqual(
            savedToken.getBytes(StandardCharsets.UTF_8), token.getBytes(StandardCharsets.UTF_8))) {
          Map<String, Object> out = new LinkedHashMap<>();
          out.put("userName", username);
          out.put("contactName", str(contact, "name", "Trusted contact"));
          out.put("email", str(contact, "email", ""));
          out.put("status", str(contact, "status", "pending"));
          return out;
        }
      }
    }
    return null;
  }

  /** Confirms or declines a trusted-contact email. Returns the new state. */
  synchronized Map<String, Object> consentDecision(String token, String decision) throws IOException {
    if (!"confirm".equals(decision) && !"decline".equals(decision)) {
      throw new IllegalArgumentException("Choose confirm or decline.");
    }
    Map<String, Object> lookup = consentLookup(token);
    if (lookup == null) {
      throw new IllegalArgumentException("This confirmation link is not valid or was replaced. Ask for a new link.");
    }
    String username = String.valueOf(lookup.get("userName"));
    String targetStatus = "confirm".equals(decision) ? "confirmed" : "declined";
    List<Map<String, Object>> contacts = contactsOf(store.get(username));
    Map<String, Object> updated = null;
    for (Map<String, Object> contact : contacts) {
      String savedToken = str(contact, "token", "");
      if (!savedToken.isEmpty() && MessageDigest.isEqual(
          savedToken.getBytes(StandardCharsets.UTF_8), token.getBytes(StandardCharsets.UTF_8))) {
        contact.put("status", targetStatus);
        contact.put("invitePending", false);
        contact.put("confirmedAt", Logic.nowIso());
        contact.put("inviteError", "");
        updated = contact;
        break;
      }
    }
    if (updated == null) {
      throw new IllegalArgumentException("This confirmation link is not valid.");
    }
    store.update(username, saved -> saved.put("contacts", contacts));
    Map<String, Object> out = new LinkedHashMap<>();
    out.put("ok", true);
    out.put("status", targetStatus);
    out.put("userName", lookup.get("userName"));
    out.put("contactName", updated.get("name"));
    return out;
  }

  // ----- schedule helpers --------------------------------------------------

  /** Returns the account map after pause, snooze or resume. */
  synchronized Map<String, Object> pause(String username, String action, int minutes, OffsetDateTime now)
      throws IOException {
    Map<String, Object> info = store.get(username);
    if (info == null) {
      throw new IllegalStateException("Unknown account.");
    }
    String act = trim(action);
    if (act.equals("resume")) {
      store.update(username, saved -> {
        saved.remove("paused_until");
        saved.remove("snooze_until");
      });
      return store.get(username);
    }
    if (act.equals("snooze")) {
      int clean = clamp(minutes == 0 ? 30 : minutes, 5, 180);
      String until = now.plusMinutes(clean).toString();
      store.update(username, saved -> saved.put("snooze_until", until));
      return store.get(username);
    }
    if (act.equals("pause")) {
      int clean = clamp(minutes == 0 ? 120 : minutes, 15, 1440);
      String until = now.plusMinutes(clean).toString();
      store.update(username, saved -> {
        saved.put("paused_until", until);
        saved.remove("pending_prompt");
      });
      return store.get(username);
    }
    throw new IllegalArgumentException("Action must be snooze, pause or resume.");
  }

  // ----- delivery internals ------------------------------------------------

  private List<Map<String, Object>> notifyMissed(String username, Map<String, Object> info,
      Map<String, Object> pending, OffsetDateTime now) throws IOException {
    List<Map<String, Object>> contacts = confirmedEmailContacts(info);
    if (contacts.isEmpty()) {
      logAlert(username, "missed", "No confirmed contacts", "", "skipped",
          "No confirmed email contacts. Add an email and wait for confirmation.", now);
      return List.of();
    }
    ZoneId zone = Logic.zone(str(info, "timezone", ""));
    String when = WHEN.format(now.atZoneSameInstant(zone)) + " (" + zone.getId() + ")";
    String phone = str(info, "phone", "");
    String subject = "CURA alert: " + username + " missed a check-in";
    List<Map<String, Object>> all = new ArrayList<>();
    for (Map<String, Object> contact : contacts) {
      String text = "Hello " + str(contact, "name", "there") + ",\n\n"
          + username + " added you as a trusted contact in CURA. A routine check-in was not answered within "
          + grace(info) + " minutes (" + when + ").\n\n"
          + "Please check on them as soon as you can. Try calling or messaging them. "
          + "If you think they may be in danger, contact local emergency services.\n"
          + (phone.isEmpty() ? "" : "\nPhone saved in CURA for " + username + ": " + phone + "\n")
          + "\n" + signature(username);
      all.addAll(deliver(username, "missed", List.of(contact), subject, text, now));
    }
    return all;
  }

  private List<Map<String, Object>> notifyHelp(String username, Map<String, Object> info,
      Map<String, Object> pending, String kind, String trigger, OffsetDateTime now, String location, String note)
      throws IOException {
    List<Map<String, Object>> contacts = confirmedEmailContacts(info);
    if (contacts.isEmpty()) {
      logAlert(username, "help", "No confirmed contacts", "", "skipped",
          "No confirmed email contacts. The help screen still offers SMS and call links.", now);
      return List.of();
    }
    ZoneId zone = Logic.zone(str(info, "timezone", ""));
    String when = WHEN.format(now.atZoneSameInstant(zone)) + " (" + zone.getId() + ")";
    String phone = str(info, "phone", "");
    String triggerLabel = trigger.equals("manual") ? "manual" : trigger.equals("sound") ? "sound" : "routine";
    String subject = "CURA urgent alert: " + username + " asked for help";
    List<Map<String, Object>> all = new ArrayList<>();
    for (Map<String, Object> contact : contacts) {
      String text = "Hello " + str(contact, "name", "there") + ",\n\n"
          + username + " tapped \"I need help\" in CURA during a " + triggerLabel + " check-in at " + when + ".\n\n"
          + "Please check on them as soon as you can. If you think they are in danger, contact local emergency services now.\n"
          + (phone.isEmpty() ? "" : "\nPhone saved in CURA for " + username + ": " + phone + "\n")
          + (location.isEmpty() ? "" : "\nLocation shared in CURA: " + location + "\n")
          + (note.isEmpty() ? "" : "\nNote from " + username + ": " + note + "\n")
          + "\n" + signature(username);
      all.addAll(deliver(username, "help", List.of(contact), subject, text, now));
    }
    return all;
  }

  private List<Map<String, Object>> notifyResolved(String username, Map<String, Object> info,
      List<String> alertedEmails, OffsetDateTime now) throws IOException {
    List<Map<String, Object>> targets = new ArrayList<>();
    for (Map<String, Object> contact : confirmedEmailContacts(info)) {
      String email = str(contact, "email", "");
      for (String alerted : alertedEmails) {
        if (email.equalsIgnoreCase(alerted)) {
          targets.add(contact);
          break;
        }
      }
    }
    if (targets.isEmpty()) {
      return List.of();
    }
    String subject = "CURA update: " + username + " answered and is okay";
    List<Map<String, Object>> all = new ArrayList<>();
    for (Map<String, Object> contact : targets) {
      String text = "Hello " + str(contact, "name", "there") + ",\n\n"
          + "Earlier, CURA alerted you that " + username + " missed a check-in. "
          + username + " has now answered and says they are okay. You do not need to act on the earlier alert.\n\n"
          + signature(username);
      all.addAll(deliver(username, "resolved", List.of(contact), subject, text, now));
    }
    return all;
  }

  private List<Map<String, Object>> deliver(String username, String type, List<Map<String, Object>> contacts,
      String subject, String text, OffsetDateTime now) throws IOException {
    List<Map<String, Object>> out = new ArrayList<>();
    for (Map<String, Object> contact : contacts) {
      String to = str(contact, "email", "");
      String name = str(contact, "name", "Trusted contact");
      Notifier.Result result = notifier.send(to, subject, text);
      Map<String, Object> delivery = new LinkedHashMap<>();
      delivery.put("contact", name);
      delivery.put("email", to);
      delivery.put("ok", result.ok);
      delivery.put("error", result.error);
      out.add(delivery);
      logAlert(username, type, name, to, result.ok ? "sent" : "failed", result.error, now);
    }
    return out;
  }

  private List<Map<String, Object>> deliverInvites(String username, String baseUrl, OffsetDateTime now)
      throws IOException {
    Map<String, Object> info = store.get(username);
    if (info == null) {
      return List.of();
    }
    List<Map<String, Object>> contacts = contactsOf(info);
    String base = publicUrl.isEmpty() ? (baseUrl == null || baseUrl.isBlank()
        ? "" : (baseUrl.endsWith("/") ? baseUrl : baseUrl + "/")) : publicUrl;
    List<Map<String, Object>> invites = new ArrayList<>();
    boolean changed = false;
    for (Map<String, Object> contact : contacts) {
      if (!"pending".equals(str(contact, "status", "")) || !Boolean.TRUE.equals(contact.get("invitePending"))) {
        continue;
      }
      String email = str(contact, "email", "");
      if (email.isEmpty()) {
        contact.put("invitePending", false);
        changed = true;
        continue;
      }
      String token = str(contact, "token", "");
      if (token.isEmpty()) {
        token = Codes.token();
        contact.put("token", token);
      }
      String link = base + "contact?token=" + token;
      String subject = username + " wants you as a trusted contact on CURA";
      String text = "Hello " + str(contact, "name", "there") + ",\n\n"
          + username + " listed you as a trusted contact in CURA. CURA is a quiet safety check-in app. "
          + "If " + username + " misses a check-in or taps \"I need help\", CURA can email you an alert so you can check on them.\n\n"
          + "Please confirm that you agree to get these alerts:\n" + link + "\n\n"
          + "If you did not agree to this, open the link and choose Decline, or ask " + username
          + " to remove you. CURA cannot call anyone or send emergency services.\n\n"
          + signature(username);
      Notifier.Result result = notifier.send(email, subject, text);
      contact.put("invitePending", false);
      contact.put("inviteSentAt", now.toString());
      contact.put("inviteError", result.ok ? "" : result.error);
      changed = true;
      Map<String, Object> invite = new LinkedHashMap<>();
      invite.put("id", contact.get("id"));
      invite.put("name", contact.get("name"));
      invite.put("email", email);
      invite.put("ok", result.ok);
      invite.put("error", result.error);
      invites.add(invite);
      logAlert(username, "invite", str(contact, "name", "Trusted contact"), email,
          result.ok ? "sent" : "failed", result.error, now);
    }
    if (changed) {
      store.update(username, saved -> saved.put("contacts", contacts));
    }
    return invites;
  }

  private void logAlert(String username, String type, String contact, String to, String status, String detail,
      OffsetDateTime now) throws IOException {
    Map<String, Object> entry = new LinkedHashMap<>();
    entry.put("at", now.toString());
    entry.put("type", type);
    entry.put("contact", contact);
    entry.put("to", to);
    entry.put("status", status);
    entry.put("detail", detail == null ? "" : detail);
    store.addAlert(username, entry);
  }

  private String signature(String username) {
    return "--\nCURA sent this because " + username + " listed you as a trusted contact. "
        + "CURA does not monitor anyone and cannot call emergency services. "
        + "To stop these emails, ask " + username + " to remove you in CURA settings."
        + (publicUrl.isEmpty() ? "" : "\n" + publicUrl);
  }

  // ----- data helpers ------------------------------------------------------

  static List<Map<String, Object>> contactsOf(Map<String, Object> info) {
    List<Map<String, Object>> out = new ArrayList<>();
    Object raw = info.get("contacts");
    if (raw instanceof List<?> list) {
      int index = 0;
      for (Object item : list) {
        index++;
        if (!(item instanceof Map<?, ?> mapItem)) {
          continue;
        }
        Map<String, Object> contact = mapCopy(mapItem);
        String email = str(contact, "email", "").trim();
        String phone = str(contact, "phone", "").trim();
        if (email.isEmpty() && phone.isEmpty()) {
          continue;
        }
        String id = str(contact, "id", "").trim();
        contact.put("id", id.isEmpty() ? "contact-" + index : id);
        String name = str(contact, "name", "").trim();
        contact.put("name", name.isEmpty() ? "Contact " + index : name);
        contact.put("phone", phone);
        contact.put("email", email);
        String status = str(contact, "status", "");
        if (email.isEmpty()) {
          status = "local";
        } else if (!Set.of("pending", "confirmed", "declined").contains(status)) {
          status = "pending";
        }
        contact.put("status", status);
        contact.put("token", str(contact, "token", ""));
        contact.put("invitePending", Boolean.TRUE.equals(contact.get("invitePending")));
        contact.put("priority", index);
        out.add(contact);
      }
    }
    if (out.isEmpty()) {
      String[] legacy = {str(info, "e_contact1", "").trim(), str(info, "e_contact2", "").trim()};
      int n = 0;
      for (String phone : legacy) {
        if (phone.isEmpty()) {
          continue;
        }
        n++;
        Map<String, Object> contact = new LinkedHashMap<>();
        contact.put("id", "contact-" + n);
        contact.put("name", "Contact " + n);
        contact.put("phone", phone);
        contact.put("email", "");
        contact.put("status", "local");
        contact.put("token", "");
        contact.put("invitePending", false);
        contact.put("priority", n);
        out.add(contact);
      }
    }
    return out;
  }

  private static Map<String, Object> findContact(List<Map<String, Object>> contacts, String wantedId, String email,
      String phone) {
    if (!wantedId.isEmpty()) {
      for (Map<String, Object> contact : contacts) {
        if (wantedId.equals(str(contact, "id", ""))) {
          return contact;
        }
      }
    }
    if (!email.isEmpty()) {
      for (Map<String, Object> contact : contacts) {
        if (email.equalsIgnoreCase(str(contact, "email", ""))) {
          return contact;
        }
      }
    }
    if (!phone.isEmpty()) {
      for (Map<String, Object> contact : contacts) {
        if (phone.equals(str(contact, "phone", ""))) {
          return contact;
        }
      }
    }
    return null;
  }

  private static List<Map<String, Object>> confirmedEmailContacts(Map<String, Object> info) {
    List<Map<String, Object>> out = new ArrayList<>();
    for (Map<String, Object> contact : contactsOf(info)) {
      if ("confirmed".equals(str(contact, "status", "")) && !str(contact, "email", "").isEmpty()) {
        out.add(contact);
      }
    }
    return out;
  }

  private static Map<String, Object> newPrompt(String kind, String trigger, OffsetDateTime now, int graceMinutes) {
    Map<String, Object> prompt = new LinkedHashMap<>();
    prompt.put("id", Codes.id());
    prompt.put("kind", kind);
    prompt.put("trigger", trigger);
    prompt.put("status", "pending");
    prompt.put("createdAt", now.toString());
    prompt.put("graceAt", now.plusMinutes(graceMinutes).toString());
    return prompt;
  }

  private static Map<String, Object> promptPayload(Map<String, Object> pending, OffsetDateTime now) {
    Map<String, Object> out = new LinkedHashMap<>();
    out.put("id", pending.get("id"));
    out.put("kind", str(pending, "kind", "routine"));
    out.put("trigger", str(pending, "trigger", "routine"));
    out.put("status", str(pending, "status", "pending"));
    out.put("createdAt", pending.get("createdAt"));
    out.put("graceAt", pending.get("graceAt"));
    out.put("missedAt", pending.get("missedAt"));
    out.put("urgent", promptUrgent(pending, now));
    return out;
  }

  private static boolean promptUrgent(Map<String, Object> pending, OffsetDateTime now) {
    if ("missed".equals(str(pending, "status", ""))) {
      return true;
    }
    OffsetDateTime graceAt = Logic.parseInstant(str(pending, "graceAt", ""));
    return graceAt != null && !now.isBefore(graceAt);
  }

  private static OffsetDateTime later(OffsetDateTime a, OffsetDateTime b) {
    if (a == null) {
      return b;
    }
    if (b == null) {
      return a;
    }
    return a.isAfter(b) ? a : b;
  }

  private OffsetDateTime lastAnswered(String username, Map<String, Object> info) {
    OffsetDateTime explicit = Logic.parseInstant(str(info, "last_checkin_at", ""));
    if (explicit != null) {
      return explicit;
    }
    OffsetDateTime latest = null;
    for (Map<String, String> event : store.history(username)) {
      if ("missed".equals(event.get("outcome"))) {
        continue;
      }
      OffsetDateTime at = Logic.parseInstant(event.get("at"));
      if (at != null && (latest == null || at.isAfter(latest))) {
        latest = at;
      }
    }
    return latest;
  }

  private static OffsetDateTime pausedUntil(Map<String, Object> info) {
    return later(Logic.parseInstant(str(info, "paused_until", "")),
        Logic.parseInstant(str(info, "snooze_until", "")));
  }

  private static boolean autoAlert(Map<String, Object> info) {
    return Boolean.TRUE.equals(info.get("auto_alert"));
  }

  private int grace(Map<String, Object> info) {
    return clamp(intValue(info.get("alert_grace_minutes"), defaultGrace), Logic.MIN_GRACE_MINUTES,
        Logic.MAX_GRACE_MINUTES);
  }

  private static Schedule schedule(Map<String, Object> info, ZoneId zone) {
    return new Schedule(Logic.parseTime(str(info, "wakeup_time", "")), Logic.parseTime(str(info, "bedtime_time", "")),
        ZoneId.of(zone.getId()), Logic.quietDays(info.get("quiet_days")),
        clamp(intValue(info.get("interval_minutes"), 60), Logic.MIN_INTERVAL_MINUTES, Logic.MAX_INTERVAL_MINUTES));
  }

  private static final class Schedule {
    final java.time.LocalTime wake;
    final java.time.LocalTime bed;
    final ZoneId zone;
    final List<Integer> quietDays;
    final int interval;

    Schedule(java.time.LocalTime wake, java.time.LocalTime bed, ZoneId zone, List<Integer> quietDays, int interval) {
      this.wake = wake;
      this.bed = bed;
      this.zone = zone;
      this.quietDays = quietDays;
      this.interval = interval;
    }

    boolean valid() {
      return wake != null && bed != null && !wake.equals(bed);
    }

    Map<String, Object> payload(ZoneId useZone) {
      Map<String, Object> out = new LinkedHashMap<>();
      out.put("wakeup", String.format("%02d:%02d", wake.getHour(), wake.getMinute()));
      out.put("bedtime", String.format("%02d:%02d", bed.getHour(), bed.getMinute()));
      out.put("timezone", useZone.getId());
      out.put("intervalMinutes", interval);
      out.put("quietDays", new ArrayList<>(quietDays));
      return out;
    }
  }

  // ----- small map/string helpers ------------------------------------------

  @SuppressWarnings("unchecked")
  private static Map<String, Object> asMap(Object value) {
    if (!(value instanceof Map<?, ?> map)) {
      return null;
    }
    return mapCopy(map);
  }

  private static Map<String, Object> mapCopy(Map<?, ?> map) {
    Map<String, Object> copy = new LinkedHashMap<>();
    for (Map.Entry<?, ?> entry : map.entrySet()) {
      copy.put(String.valueOf(entry.getKey()), Store.copyValue(entry.getValue()));
    }
    return copy;
  }

  private static List<String> stringList(Object value) {
    List<String> out = new ArrayList<>();
    if (value instanceof List<?> list) {
      for (Object item : list) {
        if (item instanceof String text && !text.isBlank()) {
          out.add(text);
        }
      }
    }
    return out;
  }

  private static String str(Map<String, Object> map, String key, String fallback) {
    Object value = map == null ? null : map.get(key);
    return value instanceof String text ? text : fallback;
  }

  private static String trim(String value) {
    return value == null ? "" : value.trim();
  }

  static int intValue(Object value, int fallback) {
    if (value instanceof Number number) {
      return number.intValue();
    }
    if (value instanceof String text) {
      try {
        return Integer.parseInt(text.trim());
      } catch (NumberFormatException ignored) {
        return fallback;
      }
    }
    return fallback;
  }

  static int clamp(int value, int min, int max) {
    return Math.max(min, Math.min(max, value));
  }
}
