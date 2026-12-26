(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const fmt = (n) => n.toLocaleString("en-US");
  const ratio = (a, b) => (b > 0 ? ((100 * a) / b).toFixed(1) + "%" : "—");
  const entries = [
    ...document.querySelectorAll("#paper-list-zenodo .paper-item"),
  ]
    .map((item) => {
      const stats = item.querySelector("[data-zenodo-record]");
      const title = item.querySelector(".paper-title");
      if (!stats || !title || !/^\d+$/.test(stats.dataset.zenodoRecord))
        return null;
      return {
        id: stats.dataset.zenodoRecord,
        item,
        remoteOnly: item.hasAttribute("data-zenodo-access"),
        title: title.textContent.trim(),
        url: title.href,
        statsElement: stats,
      };
    })
    .filter(Boolean);
  const records = new Map(entries.map((p) => [p.id, p]));
  const day = 86400000;
  const key = (id) => "zenodo:totals:v1:" + id;
  const count = (n) => Number.isSafeInteger(n) && n >= 0;
  const valid = (s) =>
    s &&
    count(s.views) &&
    (s.restricted ? s.downloads === null : count(s.downloads)) &&
    typeof s.concept === "string" &&
    /^\d+$/.test(s.concept);

  function readCache({ id, remoteOnly }) {
    try {
      const s = JSON.parse(localStorage.getItem(key(id)));
      // Cached views are useful offline, but never authorize a file or its downloads.
      if (s && remoteOnly) {
        s.restricted = true;
        s.downloads = null;
      }
      if (
        valid(s) &&
        Number.isSafeInteger(s.time) &&
        s.time > 0 &&
        s.time <= Date.now()
      )
        return s;
    } catch {
      /* Storage may be blocked or contain invalid JSON. */
    }
  }

  function saveStats(paper) {
    try {
      localStorage.setItem(key(paper.id), JSON.stringify(paper.stats));
    } catch {
      // Keep the in-memory result even when writes fail.
    }
  }

  function showAccess(item, file) {
    const open = file.state === "open";
    const restricted = file.state === "restricted";
    item.dataset.zenodoAccess = file.state;
    item.querySelector(".access-label").textContent = file.label;
    if (search.value) filterPapers();
    const actions = item.querySelector(".paper-actions");
    const record = actions.querySelector(".view-record");
    record.hidden = open;
    item.querySelector(".cover").href = open ? file.reader : record.href;
    actions.querySelector(".read")?.remove();
    actions.querySelector(".paper-download")?.remove();
    if (open) {
      const links = $("pdf-actions").content.cloneNode(true);
      const read = links.querySelector(".read");
      const download = links.querySelector(".paper-download");
      const title = item.querySelector(".paper-title").textContent.trim();
      read.setAttribute("aria-label", "Read PDF of " + title + " in a new tab");
      download.setAttribute("aria-label", "Download " + title + " PDF");
      read.href = file.reader;
      download.href = file.download;
      download.download = file.name;
      record.before(read);
      actions.querySelector(".toggle-abstract").after(download);
    }
    const notice = item.querySelector(".access-notice");
    notice.hidden = open;
    notice.querySelector("span").textContent = restricted
      ? "The complete research paper is available through Zenodo under restricted access. Interested researchers and organisations may "
      : "For help accessing the paper, ";
    notice.querySelector("a").textContent = restricted ? "request access from the author" : "contact the author";

    const schema = document.querySelector('script[type="application/ld+json"]');
    const graph = JSON.parse(schema.textContent);
    const article = graph["@graph"].find((a) => a.sameAs === record.href);
    if (article) {
      if (file.state === "unknown") delete article.isAccessibleForFree;
      else article.isAccessibleForFree = open;
      schema.textContent = JSON.stringify(graph);
    }
  }

  async function retrieve(paper) {
    const { id, remoteOnly } = paper;
    const json = paper.check ? await paper.check() : await ZenodoAccess.fetchRecord(id);

    // Access is independent of the availability of engagement statistics.
    const stats = json?.stats?.all_versions ?? json?.stats;
    // Totals span every file, including restricted files that have no link on the page.
    const state = ZenodoAccess.resolve(json, id).state;
    const restricted = remoteOnly ? state !== "open" : state === "restricted";
    const result = {
      views: stats?.views,
      restricted,
      downloads: restricted ? null : stats?.downloads,
      concept: String(json?.conceptrecid ?? json?.parent?.id ?? id),
      time: Date.now(),
    };
    if (!valid(result)) {
      // A new restriction still applies when Zenodo omits the counters.
      if (restricted && paper.stats && !paper.stats.restricted) {
        paper.stats = { ...paper.stats, restricted: true, downloads: null };
        saveStats(paper);
      }
      throw new Error("Invalid Zenodo statistics");
    }
    return result;
  }

  function makeBar(value, max, type) {
    const line = document.createElement("div");
    line.className = "ra-bar-line";
    const track = document.createElement("div");
    track.className = "ra-bar-track";
    const bar = document.createElement("div");
    bar.className = "ra-bar " + type;
    bar.style.width = (max ? (100 * value) / max : 0) + "%";
    const label = document.createElement("span");
    label.className = "ra-bar-value";
    label.textContent = fmt(value);
    bar.appendChild(label);
    track.appendChild(bar);
    line.appendChild(track);
    return line;
  }
  function render(loading) {
    const groups = new Map();
    const sources = new Set();
    let available = 0;
    for (const p of records.values()) {
      if (!p.stats) continue;
      available++;
      const s = p.stats;
      const source = p.live
        ? "Live"
        : Date.now() - s.time >= day
          ? "Stale"
          : "Cached";
      const previous = groups.get(s.concept);
      if (
        !previous ||
        previous.time < s.time ||
        (previous.time === s.time && p.live)
      ) {
        groups.set(s.concept, { ...p, ...s, source });
      }
      // A cumulative download count cannot separate open and restricted versions.
      if (s.restricted || previous?.restricted) {
        const group = groups.get(s.concept);
        group.restricted = true;
        group.downloads = null;
      }
    }
    for (const entry of entries) {
      const p = records.get(entry.id);
      const s = p.stats && groups.get(p.stats.concept);
      const message = s
        ? "Zenodo: " +
          fmt(s.views) +
          " views · " +
          (s.restricted ? "" : fmt(s.downloads) + " downloads · ") +
          s.source
        : loading && !p.error
          ? "Loading Zenodo statistics…"
          : "Zenodo statistics unavailable";
      entry.statsElement.textContent = message;
      entry.statsElement.hidden = !s;
    }
    const data = [...groups.values()];
    const missing = records.size - available;
    const complete = data.length && !missing;
    const failed = [...records.values()].filter((p) => p.error).length;
    const status = [];
    if (loading) status.push("Updating…");
    if (data.length) {
      for (const s of data) sources.add(s.source);
      if (missing)
        status.push(
          "Partial coverage (" + available + "/" + records.size + " records).",
        );
      status.push([...sources].join(" / ") + ".");
      const latest = Math.max(...data.map((s) => s.time));
      status.push(
        "Last successful retrieval: " + new Date(latest).toLocaleString() + ".",
      );
    } else if (!loading) status.push("Zenodo statistics are temporarily unavailable. Please try again later.");
    if (failed && data.length)
      status.push(
        "Could not update " +
          failed +
          " of " +
          records.size +
          " records. Try again later.",
      );
    $("ra-updated").textContent = status.join(" ");
    $("ra-updated").closest(".ra-footer").classList.toggle("warning", !loading && failed > 0);
    // Keep the archive usable during an outage without drawing empty charts.
    document.querySelector(".ra-chart-section").hidden = !data.length;
    $("table-title").hidden = !data.length;
    document.querySelector(".ra-table-wrap").hidden = !data.length;
    document.querySelector(".ra-summary").hidden = !complete;
    const views = data.reduce((n, p) => n + p.views, 0);
    const open = data.filter((p) => !p.restricted);
    const openViews = open.reduce((n, p) => n + p.views, 0);
    const downloads = open.reduce((n, p) => n + p.downloads, 0);
    $("ra-papers").textContent = fmt(records.size);
    $("ra-views").textContent = complete ? fmt(views) : "—";
    $("ra-downloads").textContent = complete ? fmt(downloads) : "—";
    $("ra-ratio").textContent = complete ? ratio(downloads, openViews) : "—";
    const chart = $("ra-chart"),
      tbody = $("ra-table-body");
    chart.replaceChildren();
    tbody.replaceChildren();
    const sorted = [...data].sort(
      (a, b) => b.views - a.views || b.downloads - a.downloads,
    );
    const max = Math.max(1, ...sorted.flatMap((p) => [p.views, p.downloads ?? 0]));
    for (const p of sorted) {
      const item = document.createElement("div");
      item.className = "ra-chart-item";
      const link = document.createElement("a");
      link.className = "ra-chart-label";
      link.href = p.url;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.textContent = p.title;
      const bars = document.createElement("div");
      bars.className = "ra-bars";
      bars.appendChild(makeBar(p.views, max, "views"));
      if (!p.restricted) bars.appendChild(makeBar(p.downloads, max, "downloads"));
      item.append(link, bars);
      chart.appendChild(item);
      const row = document.createElement("tr"),
        cell = document.createElement("td");
      const tableLink = link.cloneNode(true);
      cell.appendChild(tableLink);
      row.appendChild(cell);
      const unavailable = p.remoteOnly && p.item.dataset.zenodoAccess !== "restricted"
        ? "—" : "Restricted";
      for (const value of [
        fmt(p.views),
        p.restricted ? unavailable : fmt(p.downloads),
        p.restricted ? "—" : ratio(p.downloads, p.views),
      ]) {
        const td = document.createElement("td");
        td.textContent = value;
        row.appendChild(td);
      }
      tbody.appendChild(row);
    }
    if (!data.length) {
      chart.textContent = loading
        ? "Loading statistics…"
        : "Statistics unavailable";
      const cell = tbody.insertRow().insertCell();
      cell.colSpan = 4;
      cell.textContent = chart.textContent;
    }
  }

  const button = $("ra-refresh");
  for (const p of records.values()) {
    p.check = ZenodoAccess.availability(p.item, p.item,
      (file) => showAccess(p.item, file), () => refreshPaper(p));
  }

  async function refreshPaper(p) {
    if (p.busy) return;
    p.busy = true;
    p.error = false;
    p.live = false;
    if (p.remoteOnly) p.stats = readCache(p);
    try {
      p.stats = await retrieve(p);
      p.live = true;
      saveStats(p);
    } catch {
      p.error = true;
    } finally {
      p.busy = false;
      render(button.disabled);
    }
  }

  async function load(force) {
    if (button.disabled) return;
    button.disabled = true;
    button.textContent = "Loading…";
    try {
      const queue = [];
      for (const p of records.values()) {
        if (p.busy) continue;
        if (!force) p.stats = readCache(p);
        p.live = false;
        p.error = false;
        if (p.check || force || !p.stats || Date.now() - p.stats.time >= day)
          queue.push(p);
      }
      if (!queue.length) return;
      // Check PDF sources before records used only for analytics.
      queue.sort((a, b) => Number(Boolean(b.check)) - Number(Boolean(a.check)));
      render(true);
      async function worker() {
        while (queue.length) await refreshPaper(queue.shift());
      }
      await Promise.allSettled([worker(), worker()]);
    } finally {
      button.disabled = false;
      button.textContent = "Refresh";
      render(false);
    }
  }
  button.addEventListener("click", () => load(true));

  // Keep the two static lists intact in the HTML read by the homepage.
  // On this page, use one chronological list so reading and tab order agree.
  const items = document.querySelectorAll(".library .paper-item");
  const papers = Array.from(items, (item) => {
    const title = item.querySelector(".paper-title").textContent.trim();
    const topic = item.querySelector(".topic").textContent;
    const date = item.querySelector("time").dateTime;
    const details = item.querySelectorAll(
      ".question, .document-title, .paper-description, .paper-meta, .doi-badge, .version-note a, .version-history li",
    );
    const doi = item.querySelector(".doi-badge")?.href || "";
    const text = [title, topic, doi, ...Array.from(details, (el) => el.textContent)]
      .join(" ")
      .toLowerCase();
    return { item, title, topic, date, text };
  });
  const results = document.createElement("ul");
  results.id = "paper-list";
  document.querySelector(".library").replaceChildren(results);
  const search = $("search");
  const topic = $("topic");
  const sort = $("sort");
  const filters = document.querySelector(".results-info");
  $("count").textContent = fmt(papers.length);
  // The topic breakdown and filter come from the same collection, even offline.
  const topics = new Map();
  for (const { topic: name } of papers) {
    topics.set(name, (topics.get(name) || 0) + 1);
  }
  $("collection-size").textContent =
    `${papers.length} papers across ${topics.size} topics, including ${records.size} archived on Zenodo.`;
  for (const name of [...topics.keys()].sort()) {
    topic.add(new Option(name, name));
    const row = document.createElement("li");
    const link = document.createElement("a");
    link.href = "#publications";
    link.textContent = name;
    const count = topics.get(name);
    const number = document.createElement("strong");
    number.textContent = fmt(count);
    link.appendChild(number);
    link.style.setProperty("--share", 100 * count / papers.length + "%");
    link.addEventListener("click", () => {
      search.value = "";
      topic.value = name;
      filterPapers();
    });
    row.appendChild(link);
    $("topic-counts").appendChild(row);
  }
  function filterPapers() {
    const words = search.value.trim().toLowerCase().split(/\s+/);
    let matches = 0;
    for (const paper of papers) {
      const access = paper.item.querySelector(".access-label")?.textContent.toLowerCase() || "";
      paper.item.hidden = Boolean(topic.value && topic.value !== paper.topic) ||
        !words.every((word) => (paper.text + access).includes(word));
      if (!paper.item.hidden) matches++;
    }
    filters.hidden = !(topic.value || search.value.trim());
    $("matches").textContent = matches
      ? matches + " of " + papers.length + " papers"
      : "No papers found. Try another topic or keyword.";
  }
  function sortPapers() {
    papers.sort((a, b) => {
      if (sort.value === "title") return a.title.localeCompare(b.title, "en");
      return sort.value === "old" ? a.date.localeCompare(b.date) : b.date.localeCompare(a.date);
    });
    results.replaceChildren(...papers.map((p) => p.item));
  }
  function clearFilters() {
    search.value = "";
    topic.value = "";
    filterPapers();
  }
  sort.addEventListener("change", sortPapers);
  search.addEventListener("input", filterPapers);
  topic.addEventListener("change", filterPapers);
  $("clear").addEventListener("click", () => {
    clearFilters();
    search.focus();
  });
  sortPapers();
  filterPapers();
  load(false);
  document.querySelector(".tools").hidden = false;

  let feedbackTimer;
  async function copy(text, message) {
    try {
      await navigator.clipboard.writeText(text);
      clearTimeout(feedbackTimer);
      $("toast").textContent = message;
      feedbackTimer = setTimeout(() => { $("toast").textContent = ""; }, 2000);
    } catch {
      const dialog = $("manual-copy");
      const field = dialog.querySelector("textarea");
      field.value = text;
      dialog.showModal();
      field.select();
    }
  }

  for (const { item } of papers) {
    for (const button of item.querySelectorAll(".toggle-abstract, .toggle-versions")) {
      const panel = $(button.getAttribute("aria-controls"));
      panel.hidden = true;
      button.hidden = false;
      button.setAttribute("aria-expanded", "false");
      button.addEventListener("click", () => {
        panel.hidden = !panel.hidden;
        button.setAttribute("aria-expanded", String(!panel.hidden));
      });
    }
    const latest = item.querySelector(".paper-actions .copy-bibtex")?.dataset.bibtex;
    for (const bib of item.querySelectorAll(".copy-bibtex")) {
      const citation = bib.dataset.bibtex || latest;
      if (!citation) continue;
      bib.hidden = false;
      bib.addEventListener("click", () => copy(citation, "BibTeX copied"));
    }
    const share = item.querySelector(".share");
    if (share) {
      share.hidden = false;
      share.addEventListener("click", () => {
        const url = new URL(document.querySelector('link[rel="canonical"]').href);
        url.hash = item.id;
        copy(url.href, "Paper link copied");
      });
    }
  }

  const publications = $("publications");
  const analytics = $("research-analytics");
  $("analytics-help").hidden = true;
  $("analytics-data").hidden = false;
  const sectionLinks = document.querySelectorAll(".library-nav a[href^='#']");
  function showSection() {
    const id = location.hash.slice(1);
    const paper = $(id);
    const showAnalytics = id === analytics.id || (id === "top" && publications.hidden);
    publications.hidden = showAnalytics;
    analytics.hidden = !showAnalytics;
    const active = showAnalytics ? analytics : publications;
    for (const link of sectionLinks) {
      link.hidden = false;
      if (link.hash === "#" + active.id) link.setAttribute("aria-current", "location");
      else link.removeAttribute("aria-current");
    }
    if (paper?.classList.contains("paper-item")) {
      if (paper.hidden) clearFilters();
      paper.scrollIntoView?.({ block: "start" });
    } else if (id === active.id) {
      active.scrollIntoView?.({ block: "start" });
    }
  }
  window.addEventListener("hashchange", showSection);
  showSection();
})();
