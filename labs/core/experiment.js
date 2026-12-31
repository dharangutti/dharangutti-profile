import { calculate, defaults, verify } from "./engine.js";
import { configuration, csv, parseConfig, report } from "./files.js";
import { buildPackage } from "./package.js";
import { conclusion } from "./conclusions.js";
import { element, format, plot, table } from "./presentation.js";

const get = (id) => document.getElementById(id);
const form = get("parameters");
const study = JSON.parse(get("study").textContent);
if (study.labId) Object.assign(study, JSON.parse(get("paper-identity").textContent));
const runs = [];
let current;
let worker;
let model;

function compute(inputs) {
  if (!worker) return calculate(study, model, inputs);
  return new Promise((resolve, reject) => {
    worker.onmessage = ({ data }) =>
      data.error ? reject(new Error(data.error)) : resolve(data.result);
    worker.onerror = () => reject(new Error("Worker unavailable."));
    worker.postMessage(runs.length ? { inputs } : { study, inputs });
  });
}

function display(run) {
  current = run;
  get("package-status").textContent = "";
  get("switcher").hidden = runs.length === 1;
  get("select-run").replaceChildren(...runs.map((r) => element("option", r.name)));
  get("select-run").selectedIndex = runs.indexOf(run);
  const { result } = run;
  get("result-type").textContent =
    study.modelType + (study.labId ? " · empirical comparison" : " · scenario results");
  get("run-title").textContent = run.name;
  get("interpretation").textContent = result.interpretation;
  get("conclusion-run").textContent = run.name;
  get("run-conclusion").textContent = conclusion(study, run);
  const summary = element("dl");
  summary.className = "metrics";
  for (const { key, label, unit } of study.outputs.slice(0, 3)) {
    const metric = element("div");
    const value = element("dd", format(result.metrics[key]));
    value.append(element("small", " " + unit));
    metric.append(element("dt", label), value);
    summary.append(metric);
  }
  get("plot").replaceChildren(summary, plot(result.chart));
  if (result.residuals) get("residuals").replaceChildren(plot(result.residuals));
  get("tables").replaceChildren(
    ...result.tables.map((data) => {
      if (data.rows.length <= 10) return table(data);
      const details = element("details");
      details.append(
        element("summary", data.title + " · " + data.rows.length + " runs"),
        table(data),
      );
      return details;
    }),
  );
  const inputs = study.inputs.map((f) => [
    f.label + (f.unit ? " (" + f.unit + ")" : ""),
    ...runs.map((r) => f.options?.[r.inputs[f.key]] ?? r.inputs[f.key]),
  ]);
  const outputs = study.outputs.map((o) => [
    o.label + " (" + o.unit + ")",
    ...runs.map((r) => r.result.metrics[o.key]),
  ]);
  get("comparison").replaceChildren(
    table({
      title: "Outputs followed by input settings",
      columns: ["Quantity", ...runs.map((r) => r.name)],
      rows: [...outputs, ...inputs],
    }),
  );
  get("history").hidden = false;
}

async function execute(values, reset = false) {
  if (form.inert) return;
  form.inert = true;
  get("feedback").textContent = "Calculating…";
  try {
    const result = reset ? runs[0].result : await compute(values);
    const run = reset
      ? runs[0]
      : {
          name: runs.length ? "Run " + runs.length : "Baseline",
          inputs: values,
          result,
          timestamp: new Date().toISOString(),
        };
    if (!reset) runs.push(run);
    document.querySelector(".workbench").hidden = false;
    get("startup").hidden = true;
    display(run);
    get("feedback").textContent = run.name + " displayed.";
    if (runs.length > 1 && matchMedia("(max-width: 48rem)").matches) get("run-title").focus();
  } finally {
    form.inert = false;
  }
}

function errorMessage(error) {
  get("feedback").textContent = error.message + " Previous results retained.";
}

get("select-run").onchange = (event) => {
  const run = runs[event.target.selectedIndex];
  for (const [key, value] of Object.entries(run.inputs)) form.elements.namedItem(key).value = value;
  display(run);
  get("feedback").textContent = run.name + " displayed.";
};

form.addEventListener("submit", (event) => {
  event.preventDefault();
  const values = Object.fromEntries(
    study.inputs.map((f) => {
      const control = form.elements.namedItem(f.key);
      return [f.key, f.options ? control.value : control.valueAsNumber];
    }),
  );
  execute(values).catch(errorMessage);
});
form.addEventListener("input", () => {
  get("feedback").textContent = "Inputs changed. Run to update the displayed results.";
});
form.addEventListener(
  "invalid",
  () => {
    get("feedback").textContent =
      "Invalid input. Results and conclusion still refer to " + current.name + ".";
  },
  true,
);
form.addEventListener("reset", () => execute(defaults(study), true).catch(errorMessage));
get("clear").onclick = () => {
  runs.splice(1);
  form.reset();
};
get("import").onclick = () => get("file").click();
get("file").onchange = async (event) => {
  const file = event.target.files[0];
  if (!file) return;
  try {
    if (file.size > 2_000_000) throw new Error("Choose a configuration below 2 MB.");
    const inputs = parseConfig(study, await file.text());
    await execute(inputs);
    for (const [key, value] of Object.entries(inputs)) form.elements.namedItem(key).value = value;
  } catch (err) {
    errorMessage(err);
  } finally {
    event.target.value = "";
  }
};

function save(blob, run, kind, extension) {
  const link = element("a");
  link.href = URL.createObjectURL(blob);
  link.download =
    [study.id, study.modelVersion, run.name.replace(" ", "-"), kind].join("-") + extension;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10000);
}

function download(kind) {
  const isCSV = kind === "csv";
  const data = isCSV
    ? csv(study, current)
    : JSON.stringify(
        kind === "config" ? configuration(study, current.inputs) : report(study, current),
        null,
        2,
      );
  const type = isCSV ? "text/csv;charset=utf-8" : "application/json";
  save(new Blob([data], { type }), current, kind, isCSV ? ".csv" : ".json");
}
for (const kind of ["config", "csv", "json"]) get(kind).onclick = () => download(kind);

get("package").onclick = async () => {
  const run = current;
  const status = get("package-status");
  get("package").disabled = true;
  status.textContent = "Checking source files…";
  try {
    const blob = await buildPackage(study, run);
    save(blob, run, "reproduce", ".tar");
    status.textContent = "Package prepared for " + run.name + ".";
  } catch (error) {
    status.textContent = "Package unavailable. " + error.message;
  } finally {
    get("package").disabled = false;
  }
};

try {
  // Offload the repeated subset searches. The other models use small, bounded sweeps.
  if (study.worker && window.Worker) {
    try {
      worker = new Worker(new URL("./worker.js", import.meta.url), { type: "module" });
      await execute(defaults(study));
    } catch {
      worker?.terminate();
      worker = null;
    }
  }
  if (!worker) {
    model = await import(`../models/${study.id}.js`);
    verify(study, model);
    await execute(defaults(study));
  }
  let width = get("plot").clientWidth;
  // A resize can also change chart height. Defer writes until the next frame
  // and preserve focus and scroll position in the sweep table.
  let frame;
  new ResizeObserver(() => {
    if (width === get("plot").clientWidth) return;
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      width = get("plot").clientWidth;
      for (const [id, chart] of [
        ["plot", current.result.chart],
        ["residuals", current.result.residuals],
      ]) {
        if (chart) get(id).querySelector("svg").replaceWith(plot(chart).querySelector("svg"));
      }
    });
  }).observe(get("plot"));
} catch (error) {
  get("startup").hidden = false;
  get("startup").textContent = "Computation unavailable. " + error.message;
}
