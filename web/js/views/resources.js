import { el, icon } from "../dom.js";

const CATEGORIES = [
  { key: "all", label: "All resources" },
  { key: "crisis", label: "Crisis support" },
  { key: "lonely", label: "Loneliness" },
  { key: "connect", label: "Staying connected" },
  { key: "health", label: "Health" },
  { key: "carers", label: "For carers" }
];

const CATEGORY_LABELS = Object.fromEntries(CATEGORIES.map((item) => [item.key, item.label]));

const RESOURCES = [
  {
    title: "Find A Helpline",
    category: "crisis",
    region: "Global",
    body: "Free, confidential crisis lines in many countries. Choose your country to see who you can call or text now.",
    url: "https://findahelpline.com/",
    icon: "phone"
  },
  {
    title: "Befrienders Worldwide",
    category: "crisis",
    region: "Global",
    body: "Emotional support centres in many countries. Find a listening service near you.",
    url: "https://befrienders.org/",
    icon: "message"
  },
  {
    title: "IASP crisis centre directory",
    category: "crisis",
    region: "Global",
    body: "A directory of crisis centres and helplines from the International Association for Suicide Prevention.",
    url: "https://www.iasp.info/crisis-centres-helplines/",
    icon: "shield"
  },
  {
    title: "988 Suicide & Crisis Lifeline",
    category: "crisis",
    region: "United States",
    body: "Call or text 988 in the US for free, private support 24 hours a day.",
    url: "https://988lifeline.org/",
    icon: "phone"
  },
  {
    title: "Samaritans",
    category: "crisis",
    region: "UK & Ireland",
    body: "Call 116 123 free, any time, or find other ways to talk about how you feel.",
    url: "https://www.samaritans.org/",
    icon: "message"
  },
  {
    title: "Lifeline",
    category: "crisis",
    region: "Australia",
    body: "Call 13 11 14 for crisis support and suicide prevention, 24 hours a day.",
    url: "https://www.lifeline.org.au/",
    icon: "phone"
  },
  {
    title: "Crisis Text Line",
    category: "crisis",
    region: "US, UK & Canada",
    body: "Text-based crisis support. Check the site for the current text number in your country.",
    url: "https://www.crisistextline.org/",
    icon: "message"
  },
  {
    title: "Coping with loneliness",
    category: "lonely",
    region: "UK",
    body: "Practical ways to cope with loneliness and build connections day by day.",
    url: "https://www.mentalhealth.org.uk/explore-mental-health/loneliness/help-and-advice",
    icon: "message"
  },
  {
    title: "Loneliness and isolation: tips for staying connected",
    category: "lonely",
    region: "United States",
    body: "Ideas for keeping in touch, sharing activities, and building supportive relationships.",
    url: "https://www.nia.nih.gov/health/loneliness-and-social-isolation/loneliness-and-social-isolation-tips-staying-connected",
    icon: "user"
  },
  {
    title: "Age UK: loneliness",
    category: "lonely",
    region: "UK",
    body: "Why loneliness happens later in life, what can help, and where to find local support.",
    url: "https://www.ageuk.org.uk/information-advice/health-wellbeing/loneliness/",
    icon: "user"
  },
  {
    title: "Mind: loneliness",
    category: "lonely",
    region: "UK",
    body: "How loneliness can affect your mental health and small steps that can make a difference.",
    url: "https://www.mind.org.uk/information-support/tips-for-everyday-living/loneliness/",
    icon: "book"
  },
  {
    title: "Better Health Channel: loneliness",
    category: "lonely",
    region: "Australia",
    body: "What loneliness is, how it affects health, and ways to reconnect with others.",
    url: "https://www.betterhealth.vic.gov.au/health/healthyliving/loneliness",
    icon: "book"
  },
  {
    title: "ReachOut: loneliness",
    category: "lonely",
    region: "Australia",
    body: "Ideas for meeting people, staying close to friends, and coping when you feel alone.",
    url: "https://au.reachout.com/challenges-and-crises/loneliness",
    icon: "message"
  },
  {
    title: "Building stronger connections",
    category: "connect",
    region: "United States",
    body: "The US Surgeon General's guidance on strengthening connection in daily life.",
    url: "https://www.hhs.gov/surgeongeneral/reports-and-publications/connection/index.html",
    icon: "clock"
  },
  {
    title: "Campaign to End Loneliness",
    category: "connect",
    region: "UK",
    body: "Research and practical ideas to build connections in your community.",
    url: "https://www.campaigntoendloneliness.org/",
    icon: "user"
  },
  {
    title: "VolunteerMatch",
    category: "connect",
    region: "United States & online",
    body: "Find a cause near you or online. Volunteering is a steady way to meet people.",
    url: "https://www.volunteermatch.org/",
    icon: "user"
  },
  {
    title: "Meetup",
    category: "connect",
    region: "Global",
    body: "Find local groups for walks, hobbies, games, language practice and more.",
    url: "https://www.meetup.com/",
    icon: "calendar"
  },
  {
    title: "Understand social isolation",
    category: "health",
    region: "United States",
    body: "What isolation is, why it matters, and approaches that help people reconnect.",
    url: "https://www.cdc.gov/social-connectedness/data-research/promising-approaches/index.html",
    icon: "book"
  },
  {
    title: "How isolation affects health",
    category: "health",
    region: "United States",
    body: "How loneliness and social isolation can affect mental and physical health.",
    url: "https://www.cdc.gov/social-connectedness/risk-factors/index.html",
    icon: "shield"
  },
  {
    title: "Carers UK",
    category: "carers",
    region: "UK",
    body: "Help and advice for people who care for a family member or friend.",
    url: "https://www.carersuk.org/",
    icon: "user"
  },
  {
    title: "Family Caregiver Alliance",
    category: "carers",
    region: "United States",
    body: "Support, education and resources for family caregivers.",
    url: "https://www.caregiver.org/",
    icon: "book"
  }
];

