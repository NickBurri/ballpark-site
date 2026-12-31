"use strict";

function appStoreLink(params) {
  const campaigns = params.getAll("campaign");
  // Keep ad names short and URL-safe. Reject ambiguous duplicate parameters.
  if (campaigns.length !== 1 || !/^[A-Za-z0-9][A-Za-z0-9_.-]{0,29}$/.test(campaigns[0])) {
    return "https://apps.apple.com/app/id6792507439";
  }
  const link = new URL("https://apps.apple.com/app/apple-store/id6792507439");
  link.search = new URLSearchParams({ pt: "129192176", ct: campaigns[0], mt: "8" });
  return link.href;
}

const query = new URLSearchParams(location.search);
const destination = appStoreLink(query);
for (const link of document.querySelectorAll("[data-store]")) link.href = destination;

const language = document.querySelector("#language");
const supported = Array.from(language.options, option => option.value);
const tabs = [...document.querySelectorAll('[role="tab"]')];
const preview = document.querySelector(".tour-visual img[data-screen]");
const today = document.querySelector('[data-screen="today"]');
const description = document.querySelector('meta[name="description"]');

// Use the static page for English, including the no-JavaScript fallback.
const english = {
  title: document.title,
  description: description.content,
  ...englishScreenDescriptions,
};
const strings = document.querySelectorAll("[data-text], [data-label], [data-alt]");
for (const el of strings) {
  if (el.dataset.text) english[el.dataset.text] = el.textContent;
  if (el.dataset.label) english[el.dataset.label] = el.getAttribute("aria-label");
  if (el.dataset.alt) english[el.dataset.alt] = el.alt;
}

function setScreen(image, screen) {
  const lang = language.value;
  image.dataset.screen = screen;
  image.dataset.alt = screen + "Alt";
  image.alt = (translations[lang] || english)[image.dataset.alt];
  image.src = "assets/screens/" + lang + "-" + screen + ".webp";
}

function localize(lang) {
  const copy = translations[lang] || english;
  language.value = lang;
  document.documentElement.lang = lang;
  document.title = copy.title;
  description.content = copy.description;
  document.querySelector('[property="og:title"]').content = copy.title;
  document.querySelector('[property="og:description"]').content = copy.description;
  for (const el of strings) {
    if (el.dataset.text) el.textContent = copy[el.dataset.text];
    if (el.dataset.label) el.setAttribute("aria-label", copy[el.dataset.label]);
    if (el.dataset.alt) el.alt = copy[el.dataset.alt];
  }
  for (const badge of document.querySelectorAll(".badge")) {
    badge.src = "assets/badges/" + lang + ".svg";
  }
  setScreen(today, "today");
  setScreen(preview, preview.dataset.screen);
}

const preferred = [query.get("lang"), ...(navigator.languages || []), navigator.language]
  .filter(Boolean)
  .map(locale => locale.toLowerCase().split("-")[0])
  .find(lang => supported.includes(lang));
localize(preferred || "en");
language.parentElement.hidden = false;
language.addEventListener("change", () => {
  localize(language.value);
  // Remember an explicit choice in this URL, without storing visitor data.
  const url = new URL(location.href);
  url.searchParams.set("lang", language.value);
  history.replaceState(null, "", url);
});

function selectTab(active) {
  for (const tab of tabs) {
    const selected = tab === active;
    tab.setAttribute("aria-selected", selected);
    tab.tabIndex = selected ? 0 : -1;
    document.getElementById(tab.getAttribute("aria-controls")).hidden = !selected;
  }
  setScreen(preview, active.getAttribute("aria-controls"));
}

tabs.forEach((tab, index) => {
  const panel = document.getElementById(tab.getAttribute("aria-controls"));
  panel.setAttribute("role", "tabpanel");
  panel.setAttribute("aria-labelledby", tab.id);
  panel.tabIndex = 0;
  panel.hidden = index !== 0;
  tab.addEventListener("click", () => selectTab(tab));
  tab.addEventListener("keydown", event => {
    const next = {
      ArrowLeft: (index + tabs.length - 1) % tabs.length,
      ArrowRight: (index + 1) % tabs.length,
      Home: 0,
      End: tabs.length - 1,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    selectTab(tabs[next]);
    tabs[next].focus();
  });
});
document.querySelector(".tabs").hidden = false;

// A visit lives only in this document. Keep attribution fixed if the user
// switches language, returns from the App Store or taps the other badge.
function measureStoreVisits() {
  const campaign = new URL(destination).searchParams.get("ct") || "";
  const device = /iPad|Tablet|Android(?!.*Mobile)/i.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
    ? "tablet" : /Mobile|iPhone|iPod/i.test(navigator.userAgent) ? "mobile" : "desktop";
  let visit;
  let clicked = false;

  function report(event) {
    try {
      const body = new Blob([JSON.stringify({ ...visit, event })], { type: "application/json" });
      if (navigator.sendBeacon?.("/api/metrics", body)) return;
      fetch("/api/metrics", { method: "POST", body, keepalive: true }).catch(() => {});
    } catch {
      // Analytics is optional. Never intercept navigation or retry a queued event.
    }
  }

  function start() {
    if (visit || document.visibilityState !== "visible" || document.prerendering) return;
    visit = { campaign, device, language: language.value, day: new Date().toISOString().slice(0, 10) };
    report("visit");
  }
  function onClick(event) {
    if (clicked || !event.isTrusted || event.defaultPrevented) return;
    if (event.type === "auxclick" && event.button !== 1) return;
    start();
    if (!visit) return;
    clicked = true;
    report(event.currentTarget.dataset.store);
  }
  for (const link of document.querySelectorAll("[data-store]")) {
    link.addEventListener("click", onClick);
    link.addEventListener("auxclick", onClick);
  }
  document.addEventListener("visibilitychange", start);
  document.addEventListener("prerenderingchange", start);
  start();
}

if (["ballpark-macrotracker.pages.dev", "localhost", "127.0.0.1"].includes(location.hostname)) {
  measureStoreVisits();
}
