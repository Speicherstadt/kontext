/** Zu gehen die Menüs im Kopf auch mit Escape, einem Klick daneben und wenn der Fokus sie verlässt */
export const setUpMenus = () => {
  for (const menu of document.querySelectorAll<HTMLDetailsElement>("details.dt-menu")) {
    const close = () => menu.removeAttribute("open");
    document.addEventListener("click", ({ target }) => {
      if (!(target instanceof Node && menu.contains(target))) close();
    });
    menu.addEventListener("focusout", ({ relatedTarget }) => {
      if (relatedTarget instanceof Node && !menu.contains(relatedTarget)) close();
    });
    menu.addEventListener("keydown", (event) => {
      if (event.key !== "Escape" || !menu.open) return;
      // Am Handy ginge sonst das ganze Seitenmenü zu
      event.preventDefault();
      close();
      menu.querySelector("summary")?.focus();
    });
  }
};
