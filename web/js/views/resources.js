import { el, icon } from "../dom.js";

const RESOURCES = [
  {
    title: "Understand social isolation",
    body: "What isolation is, why it matters, and approaches that help people reconnect.",
    url: "https://www.cdc.gov/social-connectedness/data-research/promising-approaches/index.html",
    icon: "book"
  },
  {
    title: "Coping with loneliness",
    body: "Practical ways to cope with loneliness and build connections day by day.",
    url: "https://www.mentalhealth.org.uk/explore-mental-health/loneliness/help-and-advice",
    icon: "message"
  },
  {
    title: "Tips for staying connected",
    body: "Ideas for keeping in touch, sharing activities, and building supportive relationships.",
    url: "https://www.nia.nih.gov/health/loneliness-and-social-isolation/loneliness-and-social-isolation-tips-staying-connected",
    icon: "user"
  },
  {
    title: "How isolation affects health",
    body: "How loneliness and social isolation can affect mental and physical health.",
    url: "https://www.cdc.gov/social-connectedness/risk-factors/index.html",
    icon: "shield"
  },
  {
    title: "Building stronger connections",
    body: "The U.S. Surgeon General's guidance on strengthening connection in daily life.",
    url: "https://www.hhs.gov/surgeongeneral/reports-and-publications/connection/index.html",
    icon: "clock"
  }
];

export function render() {
  const root = el("section", { class: "view" });
  root.append(
    el(
      "div",
      { class: "view-head" },
      el(
        "div",
        {},
        el("p", { class: "eyebrow", text: "Resources" }),
        el("h1", { text: "Places to read next." }),
        el("p", {
          class: "small",
          text: "Social isolation is common and treatable. These guides come from public health and mental health services."
        })
      )
    )
  );

  const list = el("div", { class: "resource-list" });
  RESOURCES.forEach((resource) => {
    list.append(
      el(
        "a",
        {
          class: "resource",
          href: resource.url,
          target: "_blank",
          rel: "noopener noreferrer"
        },
        el("span", { class: "resource-icon" }, icon(resource.icon)),
        el(
          "span",
          { class: "resource-body" },
          el("h2", { text: resource.title }),
          el("p", { text: resource.body }),
          el("span", { class: "resource-open" }, "Read the guide", icon("external"), el("span", { class: "sr-only", text: " (opens in a new tab)" }))
        )
      )
    );
  });
  root.append(list);

  root.append(
    el(
      "div",
      { class: "privacy-note" },
      icon("info"),
      el("span", {
        text: "CURA does not control these sites and does not track the links you open. They open in a new tab."
      })
    )
  );
  return root;
}
