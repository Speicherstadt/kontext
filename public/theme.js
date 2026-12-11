// Light or dark before the first paint (the choice from Einstellungen → Darstellung, see
// src/components/theme/use-theme.ts).
(() => {
  const storedChoice = () => {
    try {
      return localStorage.getItem("kontext.theme");
    } catch {
      // Speicher kann verweigert sein; dann entscheidet das Gerät.
      return null;
    }
  };
  const choice = storedChoice();
  const dark =
    choice === "dark" || (choice !== "light" && matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.classList.add(dark ? "dark" : "light");
})();
