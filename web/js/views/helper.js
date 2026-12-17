import { api } from "../api.js";
import { el, icon, setBusy, toast } from "../dom.js";
import { state } from "../state.js";

const SUGGESTIONS = [
  "How do check-ins work?",
  "Change my schedule to 08:00 and 23:00",
  "Find a pharmacy",
  "I'm feeling stressed",
  "When is my next check-in?"
];

function chatKey(name) {
  return `cura.chat.${name}`;
}

function browserZone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "";
  } catch (error) {
    return "";
  }
}

function loadChat(name) {
  if (state.chat.length > 0) {
    return;
  }
  try {
    const raw = sessionStorage.getItem(chatKey(name));
    const saved = raw ? JSON.parse(raw) : null;
    if (Array.isArray(saved)) {
      state.chat = saved
        .filter(
          (message) =>
            message &&
            (message.role === "user" || message.role === "assistant") &&
            typeof message.content === "string"
        )
        .slice(-20);
    }
  } catch (error) {
    state.chat = [];
  }
}

function saveChat(name) {
  try {
    sessionStorage.setItem(chatKey(name), JSON.stringify(state.chat.slice(-20)));
  } catch (error) {
    // The chat still works for this session without storage.
  }
}

function bubble(role, text, extraClass = "") {
  return el(
    "div",
    { class: `bubble${role === "user" ? " bubble--user" : ""}${extraClass ? " " + extraClass : ""}` },
    el("span", { class: "bubble-label", text: role === "user" ? "You" : "Digital helper" }),
    el("p", { class: "bubble-text", text })
  );
}

