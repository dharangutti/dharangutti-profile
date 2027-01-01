(() => {
  // Leave the original India time in place if local formatting is unavailable.
  if (window.Intl?.DateTimeFormat) {
    const date = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", year: "numeric" });
    const time = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit", timeZoneName: "short" });
    const full = new Intl.DateTimeFormat(undefined, {
      day: "numeric", month: "long", year: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "long",
    });
    for (const stamp of document.querySelectorAll(".thought-time")) {
      const instant = new Date(stamp.dateTime);
      if (Number.isNaN(instant.getTime())) continue;
      stamp.title = stamp.textContent.trim() + " (India)";
      stamp.textContent = date.format(instant) + " · " + time.format(instant);
      stamp.setAttribute("aria-label", full.format(instant));
    }
  }

  const articles = document.querySelectorAll(".timeline article");
  if (!articles.length) return;
  const status = document.querySelector("main [role=status]");
  const filters = document.querySelector(".filters");
  if (filters) {
    const buttons = filters.querySelectorAll("button");
    function selectCategory(category) {
      let count = 0;
      for (const button of buttons) {
        button.setAttribute("aria-pressed", String(button.dataset.filter === category));
      }
      for (const article of articles) {
        article.hidden = category !== "" && article.dataset.category !== category;
        if (!article.hidden) count++;
      }
      status.textContent = count + (count === 1 ? " thought" : " thoughts") + " shown";
    }
    buttons.forEach((button, index) => {
      button.addEventListener("click", () => selectCategory(button.dataset.filter));
      button.addEventListener("keydown", (event) => {
        if (event.altKey || event.ctrlKey || event.metaKey) return;
        const next = { ArrowRight: index + 1, ArrowLeft: index - 1, Home: 0, End: buttons.length - 1 }[event.key];
        if (typeof next !== "number") return;
        event.preventDefault();
        buttons[(next + buttons.length) % buttons.length].focus();
      });
    });
    filters.hidden = false;

    // A shared link should work even if a filter currently hides its target.
    window.addEventListener("hashchange", () => {
      const target = document.getElementById(location.hash.slice(1));
      if (target?.matches(".timeline article[hidden]")) {
        selectCategory("");
        target.scrollIntoView();
      }
    });
  }

  for (const article of articles) {
    const button = article.querySelector(".copy");
    const label = button.querySelector("span");
    const url = article.querySelector(".permalink").href;
    let reset;
    button.hidden = false;
    button.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(url);
        label.textContent = "Copied";
        status.textContent = "Link copied";
        clearTimeout(reset);
        reset = setTimeout(() => {
          label.textContent = "Copy link";
          if (status.textContent === "Link copied") status.textContent = "";
        }, 2000);
      } catch {
        window.prompt("Copy this link", url);
      }
    });
  }
})();
