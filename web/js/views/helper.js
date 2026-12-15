import { api } from "../api.js";
import { el, icon } from "../dom.js";
import { state } from "../state.js";

const SUGGESTIONS = [
  "How do check-ins work?",
  "Find a pharmacy",
  "I'm feeling stressed"
];

function chatKey(name) {
  return `cura.chat.${name}`;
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
    // The chat still works for this view without storage.
  }
}

function bubble(role, text) {
  return el(
    "div",
    { class: `bubble${role === "user" ? " bubble--user" : ""}` },
    el("span", { class: "bubble-label", text: role === "user" ? "You" : "Digital helper" }),
    el("p", { class: "bubble-text", text })
  );
}

export function render(ctx) {
  const user = ctx.state.user;
  loadChat(user.name);

  const root = el("section", { class: "view" });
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
          text: "Ask about CURA, nearby care, or how you feel. Replies come from an AI helper and can be wrong."
        })
      )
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
      text: "The helper is not a crisis line and cannot send help. If you are in danger, call your local emergency number."
    })
  );
  root.append(panel);

  let busy = false;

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
        text: "I can explain the app, help with your schedule, or suggest where to find care. What is on your mind?"
      }),
      suggestions
    );
  }

  function renderLog() {
    log.replaceChildren();
    if (state.chat.length === 0) {
      log.append(intro());
    } else {
      state.chat.forEach((message) => {
        log.append(bubble(message.role, message.content));
      });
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
      saveChat(user.name);
      if (!ctx.signal.aborted) {
        renderLog();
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
    saveChat(user.name);
    input.value = "";
    renderLog();
    requestReply();
  }

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    send();
  });

  renderLog();
  window.requestAnimationFrame(() => {
    scrollLog();
    input.focus();
  });
  return root;
}
