(() => {
  "use strict";
  const KEY = "arftech.command-centre.theme.v1";
  const allowed = new Set(["system", "light", "dark"]);
  const read = () => {
    try { const value = localStorage.getItem(KEY); return allowed.has(value) ? value : "system"; }
    catch { return "system"; }
  };
  let preference = read();
  const media = window.matchMedia("(prefers-color-scheme: dark)");
  const apply = () => {
    const dark = preference === "dark" || (preference === "system" && media.matches);
    document.documentElement.dataset.arfTheme = dark ? "dark" : "light";
    document.documentElement.style.colorScheme = dark ? "dark" : "light";
    const themeColor = document.querySelector('meta[name="theme-color"]');
    if (themeColor) themeColor.content = dark ? "#101412" : "#f3f6f4";
    const button = document.getElementById("themeToggle");
    if (button) {
      button.textContent = preference === "system" ? "Theme: System" : preference === "dark" ? "Theme: Dark" : "Theme: Light";
      button.setAttribute("aria-label", "Change colour theme; current setting " + preference);
      button.title = "Switch between system, light and dark themes";
    }
  };
  const mount = () => {
    const actions = document.querySelector(".top-actions");
    if (!actions || document.getElementById("themeToggle")) return;
    const button = document.createElement("button");
    button.type = "button";
    button.id = "themeToggle";
    button.className = "theme-toggle";
    button.addEventListener("click", () => {
      preference = preference === "system" ? "light" : preference === "light" ? "dark" : "system";
      try { localStorage.setItem(KEY, preference); } catch {}
      apply();
    });
    const anchor = actions.querySelector(".environment");
    actions.insertBefore(button, anchor || actions.firstChild);
    apply();
  };
  apply();
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount, { once: true });
  else mount();
  media.addEventListener?.("change", () => { if (preference === "system") apply(); });
})();