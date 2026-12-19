(() => {
  "use strict";
  // ARFTECH customer preferences foundation. Deliberately independent of wallet,
  // checkout, authentication and payment modules.
  const KEY = "arftech.customer.preferences.v1";
  const LANGUAGES = [
    ["en", "English"], ["fr", "Français"], ["ha", "Hausa"],
    ["yo", "Yorùbá"], ["ig", "Igbo"], ["ar", "العربية"]
  ];
  const defaults = { theme: "system", language: "en" };
  const read = () => {
    try {
      const stored = JSON.parse(localStorage.getItem(KEY) || "{}");
      return {
        theme: ["system", "light", "dark"].includes(stored.theme) ? stored.theme : defaults.theme,
        language: LANGUAGES.some(([code]) => code === stored.language) ? stored.language : defaults.language
      };
    } catch { return { ...defaults }; }
  };
  let preferences = read();
  const save = () => {
    try { localStorage.setItem(KEY, JSON.stringify(preferences)); } catch {}
  };
  const applyTheme = () => {
    const dark = preferences.theme === "dark" ||
      (preferences.theme === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
    document.documentElement.dataset.arfTheme = dark ? "dark" : "light";
    document.documentElement.style.colorScheme = dark ? "dark" : "light";
  };
  const applyLanguage = () => {
    document.documentElement.lang = preferences.language;
    document.documentElement.dir = preferences.language === "ar" ? "rtl" : "ltr";
    document.documentElement.dataset.arfLanguage = preferences.language;
    document.dispatchEvent(new CustomEvent("arftech:languagechange", { detail: { language: preferences.language } }));
  };
  const mount = () => {
    if (document.getElementById("arftech-preferences")) return;
    const host = document.createElement("div");
    host.id = "arftech-preferences";
    host.className = "arftech-preferences";
    host.innerHTML = `
      <label class="arf-pref-control"><span aria-hidden="true">◐</span><span class="arf-pref-label">Theme</span>
        <select data-theme aria-label="Colour theme">
          <option value="system">System</option><option value="light">Light</option><option value="dark">Dark</option>
        </select>
      </label>
      <label class="arf-pref-control"><span aria-hidden="true">文</span><span class="arf-pref-label">Language</span>
        <select data-language aria-label="Language">
          ${LANGUAGES.map(([code, name]) => `<option value="${code}">${name}</option>`).join("")}
        </select>
      </label>`;
    // The announcement strip is outside the navigation flex layout, so the
    // controls cannot displace the brand, menu button, or navigation links.
    const strip = document.querySelector(".announcement");
    const header = document.querySelector("header, .site-header, .header, .topbar, .dash-topline");
    if (strip) strip.append(host);
    else if (header) header.append(host);
    else document.body.prepend(host);
    host.querySelector("[data-theme]").value = preferences.theme;
    host.querySelector("[data-language]").value = preferences.language;
    host.querySelector("[data-theme]").addEventListener("change", event => {
      preferences.theme = event.target.value; save(); applyTheme();
    });
    host.querySelector("[data-language]").addEventListener("change", event => {
      preferences.language = event.target.value; save(); applyLanguage();
    });
  };
  applyTheme();
  applyLanguage();
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount, { once: true });
  else mount();
  window.matchMedia("(prefers-color-scheme: dark)").addEventListener?.("change", () => {
    if (preferences.theme === "system") applyTheme();
  });
  window.ARFTECHPreferences = Object.freeze({
    get: () => ({ ...preferences }),
    set: (next) => {
      if (next.theme && ["system", "light", "dark"].includes(next.theme)) preferences.theme = next.theme;
      if (next.language && LANGUAGES.some(([code]) => code === next.language)) preferences.language = next.language;
      save(); applyTheme(); applyLanguage();
      const ui = document.getElementById("arftech-preferences");
      if (ui) { ui.querySelector("[data-theme]").value = preferences.theme; ui.querySelector("[data-language]").value = preferences.language; }
    }
  });
})();
