// File availability is independent of both the record's visibility and its license.
window.ZenodoAccess = (() => {
  "use strict";

  async function request(id) {
    if (!/^\d+$/.test(id)) throw new Error("Invalid Zenodo record ID");
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    try {
      const response = await fetch("https://zenodo.org/api/records/" + id, {
        headers: { Accept: "application/json" },
        signal: controller.signal,
        cache: "no-store",
        credentials: "omit",
      });
      if (!response.ok) {
        const status = response.status;
        throw Object.assign(new Error("HTTP " + status), {
          retry: status === 429 || (status >= 500 && status < 600),
          retryAfter: response.headers.get("Retry-After"),
        });
      }
      const record = await response.json();
      if (record?.id != null && String(record.id) !== id) {
        throw new Error("Zenodo record ID mismatch");
      }
      return record;
    } finally {
      clearTimeout(timer);
    }
  }

  function retryDelay(header) {
    if (!header) return 0;
    if (/^\d+$/.test(header)) return Number(header) * 1000;
    return Math.max(0, Date.parse(header) - Date.now()) || 0;
  }

  const pending = new Map();
  const cooldowns = new Map();

  async function retrieve(id) {
    for (let attempt = 0; ; attempt++) {
      const remaining = (cooldowns.get(id) || 0) - Date.now();
      if (remaining > 0) throw new Error("Zenodo rate limit");
      try {
        return await request(id);
      } catch (error) {
        const transient = error.retry || error.name === "TypeError" || error.name === "AbortError";
        const delay = Math.max(1000 * 2 ** attempt, retryDelay(error.retryAfter));
        if (!transient || attempt >= 2 || delay > 60000) {
          if (error.retryAfter) cooldowns.set(id, Date.now() + retryDelay(error.retryAfter));
          throw error;
        }
        await new Promise((resolve) => setTimeout(resolve, delay));
      }
    }
  }

  function fetchRecord(id) {
    if (!pending.has(id)) {
      pending.set(id, retrieve(id).finally(() => pending.delete(id)));
    }
    return pending.get(id);
  }

  const unknown = { state: "unknown", label: "" };
  const restricted = { state: "restricted", label: " · Restricted PDF" };
  const blocked = (value) => ["restricted", "embargoed", "closed", "private"].includes(value);

  // Support the records API and the nested Invenio JSON representation.
  function resolve(record, id) {
    const access = record?.access;
    const right = record?.metadata?.access_right;
    if (access?.embargo?.active || [access?.record, access?.files, access?.status, right].some(blocked)) {
      return restricted;
    }

    // A public landing page alone says nothing about the files. Reject conflicting flags.
    const flags = [access?.files, access?.status, right].filter((flag) => flag != null);
    if (!flags.length || flags.some((flag) => flag !== "open" && flag !== "public")) return unknown;
    if (record.is_draft || record.is_published === false || record.files?.enabled === false) return unknown;

    const files = Array.isArray(record.files) ? record.files : Object.values(record.files?.entries || {});
    const pdfs = files.filter((file) =>
      typeof file?.key === "string" && /^[^/\\\x00-\x1f]+\.pdf$/i.test(file.key) &&
      (!file.mimetype || file.mimetype === "application/pdf")
    );
    if (pdfs.some((file) => file.access?.hidden || blocked(file.access?.status) || blocked(file.access))) {
      return restricted;
    }
    // Don't guess which file is the paper or follow a URL supplied by the response.
    if (pdfs.length !== 1) return unknown;
    const name = pdfs[0].key;
    const base = "https://zenodo.org/records/" + id;
    const key = encodeURIComponent(name);
    // Zenodo's /files/ route returns an attachment even without a download parameter.
    return {
      state: "open", label: " · Open access", name,
      reader: base + "/preview/" + key + "?include_deleted=0",
      download: base + "/files/" + key + "?download=1",
    };
  }

  // Share the same file decision and retry feedback between the library and homepage.
  // A site-hosted copy is an independent public source, available without JavaScript.
  function availability(source, card, onAccess, onRetry) {
    const pdf = source.querySelector(".paper-download[data-zenodo-download]");
    if (!pdf && !source.hasAttribute("data-zenodo-access")) return null;
    const id = source.querySelector("[data-zenodo-record]")?.dataset.zenodoRecord;
    if (!id) return null;
    const download = card.querySelector(".paper-download");
    if (pdf && !download) return null;
    const local = download?.getAttribute("href");
    const panel = document.createElement("div");
    panel.className = "pdf-status";
    panel.hidden = true;
    const message = document.createElement("span");
    message.setAttribute("role", "status");
    const retry = document.createElement("button");
    retry.type = "button";
    retry.textContent = "Retry Zenodo";
    retry.setAttribute("aria-label", "Retry Zenodo for " + source.querySelector(".paper-title").textContent.trim());
    retry.addEventListener("click", () => {
      if (!retry.hasAttribute("aria-disabled")) onRetry();
    });
    panel.append(message, retry);
    if (source === card) card.querySelector(".paper-actions").after(panel);
    else card.appendChild(panel);

    function setFile(file) {
      if (!pdf) return onAccess(file);
      // Only restore an existing Zenodo URL if the API confirms the same public file.
      if (file.state !== "open") {
        download.href = local;
        return;
      }
      const preferred = pdf.dataset.zenodoDownload;
      const expected = "https://zenodo.org/api/records/" + id + "/files/" +
        encodeURIComponent(file.name) + "/content";
      download.href = preferred && preferred !== expected ? local : preferred || file.download;
    }

    return async function check() {
      const focused = document.activeElement === retry;
      // Keep keyboard focus on the retry button while its request is pending.
      retry.setAttribute("aria-disabled", "true");
      retry.hidden = !focused;
      panel.hidden = !focused;
      panel.classList.remove("warning");
      setFile(unknown);
      const checking = () => {
        message.textContent = "Checking Zenodo availability…";
        panel.hidden = false;
      };
      const timer = setTimeout(checking, 500);
      if (focused) checking();
      let file = unknown;
      try {
        const record = await fetchRecord(id);
        file = resolve(record, id);
        setFile(file);
        return { record, file };
      } finally {
        clearTimeout(timer);
        const failed = file.state === "unknown";
        const moveFocus = !failed && document.activeElement === retry;
        panel.hidden = !failed;
        retry.hidden = !failed;
        panel.classList.toggle("warning", failed && !local);
        message.textContent = failed
          ? local ? "Using the local PDF." : "We couldn’t verify PDF access on Zenodo. Please try again shortly."
          : "";
        retry.removeAttribute("aria-disabled");
        const wait = (cooldowns.get(id) || 0) - Date.now();
        retry.disabled = wait > 0;
        if (wait > 0) setTimeout(() => { retry.disabled = false; }, Math.min(wait, 2147483647));
        if (moveFocus) card.querySelector(".paper-download, .view-record:not([hidden])")?.focus();
      }
    };
  }

  return { fetchRecord, resolve, availability };
})();
