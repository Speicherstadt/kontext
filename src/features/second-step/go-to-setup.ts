import { opensApp } from "@/shell/start-screen";

/** Verlässt die App zur Einrichtung der zweiten Stufe; danach geht es an derselben Stelle weiter. */
export const goToSetup = () => {
  const { pathname, search } = window.location;
  const redirect = opensApp(pathname) ? pathname + search : "/";
  window.location.assign(`/second-step?${new URLSearchParams({ redirect })}`);
};
