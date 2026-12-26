// File availability is independent of both the record's visibility and its license.
window.ZenodoAccess = (() => {
  "use strict";

  async function fetchRecord(id) {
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
      !file.access?.hidden && !blocked(file.access?.status) && !blocked(file.access) &&
      (!file.mimetype || file.mimetype === "application/pdf")
    );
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

  return { fetchRecord, resolve, unknown };
})();
