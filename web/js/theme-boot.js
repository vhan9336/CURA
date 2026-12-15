(() => {
  const root = document.documentElement;
  let saved = null;
  try {
    saved = localStorage.getItem("cura.theme");
  } catch (error) {
    saved = null;
  }
  const systemDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
  const theme = saved === "dark" || saved === "light" ? saved : systemDark ? "dark" : "light";
  root.classList.toggle("dark", theme === "dark");
  root.classList.add("js");
  try {
    if (localStorage.getItem("cura.signedIn") === "1") {
      root.classList.add("app-hint");
    }
  } catch (error) {
    // Storage is optional.
  }
})();
