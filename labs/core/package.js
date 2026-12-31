import { configuration, report } from "./files.js";

const utf8 = new TextEncoder();

// Fixed relative paths from the site, never from imported configurations.
export function sourcePaths(study) {
  return [
    "core/engine.js",
    "core/conclusions.js",
    "core/files.js",
    "core/numeric.js",
    "core/replay.mjs",
    "models/" + study.id + ".js",
    ...(study.modules ?? []),
    ...(study.id === "ocean-energy" ? ["data/unh-rvat.js"] : []),
  ];
}

// The registry pins the complete source set, including any data module.
// A stale tab must not silently combine an old run and newly deployed files.
export async function sourceDigest(sources) {
  const bytes = utf8.encode(JSON.stringify(sources));
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, "0")).join("");
}

async function readSource(path) {
  const response = await fetch(new URL("../" + path, import.meta.url));
  if (!response.ok) throw new Error("Cannot retrieve " + path);
  return response.text();
}

// POSIX ustar, regular text files only. Zero mtime makes identical runs portable.
function archive(files) {
  const blocks = [];
  for (const [name, text] of Object.entries(files)) {
    if (!/^[a-zA-Z0-9./-]{1,99}$/.test(name) || name.startsWith("/") || name.includes(".."))
      throw new Error("Invalid package path.");
    const body = utf8.encode(text);
    const header = new Uint8Array(512);
    const write = (offset, value) => header.set(utf8.encode(value), offset);
    const octal = (n, width) => n.toString(8).padStart(width, "0");
    write(0, name);
    write(100, "0000644\0" + "0000000\0" + "0000000\0");
    write(124, octal(body.length, 11));
    write(136, octal(0, 11));
    header.fill(32, 148, 156); // Checksum field counts as spaces.
    write(156, "0");
    write(257, "ustar");
    write(263, "00");
    const sum = header.reduce((a, b) => a + b);
    write(148, octal(sum, 6) + "\0 ");
    blocks.push(header, body, new Uint8Array((512 - (body.length % 512)) % 512));
  }
  return new Blob([...blocks, new Uint8Array(1024)], { type: "application/x-tar" });
}

export async function buildPackage(study, run, read = readSource) {
  const sources = Object.fromEntries(
    await Promise.all(sourcePaths(study).map(async (path) => [path, await read(path)])),
  );
  if ((await sourceDigest(sources)) !== study.sourceSha256)
    throw new Error("Source revision mismatch. Refresh the Lab before exporting.");
  const json = (value) => JSON.stringify(value, null, 2) + "\n";
  const data = study.dataset;
  return archive({
    ...sources,
    "package.json": json({ private: true, type: "module" }),
    "study.json": json(study),
    "config.json": json(configuration(study, run.inputs)),
    "record.json": json(report(study, run)),
    "expected.json": json(run.result),
    "README.txt":
      [
        "Dharangutti Labs · " + study.name + " · model " + study.modelVersion,
        "Paper DOI " + study.doi + " · version " + study.paperVersion,
        "Extract into an empty directory. Review the code before running it.",
        "From that directory use Node.js 24, with no network or packages required.",
        "node core/replay.mjs",
        "This checks the benchmarks, replays config.json and compares all outputs with expected.json.",
        "record.json includes the experimental protocol and dated conclusion. Time is metadata only.",
        "See study.json for assumptions, sources, units, numerical tolerances and evidence limits.",
        "Replay checks numerical reproducibility only. No independent or physical validation is implied.",
        "Site source © Anup Dharangutti. All rights reserved. Paper licenses are unchanged.",
        data.use + " · " + data.title,
        data.url,
        data.license,
        data.licenseUrl ?? "",
      ].join("\n") + "\n",
  });
}
