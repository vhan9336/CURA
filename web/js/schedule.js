import { api } from "./api.js";
import { $, $$, clearFieldErrors, setBusy, setStatus, showFieldError, toast } from "./dom.js";
import { closeDialog, openDialog } from "./dialogs.js";
import { state } from "./state.js";

const DIALOG = $("#schedule-dialog");
const FORM = $("#schedule-form");
const STATUS = $("#schedule-status");
const WAKEUP = $("#schedule-wakeup");
const BEDTIME = $("#schedule-bedtime");
const INTERVAL = $("#schedule-interval");
const QUIET = $("#schedule-quiet-days");
const ZONE_NOTE = $("[data-schedule-zone]");

function browserZone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "";
  } catch (error) {
    return "";
  }
}

function prefill() {
  const schedule = state.user?.schedule;
  if (WAKEUP) WAKEUP.value = schedule?.wakeup || "07:00";
  if (BEDTIME) BEDTIME.value = schedule?.bedtime || "22:00";
  if (INTERVAL) INTERVAL.value = String(schedule?.intervalMinutes || 60);
  const quiet = new Set((schedule?.quietDays || []).map(Number));
  $$("input[name='quietDays']", QUIET || document).forEach((input) => {
    input.checked = quiet.has(Number(input.value));
  });
  if (ZONE_NOTE) {
    ZONE_NOTE.textContent = `Times use your device time zone (${browserZone() || schedule?.timezone || "local time"}).`;
  }
}

export function initSchedule() {
  FORM?.addEventListener("submit", async (event) => {
    event.preventDefault();
    clearFieldErrors(FORM);
    setStatus(STATUS, "");

    const wakeup = WAKEUP?.value || "";
    const bedtime = BEDTIME?.value || "";
    const intervalMinutes = Number(INTERVAL?.value || 60);
    let firstBad = null;
    if (!wakeup) {
      firstBad = showFieldError(FORM, "wakeup", "Choose a wake-up time.");
    }
    if (!bedtime && !firstBad) {
      firstBad = showFieldError(FORM, "bedtime", "Choose a bedtime.");
    }
    if (wakeup && bedtime && wakeup === bedtime) {
      firstBad = showFieldError(FORM, "bedtime", "Wake-up time and bedtime must be different.");
    }
    if (!firstBad && (!Number.isFinite(intervalMinutes) || intervalMinutes < 30 || intervalMinutes > 180)) {
      setStatus(STATUS, "Choose a check-in gap between 30 and 180 minutes.", "error");
      INTERVAL?.focus();
      return;
    }
    if (firstBad) {
      setStatus(STATUS, "Check the times and try again.", "error");
      firstBad.focus();
      return;
    }

    const quietDays = $$("input[name='quietDays']:checked", QUIET || FORM)
      .map((input) => Number(input.value))
      .filter((value) => Number.isInteger(value) && value >= 1 && value <= 7);
    const timezone = browserZone() || state.user?.schedule?.timezone || "";

    const submit = FORM.querySelector('button[type="submit"]');
    setBusy(submit, true);
    try {
      const data = await api.schedule({ wakeup, bedtime, timezone, intervalMinutes, quietDays });
      state.user = data.user;
      closeDialog(DIALOG);
      toast("Schedule saved. CURA will use these hours.");
      document.dispatchEvent(new CustomEvent("cura:user-updated", { detail: { rerender: true } }));
    } catch (error) {
      if (error.status === 401) {
        closeDialog(DIALOG);
        document.dispatchEvent(new CustomEvent("cura:session-expired"));
        return;
      }
      if (error.field === "wakeup" || error.field === "bedtime") {
        const input = showFieldError(FORM, error.field, error.message);
        input?.focus();
        setStatus(STATUS, "Check the highlighted time.", "error");
      } else {
        setStatus(STATUS, error.message || "The schedule could not be saved.", "error");
      }
    } finally {
      setBusy(submit, false);
    }
  });
}

export function openSchedule() {
  if (!DIALOG) {
    return;
  }
  prefill();
  clearFieldErrors(FORM);
  setStatus(STATUS, "");
  openDialog(DIALOG);
  window.requestAnimationFrame(() => WAKEUP?.focus());
}
