import { api } from "./api.js";
import { el, setBusy } from "./dom.js";
import { initTheme } from "./theme.js";

initTheme();

const card = document.getElementById("contact-card");
const token = new URLSearchParams(window.location.search).get("token") || "";
let current = null;

function replaceCard(...children) {
  card.replaceChildren(...children);
}

function statusView(status) {
  if (status === "confirmed") {
    return el(
      "div",
      { class: "contact-state contact-state--ok" },
      el("strong", { text: "You are confirmed." }),
      el("p", { class: "contact-copy", text: "CURA can now email you if this person misses a check-in or taps “I need help”. You may also get an all-clear email when they answer later." })
    );
  }
  if (status === "declined") {
    return el(
      "div",
      { class: "contact-state contact-state--declined" },
      el("strong", { text: "You declined email alerts." }),
      el("p", { class: "contact-copy", text: "You will not get alert emails. You can change your mind below." })
    );
  }
  return el(
    "div",
    { class: "contact-state" },
    el("strong", { text: "Your email is waiting for confirmation." }),
    el("p", { class: "contact-copy", text: "Choose Confirm to agree to alert emails, or Decline to say no." })
  );
}

function renderDecision(data) {
  current = data;
  const status = data.status || "pending";
  const name = data.userName || "This person";
  const contactName = data.contactName || "there";
  const actions = el("div", { class: "contact-actions" });
  const message = el("p", { class: "contact-status", role: "status", "aria-live": "polite" });

  async function decide(decision, buttonNode) {
    setBusy(buttonNode, true);
    message.textContent = "";
    try {
      const result = await api.contactDecision(token, decision);
      current = { ...current, status: result.status, userName: result.userName, contactName: result.contactName };
      renderDecision(current);
    } catch (error) {
      setBusy(buttonNode, false);
      message.textContent = error.message || "That did not work. Try again.";
    }
  }

  if (status !== "confirmed") {
    const confirm = el("button", { class: "btn btn-primary", type: "button" }, "Confirm email alerts");
    confirm.addEventListener("click", () => decide("confirm", confirm));
    actions.append(confirm);
  }
  if (status !== "declined") {
    const decline = el("button", { class: "btn btn-quiet", type: "button" }, status === "confirmed" ? "Stop email alerts" : "Decline");
    decline.addEventListener("click", () => decide("decline", decline));
    actions.append(decline);
  }

  replaceCard(
    el("p", { class: "contact-eyebrow", text: "CURA trusted contact" }),
    el("h1", { text: `Hello, ${contactName}.` }),
    el("p", {
      class: "contact-copy",
      text: `${name} listed you as a trusted contact in CURA. CURA is a quiet safety check-in app for people who live alone.`
    }),
    el(
      "ul",
      { class: "contact-list" },
      el("li", {}, el("strong", { text: "Missed check-in email. " }), "If they do not answer a routine check-in within their chosen delay, CURA can email you so you can check on them."),
      el("li", {}, el("strong", { text: "Help email. " }), "If they tap “I need help”, CURA can email you right away. A location link is included only when they choose to share it."),
      el("li", {}, el("strong", { text: "All-clear email. " }), "If they answer and say they are okay after an alert, CURA tells you that too."),
      el("li", {}, el("strong", { text: "No automatic calls. " }), "CURA cannot call anyone or contact emergency services. You decide what to do with an alert.")
    ),
    statusView(status),
    actions,
    message,
    el("p", {
      class: "contact-note",
      text: `Your email is shared only with CURA so it can send these alerts for ${name}. Ask ${name} to remove you at any time. CURA never records audio and never shares their private check-in history.`
    })
  );
}

function renderError(message) {
  replaceCard(
    el("p", { class: "contact-eyebrow", text: "CURA trusted contact" }),
    el("h1", { text: "This link did not work." }),
    el("p", { class: "contact-copy", text: message || "This confirmation link is not valid or was replaced. Ask for a new link." }),
    el("div", { class: "contact-actions" }, el("a", { class: "btn btn-primary", href: "/" }, "Open CURA"))
  );
}

async function load() {
  if (!token) {
    renderError("This link has no confirmation token. Open the full link from the email.");
    return;
  }
  if (document.documentElement.dataset.server !== "on") {
    renderError("This link only works on the CURA server that sent the email.");
    return;
  }
  try {
    const data = await api.contactConsent(token);
    renderDecision(data);
  } catch (error) {
    renderError(error.message);
  }
}

if (card) {
  load();
}
