import { api } from "./api.js";
import { $, clearFieldErrors, setBusy, setStatus, showFieldError, toast } from "./dom.js";
import { closeDialog, openDialog } from "./dialogs.js";
import { state } from "./state.js";

const DIALOG = $("#schedule-dialog");
const FORM = $("#schedule-form");
const STATUS = $("#schedule-status");
const WAKEUP = $("#schedule-wakeup");
const BEDTIME = $("#schedule-bedtime");

function prefill() {
  const schedule = state.user?.schedule;
  if (WAKEUP) WAKEUP.value = schedule?.wakeup || "07:00";
  if (BEDTIME) BEDTIME.value = schedule?.bedtime || "22:00";
}

export function initSchedule() {
  FORM?.addEventListener("submit", async (event) => {
    event.preventDefault();
    clearFieldErrors(FORM);
    setStatus(STATUS, "");

    const wakeup = WAKEUP?.value || "";
    const bedtime = BEDTIME?.value || "";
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
    if (firstBad) {
      setStatus(STATUS, "Check the times and try again.", "error");
      firstBad.focus();
      return;
    }

    const submit = FORM.querySelector('button[type="submit"]');
    setBusy(submit, true);
    try {
      const data = await api.schedule(wakeup, bedtime);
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
      if (error.field) {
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
