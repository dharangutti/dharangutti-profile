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
    count(s.downloads) &&
    typeof s.concept === "string" &&
    /^\d+$/.test(s.concept);

  function readCache(id) {
    try {
      const s = JSON.parse(localStorage.getItem(key(id)));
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

  function retryDelay(header) {
    if (!header) return 0;
    if (/^\d+$/.test(header)) return Number(header) * 1000;
    return Math.max(0, Date.parse(header) - Date.now()) || 0;
  }

  async function request(id) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    try {
      const response = await fetch("https://zenodo.org/api/records/" + id, {
        headers: { Accept: "application/json" },
        signal: controller.signal,
        cache: "no-store",
      });
      if (!response.ok) {
        const status = response.status;
        throw Object.assign(new Error("HTTP " + status), {
          retry: status === 429 || (status >= 500 && status < 600),
          delay: retryDelay(response.headers.get("Retry-After")),
        });
      }
      const json = await response.json();
      // Zenodo's flat stats are cumulative. version_* and unique_* measure different things.
      const stats = json?.stats;
      const result = {
        views: stats?.views,
        downloads: stats?.downloads,
        concept: String(json?.conceptrecid ?? id),
        time: Date.now(),
      };
      if (!valid(result)) throw new Error("Invalid Zenodo statistics");
      return result;
    } finally {
      clearTimeout(timer);
    }
  }

  async function retrieve(id) {
    for (let attempt = 0; ; attempt++) {
      try {
        return await request(id);
      } catch (error) {
        const transient =
          error.retry ||
          error.name === "TypeError" ||
          error.name === "AbortError";
        const delay = Math.max(1000 * 2 ** attempt, error.delay || 0);
        // Defer long server cooldowns to a later visit instead of blocking the queue.
        if (!transient || attempt >= 2 || delay > 60000) throw error;
        await new Promise((resolve) => setTimeout(resolve, delay));
      }
    }
  }
  function makeBar(value, max, type) {
    const line = document.createElement("div");
    line.className = "ra-bar-line";
    const track = document.createElement("div");
    track.className = "ra-bar-track";
    const bar = document.createElement("div");
    bar.className = "ra-bar " + type;
    bar.style.width = (max ? (100 * value) / max : 0) + "%";
    if (max && value / max >= 0.2) {
      const label = document.createElement("span");
      label.className = "ra-bar-value";
      label.textContent = fmt(value);
      bar.appendChild(label);
    }
    track.appendChild(bar);
    line.appendChild(track);
    if (!max || value / max < 0.2) {
      const label = document.createElement("span");
      label.className = "ra-bar-outside";
      label.textContent = fmt(value);
      line.appendChild(label);
    }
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
    }
    for (const entry of entries) {
      const p = records.get(entry.id);
      const s = p.stats && groups.get(p.stats.concept);
      const message = s
        ? "Zenodo: " +
          fmt(s.views) +
          " views · " +
          fmt(s.downloads) +
          " downloads · " +
          s.source
        : loading && !p.error
          ? "Loading Zenodo statistics…"
          : "Zenodo statistics unavailable";
      entry.statsElement.textContent =
        message + (p.error ? " (" + p.error + ")" : "");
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
    } else if (!loading) status.push("Zenodo statistics unavailable.");
    if (failed)
      status.push(
        "Could not update " +
          failed +
          " of " +
          records.size +
          " records. Try again later.",
      );
    $("ra-updated").textContent = status.join(" ");
    const views = data.reduce((n, p) => n + p.views, 0);
    const downloads = data.reduce((n, p) => n + p.downloads, 0);
    $("ra-papers").textContent = fmt(records.size);
    $("ra-views").textContent = complete ? fmt(views) : "—";
    $("ra-downloads").textContent = complete ? fmt(downloads) : "—";
    $("ra-ratio").textContent = complete ? ratio(downloads, views) : "—";
    const chart = $("ra-chart"),
      tbody = $("ra-table-body");
    chart.replaceChildren();
    tbody.replaceChildren();
    const sorted = [...data].sort(
      (a, b) => b.views - a.views || b.downloads - a.downloads,
    );
    const max = Math.max(1, ...sorted.flatMap((p) => [p.views, p.downloads]));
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
      bars.append(
        makeBar(p.views, max, "views"),
        makeBar(p.downloads, max, "downloads"),
      );
      item.append(link, bars);
      chart.appendChild(item);
      const row = document.createElement("tr"),
        cell = document.createElement("td");
      const tableLink = link.cloneNode(true);
      cell.appendChild(tableLink);
      row.appendChild(cell);
      for (const value of [
        fmt(p.views),
        fmt(p.downloads),
        ratio(p.downloads, p.views),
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
  async function load(force) {
    if (button.disabled) return;
    button.disabled = true;
    button.textContent = "Loading…";
    try {
      const queue = [];
      for (const p of records.values()) {
        if (!force) p.stats = readCache(p.id);
        p.live = false;
        p.error = "";
        if (force || !p.stats || Date.now() - p.stats.time >= day)
          queue.push(p);
      }
      if (!queue.length) return;
      render(true);
      async function worker() {
        while (queue.length) {
          const p = queue.shift();
          try {
            p.stats = await retrieve(p.id);
            p.live = true;
            try {
              localStorage.setItem(key(p.id), JSON.stringify(p.stats));
            } catch {
              /* Keep the in-memory result even when writes fail. */
            }
          } catch (error) {
            p.error =
              error.name === "AbortError"
                ? "Request timed out"
                : error.name === "SyntaxError"
                  ? "Invalid response"
                  : error.name === "TypeError"
                    ? "Network error"
                    : error.message;
          }
          render(true);
        }
      }
      await Promise.allSettled([worker(), worker()]);
    } finally {
      button.disabled = false;
      button.textContent = "Refresh";
      render(false);
    }
  }
  button.addEventListener("click", () => load(true));
  load(false);

  document.querySelectorAll(".copy-bibtex").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const bib = btn.getAttribute("data-bibtex");
      try {
        await navigator.clipboard.writeText(bib);
        const original = btn.textContent;
        btn.textContent = "Copied";
        setTimeout(() => {
          btn.textContent = original;
        }, 1500);
      } catch (err) {
        window.prompt("Copy the BibTeX below:", bib);
      }
    });
  });
})();
