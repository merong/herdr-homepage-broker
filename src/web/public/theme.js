// The landing has a fixed daylight palette. The workspace opens in light
// mode too, with a separate, remembered choice for long dashboard sessions.
(() => {
  const page = document.documentElement;
  if (page.dataset.theme) return;
  const key = "homepage-dashboard-theme";
  page.dataset.theme = "light";
  try {
    if (localStorage.getItem(key) === "dark") page.dataset.theme = "dark";
  } catch {
    // Private windows can still switch for this page.
  }
  document.addEventListener("DOMContentLoaded", () => {
    const button = document.getElementById("theme-toggle");
    if (!button) return;
    const paint = () => {
      const dark = page.dataset.theme === "dark";
      button.setAttribute("aria-pressed", String(dark));
      button.title = dark ? "라이트 모드로 전환" : "다크 모드로 전환";
    };
    paint();
    button.addEventListener("click", () => {
      page.dataset.theme = page.dataset.theme === "dark" ? "light" : "dark";
      paint();
      try {
        localStorage.setItem(key, page.dataset.theme);
      } catch {
        // Keeping the selection for this document is sufficient.
      }
    });
  });
})();
