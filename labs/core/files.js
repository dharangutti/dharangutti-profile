import { validate } from "./engine.js";
import { conclusion } from "./conclusions.js";

export function configuration(study, inputs) {
  return {
    format: "dharangutti-labs/1",
    experimentId: study.id,
    modelVersion: study.modelVersion,
    paperVersion: study.paperVersion,
    manuscriptVersion: study.manuscriptVersion ?? null,
    doi: study.doi,
    inputs: { ...inputs },
    units: Object.fromEntries(study.inputs.map((f) => [f.key, f.unit ?? "category"])),
  };
}

export function parseConfig(study, text) {
  const file = JSON.parse(text);
  const expected = configuration(study, {});
  for (const key of [
    "format",
    "experimentId",
    "modelVersion",
    "paperVersion",
    "manuscriptVersion",
    "doi",
  ]) {
    if (file?.[key] !== expected[key])
      throw new Error("Incompatible " + key + ". Use a matching configuration.");
  }
  if (
    !file.units ||
    typeof file.units !== "object" ||
    Array.isArray(file.units) ||
    Object.keys(file.units).length !== study.inputs.length
  )
    throw new Error("Incompatible units. Supply exactly one unit per parameter.");
  for (const [key, unit] of Object.entries(expected.units)) {
    if (file.units?.[key] !== unit) throw new Error("Incompatible unit for " + key);
  }
  validate(study, file.inputs);
  return file.inputs; // Never trust a result or module path from an imported file.
}

export function report(study, run) {
  const p = study.protocol;
  return {
    ...configuration(study, run.inputs),
    labId: study.labId ?? study.id,
    ...(study.labId ? { sources: study.sources, trace: study.trace } : {}),
    laboratory: study.name,
    experiment: study.title,
    experimentVersion: p.experimentVersion,
    protocol: p.standard + " v" + p.version,
    timestamp: run.timestamp ?? null,
    objective: p.aim,
    apparatus: p.apparatus,
    controlledConditions: p.control,
    independentVariables: p.vary,
    dependentVariables: p.observe,
    procedure: p.steps,
    analysis: p.analysis,
    equations: study.equations,
    referenceConclusion: p.reference,
    conclusionRule: p.rule,
    runConclusion: conclusion(study, run),
    maturityEvidence: p.basis,
    publication: study.publication,
    hypothesis: study.hypothesis,
    maturity: study.maturity,
    evidence: study.modelType,
    dataset: study.dataset,
    sourceSha256: study.sourceSha256,
    validation: study.validation,
    physicalValidation: false,
    assumptions: study.assumptions,
    references: study.references,
    limitations: study.limitations,
    uncertainty: study.uncertainty,
    outputs: study.outputs,
    results: run.result,
  };
}

export function csv(study, run) {
  const { result, inputs } = run;
  const rows = [
    [
      "Experiment",
      "Model version",
      "Paper version",
      "DOI",
      "Evidence",
      "Section",
      "Row",
      "Variable",
      "Value",
      "Unit",
    ],
  ];
  function add(section, row, label, value, unit) {
    rows.push([
      study.id,
      study.modelVersion,
      study.paperVersion,
      study.doi,
      study.modelType,
      section,
      row,
      label,
      value ?? "undefined",
      unit,
    ]);
  }
  for (const field of study.inputs)
    add("Input", 1, field.label, inputs[field.key], field.unit ?? "category");
  for (const field of study.outputs)
    add("Output", 1, field.label, result.metrics[field.key], field.unit);
  const record = report(study, run);
  for (const key of [
    "labId",
    "experiment",
    "experimentVersion",
    "protocol",
    "timestamp",
    "objective",
    "hypothesis",
    "maturityEvidence",
    "referenceConclusion",
    "conclusionRule",
    "runConclusion",
  ])
    add("Protocol", 1, key, record[key], "");
  add("Interpretation", 1, "Outcome", result.interpretation, "");
  add("Evidence", 1, "Research maturity", study.maturity, "");
  add("Evidence", 1, "Calculation check", study.validation, "");
  add("Evidence", 1, "Physically validated", false, "");
  if (study.manuscriptVersion)
    add("Evidence", 1, "Manuscript version", study.manuscriptVersion, "");
  add("Evidence", 1, "Limitations", study.limitations, "");
  add("Evidence", 1, "Sensitivity and uncertainty", study.uncertainty, "");
  for (const [key, value] of Object.entries(study.dataset))
    add("Public evidence", 1, key, value, "");
  for (const file of study.sources ?? [])
    add("Sources", 1, file.name + " · " + file.sha256, file.url, "");
  study.assumptions.forEach((value, i) => add("Assumptions", i + 1, "Assumption", value, ""));
  for (const table of [result.chart, ...result.tables]) {
    table.rows.forEach((row, r) =>
      row.forEach((value, i) => {
        add(table.title, r + 1, table.columns[i], value, (i && table.unit) || "");
      }),
    );
  }
  const quote = (value) => '"' + String(value).replaceAll('"', '""') + '"';
  return rows.map((row) => row.map(quote).join(",")).join("\r\n") + "\r\n";
}
