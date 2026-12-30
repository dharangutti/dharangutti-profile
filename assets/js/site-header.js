(() => {
  const nav = document.querySelector(".site-nav");
  const shortcuts = nav.querySelector(".site-shortcuts");
  const summary = shortcuts.querySelector("summary");

  // Native details handles pointer, Enter and Space, even without JavaScript.
  document.addEventListener("click", (event) => {
    if (!shortcuts.contains(event.target) || event.target.closest("a")) {
      shortcuts.open = false;
    }
  });
  document.addEventListener("focusin", (event) => {
    if (!shortcuts.contains(event.target)) shortcuts.open = false;
  });
  document.addEventListener("keydown", (event) => {
    if (shortcuts.open && event.key === "Escape") {
      shortcuts.open = false;
      summary.focus();
    }
  });

  function markCurrentLink() {
    const locationPath = location.pathname.replace(/\/index\.html$/, "/");
    const path = locationPath.startsWith("/labs/") ? "/labs/" : locationPath;
    const links = [...nav.querySelectorAll("a")];
    const current = links.find((link) => link.pathname === path && link.hash === location.hash)
      || links.find((link) => link.pathname === path && !link.hash);
    for (const link of links) {
      if (link === current) link.setAttribute("aria-current", link.hash || path !== locationPath ? "location" : "page");
      else link.removeAttribute("aria-current");
    }
  }
  markCurrentLink();
  window.addEventListener("hashchange", markCurrentLink);
})();