export function render(ctx) {
  const user = ctx.state.user;
  loadChat(user.name);

  const root = el("section", { class: "view" });
  const clearButton = el("button", { class: "btn btn-quiet", type: "button" }, icon("trash"), "Clear chat");
  root.append(
    el(
      "div",
      { class: "view-head" },
      el(
        "div",
        {},
        el("p", { class: "eyebrow", text: "Digital helper" }),
        el("h1", { text: "A calm place to ask." }),
        el("p", {
          class: "small",
          text: "Ask about CURA, nearby care, or how you feel. Replies come from an AI helper and can be wrong. Chat is kept only in this browser tab."
        })
      ),
      el("div", { class: "view-actions" }, clearButton)
    )
  );

  const panel = el("div", { class: "chat-panel" });
  const log = el("div", { class: "chat-log", "aria-label": "Conversation" });
  const status = el("p", { class: "sr-only", role: "status", "aria-live": "polite" });
  const form = el("form", { class: "chat-form", novalidate: true });
  const input = el("input", {
    type: "text",
    id: "chat-input",
    name: "message",
    placeholder: "Ask about CURA, a pharmacy, or how you feel…",
    autocomplete: "off",
    maxlength: "4000",
    "aria-label": "Message the digital helper"
  });
  const sendButton = el(
    "button",
    { class: "chat-send", type: "submit", "aria-label": "Send message" },
    icon("send")
  );
  form.append(input, sendButton);

  panel.append(log, status, form);
  panel.append(
    el("p", {
      class: "chat-note",
      text: "The helper is not a crisis line and cannot send help. Chat is not saved to your account. If you are in danger, call your local emergency number."
    })
  );
  root.append(panel);

  let busy = false;
  let pendingAction = null;

  function scrollLog() {
    log.scrollTop = log.scrollHeight;
  }

  function intro() {
    const suggestions = el("div", { class: "suggestions" });
    SUGGESTIONS.forEach((text) => {
      const button = el("button", { class: "suggestion", type: "button", text });
      button.addEventListener("click", () => send(text));
      suggestions.append(button);
    });
    return el(
      "div",
      { class: "chat-intro" },
      el("h2", { text: "Hi, I'm the CURA helper." }),
      el("p", {
        class: "small",
        text: "I can explain the app, suggest a schedule you can apply, or share ideas for finding care. What is on your mind?"
      }),
      suggestions
    );
  }

  function actionCard(action) {
    const card = el(
      "div",
      { class: "helper-action", role: "group", "aria-label": "Suggested schedule change" },
      el("p", {
        class: "helper-action-title",
        text: `Change your schedule to ${action.wakeup}–${action.bedtime}?`
      }),
      el("p", {
        class: "small",
        text: "This is a suggestion. Nothing changes until you press Apply."
      })
    );
    const apply = el("button", { class: "btn btn-primary", type: "button" }, "Apply schedule");
    const dismiss = el("button", { class: "btn btn-quiet", type: "button" }, "Not now");
    const row = el("div", { class: "helper-action-buttons" }, apply, dismiss);
    card.append(row);

    apply.addEventListener("click", async () => {
      setBusy(apply, true);
      dismiss.disabled = true;
      try {
        const current = state.user?.schedule;
        const data = await api.schedule({
          wakeup: action.wakeup,
          bedtime: action.bedtime,
          timezone: browserZone() || current?.timezone || "",
          intervalMinutes: current?.intervalMinutes || 60,
          quietDays: current?.quietDays || []
        });
        state.user = data.user;
        document.dispatchEvent(new CustomEvent("cura:user-updated", { detail: { rerender: false } }));
        pendingAction = null;
        state.chat.push({
          role: "assistant",
          content: `Schedule saved. New waking hours: ${action.wakeup} to ${action.bedtime}.`
        });
        saveChat(user.name);
        renderLog();
        toast("Schedule saved.");
      } catch (error) {
        if (error.status === 401) {
          document.dispatchEvent(new CustomEvent("cura:session-expired"));
          return;
        }
        setBusy(apply, false);
        dismiss.disabled = false;
        toast(error.message || "The schedule could not be saved. Try again.", "error");
      }
    });
    dismiss.addEventListener("click", () => {
      pendingAction = null;
      renderLog();
    });
    return card;
  }

  function renderLog() {
    log.replaceChildren();
    if (state.chat.length === 0) {
      log.append(intro());
    } else {
      state.chat.forEach((message) => {
        log.append(bubble(message.role, message.content));
      });
      if (pendingAction) {
        log.append(actionCard(pendingAction));
      }
    }
    scrollLog();
  }

  async function requestReply() {
    if (busy) {
      return;
    }
    busy = true;
    input.disabled = true;
    sendButton.disabled = true;
    status.textContent = "The helper is thinking.";

    const typing = el(
      "div",
      { class: "typing" },
      el("span", { class: "typing-dots" }, el("span"), el("span"), el("span")),
      "Thinking"
    );
    log.append(typing);
    scrollLog();

    try {
      const messages = state.chat
        .slice(-12)
        .filter((message) => message.role === "user" || message.role === "assistant")
        .map((message) => ({ role: message.role, content: message.content }));
      const data = await api.chat(messages);
      state.chat = state.chat.slice(-20);
      state.chat.push({ role: "assistant", content: data.reply });
      pendingAction = data.action && data.action.type === "schedule" ? data.action : null;
      saveChat(user.name);
      if (!ctx.signal.aborted) {
        renderLog();
        if (data.crisis) {
          const crisis = el(
            "div",
            { class: "helper-crisis", role: "alert" },
            el("p", { class: "small", text: "You do not have to handle this alone. Open the Resources page for crisis lines, or open a check-in to reach your trusted contacts." }),
            el(
              "div",
              { class: "helper-action-buttons" },
              el(
                "button",
                {
                  class: "btn btn-primary",
                  type: "button",
                  onclick: () => ctx.navigate("resources")
                },
                "Open crisis resources"
              ),
              el(
                "button",
                {
                  class: "btn btn-quiet",
                  type: "button",
                  onclick: () => {
                    ctx.openCheckin("routine", { trigger: "manual" });
                  }
                },
                "Open check-in"
              )
            )
          );
          log.append(crisis);
          scrollLog();
        }
        status.textContent = "New reply from the digital helper.";
      }
    } catch (error) {
      typing.remove();
      if (error.status === 401) {
        document.dispatchEvent(new CustomEvent("cura:session-expired"));
        return;
      }
      if (!ctx.signal.aborted) {
        const retry = el("button", { class: "suggestion", type: "button" }, "Try again");
        retry.addEventListener("click", () => {
          errorNode.remove();
          requestReply();
        });
        const errorNode = el(
          "div",
          { class: "bubble bubble--system", role: "alert" },
          el("span", { class: "bubble-label", text: "Helper" }),
          el("p", { class: "bubble-text", text: error.message || "The helper did not answer. Try again." }),
          retry
        );
        log.append(errorNode);
        status.textContent = "The helper did not answer.";
        scrollLog();
      }
    } finally {
      busy = false;
      input.disabled = false;
      sendButton.disabled = false;
      input.focus();
    }
  }

  function send(text) {
    const value = String(text ?? input.value).trim();
    if (!value || busy) {
      return;
    }
    state.chat.push({ role: "user", content: value });
    if (state.chat.length > 20) {
      state.chat = state.chat.slice(-20);
    }
    pendingAction = null;
    saveChat(user.name);
    input.value = "";
    renderLog();
    requestReply();
  }

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    send();
  });

  clearButton.addEventListener("click", () => {
    state.chat = [];
    pendingAction = null;
    try {
      sessionStorage.removeItem(chatKey(user.name));
    } catch (error) {
      // Clearing storage is optional.
    }
    renderLog();
    input.focus();
    toast("Chat cleared.");
  });

  renderLog();
  window.requestAnimationFrame(() => {
    scrollLog();
    input.focus();
  });
  return root;
}
