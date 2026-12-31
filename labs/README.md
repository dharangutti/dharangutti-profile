# Dharangutti Labs

Dharangutti Labs is a static companion to the white-paper library. The first release asks five bounded questions. Its numerical checks establish computational agreement under stated assumptions. Physical validation of the proposed systems remains open.

## Running locally

Use Node 24, Python 3 for the test server, and GitHub Pages' Jekyll 3.10 environment. From the repository root run

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm test
```

Build the website before previewing it. The Pages action used by this repository can also run locally with Docker.

```sh
docker run --rm -v "$PWD:/github/workspace" \
  -e GITHUB_WORKSPACE=/github/workspace \
  -e GITHUB_REPOSITORY=dharangutti/dharangutti-profile \
  -e INPUT_SOURCE=. -e INPUT_DESTINATION=_site \
  ghcr.io/actions/jekyll-build-pages:v1.0.13
python3 -m http.server 4173 --bind 127.0.0.1 --directory _site
```

Open [the catalogue](http://127.0.0.1:4173/labs/). Serving the checkout directly leaves Liquid markup unprocessed and exposes excluded content. Use a readable build directory when container and host file owners differ.

For end-to-end verification run

```sh
npx playwright install --with-deps chromium firefox webkit
npm run test:labs
```

The runner starts a local server for the built site if needed. Set `CHROMIUM_PATH` to use a compatible installed Chromium. Playwright and axe-core are development dependencies only. The normal website has no additional runtime package, telemetry or server requirement.

## Data and execution

- [The JSON registry](../_data/labs.json) is the only editable list of studies. It covers 13 publication records and 15 PDFs. The paper library remains authoritative for publication metadata. Automated checks compare anchors, exact titles, DOI values, archived versions and document paths.
- Jekyll renders the catalogue, assessments, experiment shells and [public registry](registry.json) from that data. The small registry.json template is build output wiring. Keep small tolerances in decimal notation because Jekyll's data loader can parse scientific notation as strings. Browser tests compare the built JSON and each embedded record to the source.
- [The catalogue](index.html) is readable without JavaScript. Search and filters match generated records locally. The [experiment layout](../_layouts/experiment.html) exposes the scientific basis and benchmark record even if scripts fail.
- Each ES module in [models](models/) exports an independent semantic version and a pure run(inputs) function. Its return value contains numeric metrics, an interpretation, a sampled chart and data tables. Labels and units for metrics come from the registry. Chart and table rows must match their column definitions.
- [The engine](core/engine.js) checks types, units through the configuration contract, supported ranges, model version, finite values and the benchmark cases. Model-specific constraints such as cut-in below cut-out run before producing results. The interface uses this engine for every execution. AURORA-LEO also uses a module worker for repeated subset searches, with the same calculation path on the main thread when workers are unavailable.
- All calculations are deterministic and currently use no random numbers. A future stochastic model must define its generator and seed, include both in the configuration contract and add replay tests before release.

### Hypothesis Validation Matrix

The [matrix](index.html#hypothesis-matrix) uses the catalogue’s operational studies and groups operational comparisons by `labId`. Each experiment’s `matrix` fields contain a reviewed status and short link text. The link opens its own reference conclusion. Review these two fields against the hypothesis, benchmarks and reference conclusion when a study changes. The table does not interpret a visitor’s run or award maturity.

Support means the specified relationship held in the reference cases, even when the predicted outcome was a loss. Component support is limited to the named comparison and test split. Use “Partially supported” for a mixed result within a single hypothesis, “Not supported” for a failed prediction and “Inconclusive” when the conclusion explicitly leaves the question open. Keep different hypotheses separate. A lower sample error alone does not establish a general advantage.

### Reproduction and exports

Each page starts at its reference configuration. Run a change, compare any number of trials on that page, and use **Display run** to return to a previous result before exporting. Reset retains history. Clear runs retains only the baseline. Navigation and page reload discard in-memory history.

[The file contract](core/files.js) uses the format identifier `dharangutti-labs/1`. An input JSON record carries the experiment ID, paper and manuscript versions, DOI, model version, numeric or categorical inputs and their units. A result JSON record adds evidence, assumptions, references, limitations, output definitions, chart coordinates and tables. An import accepts either JSON export, checks identity, units, types and ranges, and recalculates locally. It never executes imported code or accepts saved results as evidence. A version mismatch requires the original revision.

CSV is a long-form table with study identity, model and archive versions, DOI, model type, section, row, variable, value and unit. Table-specific units appear in column labels. UTF-8 quoted fields preserve punctuation. Full-precision JSON uses null for an undefined ratio, CSV uses “undefined”. Display rounding is separate.

## Scientific checks

Each experiment's **Benchmark record** lists sources, exact baseline inputs, overrides, independent derivations, expected results and tolerances. The baseline values and benchmark overrides together define a complete test case. The numerical acceptance rule is

```
absolute(actual − expected) ≤ 0.000000001 + 0.0000000001 × absolute(expected)
```

The absolute term is in the reported unit. Discrete states, counts and undefined results match exactly. Reference values use unrounded arithmetic, so comparison does not depend on printed decimal precision. The [Node tests](../tests/labs.test.js) use independent identities and alternate calculations in addition to the stored fixtures.

| Study | Independent check | Limits and next evidence |
| --- | --- | --- |
| AURORA-LEO | Fixed-count resource bounds, score crossover, gateway allocations, outage complements and energy per bit | Static link selection and a prescribed queue. Adaptive routing, terminal measurements, spectrum, weather and packet traces are open. Archive v1 and manuscript v1.1 are distinct. |
| Flux Logic | Explicit Boolean tables and ordinary integer addition for all eight input vectors, with a separate injected parity fault | Abstract F units. Magnetic generation, detection, fanout and switching require device experiments. The archived v2 addendum follows the separate v1 concept. |
| CAMEL | Match the two facility load pairs, use conductor voltage drop to check loss and reconcile input energy with residuals | Matched work is assumed. Cooling allocation, conversion and conductor cases are separate. The two documents share one v2 record. Reactive mesh output is hypothetical. |
| Ocean Energy | Mass flow times kinetic energy per kilogram, cubic scaling, shaft bound and parked-state imports | Stationary reference rotor only. A moving kite and net recovery cycle require coupled hydrodynamics and measurements. |
| MANTA | Hydraulic work in joules, recovered mass, additive costs and price thresholds | The reference case loses about USD 46.49/day on added energy alone. Even a positive margin excludes costs. Environmental controls, reliable recovery, cleanup productivity, contracts and sea trials remain open. |

The [assessment page](assessments/index.html) covers the other eight publications and the evidence needed before adding models. Records for site-only PDFs use null for missing identifiers and unstated editions. An assessment does not imply the paper has a working lab.

## Scientific audit of models 1.1.0

The audit compared the five models with seven repository PDFs. The [registry](../_data/labs.json) records 17 benchmark cases with inputs, units, sources, derivations and tolerances. All five remain computational studies. The paper versions and research maturity levels are unchanged.

| Study and source | Reproduction and correction |
| --- | --- |
| AURORA-LEO §§7–9 | Two links schedule 60 Mbps and deliver 57.6 Mbps of payload after overhead **if both links work**. Any-link availability is 98.01%. Neither figure measures sustained throughput. The model reports the scheduled rate separately and preserves very small availability near complete outages. |
| Flux Logic v2, Tables 1–2 and §7 | All 24 nominal gate decisions and eight adder rows match. A −0.5 F shift causes ten gate errors and seven incorrect additions. A +0.5 F shift leaves the bits correct with zero upper guard margin. The graph shows discrete transitions. |
| CAMEL Tables 3–5 and supplement §§5–6 | The assumed AI saving of 12,960 kWh/day comprises 4,800 IT and 8,160 overhead. At reference PUE 1.09 it falls to 3,120 kWh/day. The independent proof-of-work pair saves 4,272 kWh/day. Each pair assumes matched service. Rounding at equal energy no longer reports a spurious increase. |
| Ocean Energy §4.2 and Appendix A | At 2 m/s through 10 m², 41 kW flows through the area. The assumed rotor and generator deliver 13.12 kW gross. Sampling the actual limits prevents a narrow operating window disappearing between 0.05 m/s samples. The left limits in the chart describe jumps, while table values use inclusive cut-in and exclusive cut-out. |
| MANTA §§7–10 | At 10% recovery, USD 18.19/day in assumed sales falls short of USD 64.68/day in incremental energy. The 50% scenario leaves USD 26.29/day before other costs. Full recovery now preserves incoming mass exactly. Zero sales and zero cost have no unique recovery threshold. |

Subtraction of like energy or currency amounts treats differences within eight times machine epsilon times the larger magnitude as round-off. The benchmark tolerances above are independent of this rule. Plots now position samples by their actual input values. The browser tests cover recalculation from both export types, mobile controls, keyboard navigation and accessible data tables.

For exact replay of 1.0.0 files use the [previous source revision](https://github.com/dharangutti/dharangutti-profile/tree/5dcc3d3bd8b52a1ee0f946a5104852b09f3fe24a). The importer rejects mismatched model versions. To compare revisions, enter the same inputs in the new version and export a separate run.

## Adding or revising a model

1. Start with the white-paper anchor and the exact publication identity. Add one study in the registry, assign supported feasibility categories and document missing evidence. Keep the model version and URL null for assessment-only records. Do not change the paper.
2. For a runnable study, assign a stable route, independent model version, question, hypothesis, control, procedure, inputs, outputs, assumptions, equations, references, evidence limits and dated benchmark cases. Use **Under development** and **Unverified** initially. Keep the model's scientific maturity independent of availability.
3. Implement the pure module. Use the existing experiment front matter with the new ID. Add the registry-driven lab-link include once in the matching paper's actions and add the canonical route to the sitemap. Use the worker flag for expensive sweeps.
4. Derive expected values independently of production code. Add separate scientific tests for domain boundaries, failure cases, units, conservation and signs. Update the explicit minimum-release coverage checks for new studies. Rebuild and run both test commands. Check the methodology, screen-reader labels, keyboard flow, mobile layout and published sources.
5. Only after every gate passes record the version, date, tested browser engines and gate results in the registry. Then mark the model **Benchmark verified** and **Operational** and rerun both suites against the final build. CI repeats the gates on pull requests. No calculation changes a maturity level. If evidence or tests fail, leave the model under development and document the issue.
6. Bump the model version for changes to calculations, assumptions, input meanings, domains, defaults or reproducibility. Invalidate the prior verification record and repeat verification. Retain prior versions in Git. Cite the matching source revision when sharing a result.

## Hosting

Internal navigation, ES imports and configuration references within Labs are relative. For a future dedicated host, publish the rendered Labs subtree at its root, adjust canonical URLs and sitemap locations, and point the parent site's navigation, shared stylesheet, cover sprite, header script, library anchors and PDF links to the main origin or mirror the shared static assets. Preserve experiment IDs, versions and import formats across the move.

## Feasibility review before revising 1.1.0

The audit above sets the reference arithmetic. Preserve the papers' examples and the 1.1.0 control inputs. A new state trajectory needs a specified update rule, time step, initial state, adverse case and independent balance check to justify L2. A sweep alone remains a mathematical model. These are design decisions made before running the new cases.

| Study | Defensible extension and decision | Public evidence screened and missing measurements |
| --- | --- | --- |
| AURORA-LEO | Candidate for L2 only for an initially empty, finite fluid queue under prescribed outages. Check conservation each second against the all-up control. Keep the paper's conditional rate and availability separate. | [LENS](https://github.com/clarkzjw/LENS) measures end-to-end satellite paths. Delay and loss cannot identify these four link rates, common faults, gateway allocations and terminal power. Obtain synchronized per-link traffic, fault and power traces. |
| Flux Logic | Keep L2 for the regenerated circuit. Bound failures by partitioning common drift at every switching threshold. Test equality and zero guard margin. No calibrated timing model exists. | [Princeton MagNet](https://github.com/PrincetonUniversity/magnet) records material response under electrical excitation. It supplies no mapping from abstract F to bit decisions. Require measured thresholds and repeated gate and adder trials. |
| CAMEL | Keep L1. Bound energy changes under uncertain IT load and show the useful-work ratio required for equal energy per unit. PUE does not supply thermal dynamics. | [Google PowerData 2019](https://github.com/google/cluster-data/blob/master/PowerData2019.md) covers 57 power domains. Require paired metered facility and IT inputs at equal completed work, quality and thermal state. |
| Ocean Energy | Candidate for L2 for a stationary rotor with a trip and delayed restart under prescribed currents. Integrate net energy including parked loads. Keep the moving collector outside scope. | [UNH-RVAT](https://github.com/UNH-CORE/RVAT-Re-dep/tree/bd4d31b80b1e18671aeda37a9a1297efee487e66) reports a comparable dimensionless shaft coefficient for another rotor. Test the constant-coefficient assumption across the full nominal 1 m/s curve, including negative observations. Require matched rotor, controller, current and net electrical records before claiming system agreement. |
| MANTA | Keep L1. Bound energy-only margins jointly over recovery and pressure. Their dependence, startup, fouling and sorbent lifetime lack measured parameters. | The paper's Duba mean and USGS price estimate are input context. Neither measures recovered product. Require co-located feed assays, mass recovered, quality, pressure, flow and metered energy over the same duty cycle. |

No candidate supplies observed outputs for a complete proposed system. Freeze the empirical selection before comparing errors, use no fitted parameters and retain disagreements. Scenario bounds are deliberate perturbations without probability weights. A package replay is a software check. L4 needs a documented independent reproduction and L5 a documented physical experiment on the scoped system.

## Scientific change log

The numbers below identify model releases. The publications retain their own versions, licenses and DOIs. To replay older exports, build the indicated checkout in a separate directory. The importer rejects a version mismatch.

- [1.0.0](https://github.com/dharangutti/dharangutti-profile/tree/5dcc3d3bd8b52a1ee0f946a5104852b09f3fe24a/labs) introduced the five bounded experiments.
- [1.1.0](https://github.com/dharangutti/dharangutti-profile/tree/3cb09a25dd8923c47a41a20be7414208a00c569f/labs) separated conditional payload from availability, documented workload equivalence, preserved small signed differences and corrected switching plots. The 17 original benchmark cases remain in the registry.
- 1.2.0 adds six benchmark cases, bounded stress scenarios, source packages and the external shaft comparison. All paper baselines and parameter ranges remain in force. No study reaches L3, L4 or L5.

| Study | Scope and outcome at the reference settings |
| --- | --- |
| AURORA-LEO · L2 | The fluid queue carries backlog between seconds. A two-second interruption drops 20 of 320 Mbit. Three seconds drops 60 Mbit and leaves 7.2 Mbit queued at the horizon. An unfinished transfer is distinct from a loss. The prescribed service schedule is independent of the statistical outage calculation. |
| Flux Logic · L2 | Compare on the drift axis to avoid rounding a step above the inclusive threshold back to equality. Nominal bits survive the ±0.125 F interval. Centering the interval at +0.5 F admits seven adder errors and ten gate errors despite a correct center. |
| CAMEL · L1 | With the assumed equal service, the IT interval saves 10,656 to 15,264 kWh/day. At nominal power, delivering just 64% of reference work would erase the benefit per useful unit. Work and quality need direct measurement. |
| Ocean Energy · L2 | The one-hour restart delay carries state between bins. It costs 13.12 kWh in the six-hour reference sequence. The separate coefficient comparison overpredicts every observed run at the default setting. Neither case estimates site yield. |
| MANTA · L1 | Over the stated pressure and recovery bounds, the incremental energy-only margin ranges from −63.52 to −29.45 USD/day. At 36% nominal recovery the interval spans both signs. Commercial viability remains unresolved. |

### Empirical comparison

[Peter Bachant and Martin Wosnik, UNH-RVAT reduced data](https://doi.org/10.6084/m9.figshare.1286960.v5), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). We used the [pinned nominal 1 m/s performance series](https://github.com/UNH-CORE/RVAT-Re-dep/blob/bd4d31b80b1e18671aeda37a9a1297efee487e66/Data/Processed/Perf-1.0.csv) to vary tip speed ratio while keeping the nominal tow speed fixed. The [processing source](https://github.com/UNH-CORE/RVAT-Re-dep/blob/bd4d31b80b1e18671aeda37a9a1297efee487e66/pyrvatrd/processing.py) defines the dimensionless instantaneous shaft coefficient and its mean. The extract keeps five columns and all 31 rows. Runs 27–30 have missing expanded uncertainties, encoded as null. No weighting, imputation, tuning, time averaging across runs or conversion to electrical power is applied.

At Cₚ = 0.4 the mean signed error and MAE are both 0.27306237. RMSE is 0.28883705. The coefficient varies with tip speed ratio and is negative in run 0. A constant positive coefficient misses that behavior. Percentage errors would be unstable around zero. Geometry, confinement, controller and site conditions differ. This comparison tests transfer of a simplifying assumption only.

Download the unmodified CSV from the pinned link to verify its SHA-256 and the extraction offline.

```sh
node tests/labs/check-unh.mjs /path/to/Perf-1.0.csv
```

### Offline reproduction

Choose **Reproducibility package** on a displayed run over HTTPS or localhost. The site retrieves its own sources and checks the registry digest before creating a TAR. No input is transmitted. Extract into an empty folder, inspect the files and run the following from that folder with Node.js 24. No installation or network access is needed for replay.

```sh
node core/replay.mjs
```

The archive includes the selected registry record, configuration, expected output, calculation and validation code, the offline runner, instructions and applicable data. The runner verifies the reference cases, recalculates the saved inputs and checks all result fields including tables and charts. A discrepancy exits with a failure. The digest guards against accidental source mixing. It cannot authenticate an archive obtained from another party.

When reviewing a new version, compute each model's sourceSha256 with sourceDigest on the ordered path-to-UTF-8-text mapping returned by sourcePaths in [package.js](core/package.js). The Node test reports the recomputed digest on mismatch. Review the source changes and the release checks before updating the pin. The browser tests download, extract and execute every model package using the system tar utility and Node.

## DSEP v1.0 implementation report

### Inventory and applicability before implementation

The catalogue and five experiment routes each resolve to one executable registry record per Lab. The other eight records are publication assessments. A benchmark, parameter sweep or subsystem table is part of its parent experiment and has no separate executable route. The review covered the seven source documents, model modules, reference cases and generated results listed above.

The existing heading, hypothesis, procedure summary, theory, assumptions, references, limits, dataset review, benchmarks, charts and run history already cover much of a scientific record. The shared methodology explains the release gates. Missing elements are the distinction between Lab purpose and experiment aim, apparatus and controlled variables, a numbered procedure, a baseline conclusion, a traceable decision for the selected run and a dated experimental record.

| Lab and experiment | Controlled comparison and observations to document | Evidence that remains outside this protocol |
| --- | --- | --- |
| AURORA-LEO · Satellite link selection | Compare link counts at fixed capacity, then perturb the bottleneck. Track queue loss separately from outage probability. | No orbital geometry, synchronized power or traffic measurements. |
| Flux Logic · Threshold logic and fault propagation | Sweep common drift and inject the XOR fault independently. Inspect the gate and full adder tables. | F is abstract. No device calibration, physical error distribution or timing evidence. |
| CAMEL · Energy and cooling balance | Hold useful work fixed, change reference PUE and audit the separate cooling, DC and conversion balances. | No paired service, temperature or prototype measurements. |
| Ocean Energy · Ocean current energy limits | Vary speed across cut-out, compare restart policies and check the independent Cₚ assumption. | Only the other rotor supplies observations. No collector, controller or net electricity trials. |
| MANTA · Marine recovery economics | Vary recovery and pressure. Separate pumping, daily cost and towing boundaries. | No field recovery, purity, debris yield, ecological safety or commercial evidence. |

Physical apparatus descriptions apply only to the cited external measurements. Instrumented trials are future work. Statistical confidence intervals, independent reproduction and physical validation are omitted because the required observations or external reports are missing.

### Dharangutti Labs — Scientific Experiment Protocol (DSEP) v1.0

Each executable record in the [single registry](../_data/labs.json) now includes a protocol. The parent study provides identification, question, hypothesis, model version, constraints, equations, dataset review, outputs, benchmarks and references. The existing slug identifies both the Lab and its single executable experiment. The laboratory block adds background, purpose, overall findings and a proposed validation roadmap. The experiment block adds its aim, digital apparatus, controlled comparison, ordered procedure, evidence basis, analysis, decision rule and reference conclusion. Variable lists refer to keys on the parent record, so names, ranges and units stay consistent.

[The shared protocol include](../_includes/lab-protocol.html) and [experiment layout](../_layouts/experiment.html) present the two scopes separately. The interactive workbench retains the existing controls and observations. Each conclusion is computed in [conclusions.js](core/conclusions.js) from a successfully evaluated run. The link comparison uses conditional rates, the adder uses mismatches, CAMEL uses equal-work energy differences, the rotor uses the operating state and signed net power, and MANTA uses incremental margin and threshold feasibility. Failed or edited inputs cannot replace the last valid conclusion. Imported prose is ignored.

The version of each experiment protocol is 1.0.0. The model release is 1.2.0. DSEP adds no evidence grade. The two L1 to L2 changes come from stateful simulations assessed before the protocol work. Flux Logic remains L2. CAMEL and MANTA remain L1. The only calculation corrected during protocol work is decimal threshold equality in Flux Logic. For example, the sum of 3.7 F and 0.3 F must trigger the inclusive 4 F comparator. Both the grid and the bounded interval now compare integer ticks from the input decimals.

The input format remains dharangutti-labs/1. JSON and CSV results add the protocol, experiment identity, recorded UTC run time, aim, evidence and conclusions. In JSON, the observations remain under results.chart and results.tables alongside results.metrics. The offline package includes record.json and rechecks its conclusions. Timestamps belong to run history and never seed a calculation. Model versions still need to match on import.

[Node regression tests](../tests/labs.test.js) cover all five decision rules and exact boundary cases. [Browser checks](../tests/labs/site.spec.js) exercise the expanded protocol with keyboard input, mobile widths, axe, failed controls, history, untrusted imports and offline replay. A comparison against the 1.1.0 checkout across 17 existing cases found identical values for 168 original metrics, all original chart and table data and the original interpretation text. The six added cases bring the benchmark record to 23 cases with 108 independently calculated targets.

For the next revision, prioritize matched measurements on each roadmap and a documented external replay report with the exact study, input, source revision and discrepancies. If a Lab gains multiple standalone experiments, give each its own stable experiment ID while retaining the Lab slug and paper link.

## Phase II feasibility and decision record

### Ocean Energy

The parent study assumes a stationary open-flow rotor, idealized capture, conversion efficiency and a prescribed trip schedule. Its L2 controller still lacks matched electrical and restart measurements. The [UNH-RVAT reduced data](https://github.com/UNH-CORE/RVAT-Re-dep/tree/bd4d31b80b1e18671aeda37a9a1297efee487e66) provide repeated tests on one cross-flow rotor with matching tip speed ratio (TSR) schedules. The [UNH RM2 experiment](https://github.com/UNH-CORE/RM2-tow-tank) is a credible second CC BY 4.0 series, but switching rotor designs would confound speed and geometry. Keep it out of this test.

Before scoring, fix the existing nominal 1.0 m/s curve as calibration and both adjacent ±20% operating conditions as held-out tests. Compare all 31 scheduled TSR points per curve, with no fitting to the test runs. Use the constant 0.4 from the original Lab as the alternative. The comparable observable is the mean dimensionless shaft coefficient. Show equivalent power on the same nominal kinetic-flux basis only. Mean coefficient multiplied by nominal flux cannot recover the original mean of instantaneous shaft power. Do not infer electrical output, a restart trajectory, moving-collector performance or energy multiplication.

### AURORA-LEO

[LENS](https://github.com/clarkzjw/LENS) documents IRTT and ping latency with important sentinel conventions. Its example rows and multi-part monthly Zenodo archives are unsuitable as a small, independently pinned series here. The [UK measurements](https://github.com/GuangLun2000/Starlink-UK-Datasets) require a separate access request. [Laniewski et al., TMA 2024](https://github.com/sys-uos/Starlink-on-the-Road/tree/6be9959c3e3ae9ee43483e8e4775fe3402771f9b) provide compact CC BY-SA 4.0 mobile Starlink measurements from the same IPv4 endpoint. Use that campaign only.

Before scoring, separate three observables with fixed units and distinct experiment identities. Average the reported ping RTT means and loss percentages by recorded date, keeping all 250-probe windows and giving windows equal weight. For UDP download use the more frequent priority flag (0), one-second windows and reported download Mbps only. Exclude blanks, never observed zeros. Freeze the first four observed dates as the default calibration window. Compare its mean with the previous observed date as a rolling, one-step forecast. Score each later date once regardless of session length. Vary the calibration boundary only as a sensitivity test.

These are end-to-end path benchmarks. A day is a sampled date, with no continuous coverage implied. The campaign does not supply synchronized alternative links, gateway service, queue states or interruption recovery traces. It cannot identify AURORA-LEO selection gains, outage probabilities or terminal power. The source's separate dish power table cannot establish the proposed multi-link energy boundary.

### CAMEL

The integrated paper’s Table 5 assumes matched useful work. The chip paper §§5–6 treats current delivery and conversion as distinct measurements. Google PowerData 2019 reports electrical domains. The integrated paper’s Google fleet PUE and Uptime survey references provide aggregate context. None pairs metered IT and facility energy with equivalent completed work on the proposed architecture. The [Facebook PUE application](https://github.com/facebookarchive/puewue-backend) provides software and test fixtures, insufficient for a temperature and cooling trial. A time-resolved cooling model needs synchronized power, weather, temperatures, control actions and service records. Calibrating conductor losses needs measured current and four-terminal voltage drop at known resistance and temperature.

[Del Zotto et al. v1](https://doi.org/10.5281/zenodo.5763484) supply conventional solid oxide fuel cell (SOFC) polarization curves at controlled gas flow and temperature. The Zenodo landing page refused automated retrieval. The [public mirror](https://github.com/yunhyuk-mun/sofc-stack-test-analytics/tree/ace5e937318dd69cf10d29df438760455cc390d8/data/zenodo_5763484) includes archived metadata naming the CC BY 4.0 license, original filenames and checksums. The workbook matches the archived digest. Use only the original DATA 2 workbook, excluding the mirror's simulations. The published campaign describes a stability trial, but the available voltage sweeps are not a time series of load response.

Before scoring, restrict the three standard-fuel curves to their common 0–2.2 A grid. Predict corrected cell voltage at odd tenths of an ampere from even tenths, comparing a local line with the chord across both endpoints. All estimates are predictions. Only the workbook provides observations. This tests reconstruction of measured polarization within each sweep. The voltage slope combines losses and cannot identify a cable resistance, net fuel efficiency, performance of the reactive mesh or a facility saving. No time-dependent CAMEL model is justified.

## Phase II scientific change log

The inventory and DSEP v1.0 report above describe the preceding five-experiment release. This revision adds five separate v1.0.0 models and protocols to the three eligible Labs. All five parent experiments retain their URLs, model v1.2.0, configuration contracts, numeric methods, benchmarks and maturity. No paper, Lab as a whole or proposed architecture acquires L3. The other eight publication assessments remain unchanged.

| Priority | Lab and original scope | New L3 comparison | Finding and next study |
| --- | --- | --- | --- |
| 1 | Ocean Energy · L2 restart simulation | [Rotor performance across tow speeds](experiments/rvat-transfer/) | Same rotor and matched TSR yield the strongest transfer comparison. Average coefficient error is positive at 0.8 m/s and negative at 1.2 m/s. Replicate on another rig with synchronized electrical measurements. |
| 2 | AURORA-LEO · L2 allocation and queue | [Latency](experiments/leo-rtt/), [loss](experiments/leo-loss/) and [UDP download](experiments/leo-download/) | Previous-date prediction is worse for latency. The other two improvements are small. Test on independent dates and multiple synchronized terminals before studying routing. |
| 3 | CAMEL · L1 energy accounting | [Conventional SOFC voltage](experiments/sofc-voltage/) | Local estimates are closer within each sweep but use ten more calibration readings. Repeat on separate cells before testing conversion efficiency. Facility comparisons require measured service equivalence. |
| 4 | MANTA · L1 mass and energy | No eligible comparator in the reviewed evidence | Measure simultaneous inlet and product assays, pressure, flow and pump energy. Prices and ambient concentration alone cannot test net recovery. |
| 5 | Flux Logic · L2 abstract logic | No eligible comparator in the reviewed evidence | Calibrate F on a real gate and record repeated input-to-output transitions and errors. Boolean identities and core-loss curves cannot substitute for those measurements. |

### Protocol, evidence and audit

The single registry stores additional presentations in comparisons. Each points to a parent study through labId. Its own id selects the page, model, benchmark fixtures and imports. Jekyll uses the parent’s paper and Lab overview. The navigation lists operational siblings by level without assuming a fixed number or promoting a parent. A future independent reproduction or physical experiment needs its own record, dated external evidence and review of methods, boundaries and discrepancies.

The new models use published measurements or explicitly derived aggregates. The original source links, revisions, checksums, selection rules, assumptions and rights are in each study. UNH-RVAT and the Del Zotto dataset are CC BY 4.0. The adapted Starlink daily data retain CC BY-SA 4.0. Source data terms apply separately from the site code and paper terms. Author attribution is retained in the extracts. Runtime calculations use bundled data without an external request.

The downloadable package includes the permitted extract, scoring code, source manifest inside study.json, original configuration, expected outputs and dated record. Run the same offline replay command described above. Do not compare MAE across units or change the test subset when ranking predictors. A held-out subset of one campaign is internal evidence. An independent group must document a reproduction before L4. L5 requires a physical experiment on the specified system.

Node tests pin the reviewed extracts, execute every supported option and check prediction signs, units, arithmetic, split boundaries, imports and source integrity. To audit from upstream originals, save each file linked under Source files using the registry name. For the test plans save the three identically named upstream Perf CSVs under their Plan names. Use Python 3 with openpyxl and Node 24 from the repository root.

```sh
python3 tests/labs/check-phase2.py /path/to/originals
```

This optional offline check verifies SHA-256 for each file, reconstructs all selected columns and aggregates, checks the original workbook against the mirrored Zenodo metadata and independently evaluates the twelve new benchmark cases in decimal arithmetic. It has no website or CI runtime dependency.

## Materials science · scientific change log

The Engineering Metals and Electromagnetic Interrogation assessments now have executable studies. The earlier assessments and the two original paper versions remain available. All four new experiments use DSEP v1.0 and model and experiment v1.0.0. Start from the [Labs catalogue](index.html) or [assessments](assessments/index.html). Each experiment links to the research paper, the other experiment in its Lab, its protocol, results and its own offline package. The publication pages are unchanged.

| Lab | L2 computational simulation | L3 empirical comparison |
| --- | --- | --- |
| Engineering Metals | [Survival during heating](experiments/engineering-metals/) carries cumulative hazard through an ordered temperature schedule. | [Alloy hardness](experiments/alloy-hardness/) predicts later unloaded plate means from three early time points. |
| Electromagnetic Interrogation | [Overlap scan](experiments/electromagnetic-interrogation/) updates the next acquisition after observing each response. | [Carbon sampling](experiments/carbon-sampling/) replays the same selection rule on measured reference spectra. |

### Evidence and feasibility

**Engineering Metals.** Section 4 supplies an illustrative barrier model. The pressure calculation alone has no time evolution. We chose state survival because the paper states a lifetime law, a temperature and a testable threshold. At 300 K a barrier of 1.16 eV gives 88.9351% survival at 1,000 h. Solving for 90% gives approximately 1.16277 eV. The hot pulse is an added scenario. A single irreversible loss mechanism cannot resolve processing sequence effects on the barrier itself.

[Rockenhäuser et al., Zenodo v2.0](https://doi.org/10.5281/zenodo.10396823) provide plate conditions, lot IDs, exposure times and five indent readings for each plate. The experiment uses only unloaded W5794.00 observations made at BAM. The “Individual values” sheet resolves the ambiguous 500 h ID in “Average”. The shared T61 plate and the 250 and 500 h plates set a temperature-specific exponential decay towards a fitted floor. Every available later plate in that series is held out. This is a retrospective comparison of a related property model. Hardness cannot directly measure the state survival probability, establish a microscopic barrier, or validate the paper’s proposed copper processing route. A separate campaign with independently processed specimens and prespecified service conditions is needed.

**Electromagnetic Interrogation.** Sections 7–8 motivate a synthetic two-module scan. A gain reference leaves an energy offset unresolved. The diagnostic assumes equal uncorrelated uncertainties and a known background. It never classifies features as discoveries. Tabulated Al and Si landmark positions cannot test the stitching algorithm. No compatible pair of independently calibrated spectra spanning the proposed demonstration was established.

[Toner and Fakra, Zenodo v1.0.0](https://doi.org/10.5281/zenodo.14834149) supply measured energy and normalized absorbance at a single instrument. Calcite and oxalic acid permit the narrower sampling test in §8.2. The scan uses the measured energy coordinates, starting with every eighth sample and the final sample. Only even indices can be acquired. All odd indices are reserved for scoring. Equal numbers of acquisitions allow a direct comparison of interval priorities. The carbon K-edge series lie outside 70–200 eV. Testing the proposed boundary requires paired measurements of the same sample with line shapes, energy references, repeat scans and correlated uncertainty estimates.

### Source audit and reproduction

The Zenodo deposits use [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Each comparison record in [the registry](../_data/labs.json) lists the original files, SHA-256 digests, measurement conditions and transformations. The offline packages contain the attributed extracts and scoring code. To check the original workbooks, save the three files under their original names from the two **Source files and SHA-256 checksums** sections. Use Python 3 with openpyxl and Node 24 from the repository root.

```sh
python3 tests/labs/check-materials.py /path/to/downloads
```

This optional audit checks the source digests, workbook cells, plate grouping and all 23 numerical cases using separate decimal arithmetic. It requires no changes to the site runtime. The existing Phase II audit remains scoped to its original five comparisons. For the end-user replay, extract the TAR from the selected experiment and run `node core/replay.mjs` offline. The shared conclusion dispatcher now accepts decisions from the two new simulations. Earlier models retain their original scientific code, inputs, outputs, evidence and conclusions. Package source digests reflect the dispatcher change.

The benchmark records test numerical reproducibility. L3 applies only to the two comparisons with actual held-out observations. A separate independent reproduction report and physical measurements of the proposed systems remain outstanding.
