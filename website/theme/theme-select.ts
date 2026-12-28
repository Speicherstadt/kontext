const KEY = "starlight-theme";

const stored = () => {
  const value = localStorage.getItem(KEY);
  return value === "light" || value === "dark" ? value : "auto";
};

const show = (choice: string) => {
  const system = matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
  document.documentElement.dataset.theme = choice === "auto" ? system : choice;
  for (const value of document.querySelectorAll<HTMLElement>("[data-theme-value]")) {
    value.hidden = value.dataset.themeValue !== choice;
  }
  for (const button of document.querySelectorAll<HTMLElement>("[data-theme-choice]")) {
    button.ariaPressed = String(button.dataset.themeChoice === choice);
  }
};

export const setUpThemeSelect = () => {
  show(stored());
  matchMedia("(prefers-color-scheme: light)").addEventListener("change", () => show(stored()));
  // Eine andere offene Seite hat umgestellt
  addEventListener("storage", ({ key }) => key === KEY && show(stored()));
  for (const button of document.querySelectorAll<HTMLElement>("[data-theme-choice]")) {
    button.addEventListener("click", () => {
      const choice = button.dataset.themeChoice ?? "auto";
      localStorage.setItem(KEY, choice === "auto" ? "" : choice);
      show(choice);
      const menu = button.closest("details");
      menu?.removeAttribute("open");
      menu?.querySelector("summary")?.focus();
    });
  }
};