export function render(ctx) {
  const user = ctx?.state?.user;
  const emergencyNumber = user?.emergencyNumber || "";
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
          text: "Social isolation is common and treatable. These guides and helplines come from public health and mental health services. Choose a topic or search by country."
        })
      )
    )
  );

  const crisisActions = el("div", { class: "crisis-actions" });
  if (emergencyNumber) {
    crisisActions.append(
      el("a", { class: "btn btn-alert", href: `tel:${emergencyNumber}` }, icon("phone"), `Call ${emergencyNumber}`)
    );
  }
  crisisActions.append(
    el(
      "button",
      {
        class: "btn btn-light",
        type: "button",
        onclick: () => document.dispatchEvent(new CustomEvent("cura:navigate", { detail: { view: "settings" } }))
      },
      emergencyNumber ? "Change number" : "Save an emergency number"
    )
  );
  root.append(
    el(
      "section",
      { class: "crisis-card", "aria-labelledby": "crisis-title" },
      el("span", { class: "crisis-icon" }, icon("alert")),
      el(
        "div",
        { class: "crisis-copy" },
        el("h2", { id: "crisis-title", text: "If you are in danger now" }),
        el("p", {
          class: "small",
          text: "Call your local emergency number now. CURA is not an emergency service and cannot call anyone. Common numbers: US 911, UK 999, EU 112, India 112, Australia 000, Canada 911."
        })
      ),
      crisisActions
    )
  );

  // Toolbar: search and category chips.
  const searchInput = el("input", {
    type: "search",
    id: "resource-search",
    placeholder: "Search by topic, country or title",
    autocomplete: "off",
    "aria-label": "Search resources"
  });
  const searchWrap = el("div", { class: "search-field" }, icon("search"), searchInput);
  const countLine = el("p", { class: "small resource-count", role: "status", "aria-live": "polite" });
  const chips = el("div", { class: "chip-row", role: "group", "aria-label": "Resource topics" });
  let category = "all";
  const chipButtons = new Map();

  CATEGORIES.forEach((item) => {
    const button = el(
      "button",
      { class: "filter-chip", type: "button", "aria-pressed": String(item.key === category) },
      item.label
    );
    button.addEventListener("click", () => {
      category = item.key;
      chipButtons.forEach((node, key) => node.setAttribute("aria-pressed", String(key === category)));
      renderList();
    });
    chipButtons.set(item.key, button);
    chips.append(button);
  });

  root.append(el("div", { class: "resource-toolbar" }, searchWrap, chips, countLine));

  const list = el("div", { class: "resource-list" });
  const empty = el(
    "div",
    { class: "empty-state resource-empty", hidden: true },
    el("span", { class: "empty-icon" }, icon("search")),
    el("h2", { text: "No resources match that search." }),
    el("p", { class: "small", text: "Try a different word, or choose All resources." })
  );

  function renderList() {
    const query = searchInput.value.trim().toLowerCase();
    const visible = RESOURCES.filter((resource) => {
      if (category !== "all" && resource.category !== category) return false;
      if (!query) return true;
      return [resource.title, resource.body, resource.region, CATEGORY_LABELS[resource.category] || ""]
        .join(" ")
        .toLowerCase()
        .includes(query);
    });
    list.replaceChildren();
    visible.forEach((resource) => {
      list.append(
        el(
          "a",
          {
            class: `resource resource--${resource.category}`,
            href: resource.url,
            target: "_blank",
            rel: "noopener noreferrer"
          },
          el("span", { class: "resource-icon" }, icon(resource.icon)),
          el(
            "span",
            { class: "resource-body" },
            el("span", {
              class: "resource-meta",
              text: `${CATEGORY_LABELS[resource.category] || "Resource"} · ${resource.region}`
            }),
            el("h2", { text: resource.title }),
            el("p", { text: resource.body }),
            el(
              "span",
              { class: "resource-open" },
              "Read the guide",
              icon("external"),
              el("span", { class: "sr-only", text: " (opens in a new tab)" })
            )
          )
        )
      );
    });
    empty.hidden = visible.length > 0;
    countLine.textContent = `Showing ${visible.length} of ${RESOURCES.length} resources.`;
  }

  searchInput.addEventListener("input", renderList);
  root.append(list, empty);

  root.append(
    el(
      "div",
      { class: "privacy-note" },
      icon("info"),
      el("span", {
        text: "CURA does not control these sites and does not track the links you open. They open in a new tab. Helpline numbers and hours can change, so check the site before you call."
      })
    )
  );

  renderList();
  return root;
}
