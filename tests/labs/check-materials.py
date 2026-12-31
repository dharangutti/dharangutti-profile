"""Offline source audit. Run from the repo root with a folder of the three Zenodo files.
Requires openpyxl and Node 24. Calculations use Decimal and never call the Lab models.
"""
from decimal import Decimal as D, getcontext
from pathlib import Path
from hashlib import sha256
import json
import subprocess
import sys

import openpyxl

getcontext().prec = 46
METAL = "engineering-metals"
SCAN = "electromagnetic-interrogation"
HBW = "alloy-hardness"
XAS = "carbon-sampling"


def extracts(folder):
    workbook = openpyxl.load_workbook(next(folder.glob("Brinell*V2.0.xlsx")), data_only=True, read_only=True)
    rows = list(workbook["Individual values"].values)
    assert rows[0][7] == "Brinell hardness (HBW)"
    hardness = {}
    for temp, start, end in [(160, 27, 66), (180, 87, 116), (190, 137, 176)]:
        readings = []
        for n in [2, *range(start, end + 1, 5)]:
            plate = rows[n-1:n+4]
            t = 0 if n == 2 else plate[0][3]
            for r in plate:
                assert r[0] == "W5794.00"
                assert r[1] == ("T61" if t == 0 else f"HP-{temp}-{t}")
                if t:
                    assert (r[2], r[3]) == (temp, t)
            v = [r[7] for r in plate]
            assert abs(sum(v)/5 - plate[0][8]) < 1e-10
            readings.append([t, *v])
        hardness[str(temp)] = readings
    workbook.close()
    workbook = openpyxl.load_workbook(next(folder.glob("Carbon 1s*.xlsx")), data_only=True, read_only=True)
    rows = list(workbook["zenodo export (2-column data)"].values)
    spectra = {}
    for name, j, size in [("calcite", 18, 203), ("oxalic", 12, 117)]:
        assert rows[0][j] == ("CaCO3" if j == 18 else "oxalic acid")
        assert rows[1][j:j+2] == ("energy (eV)", "I-zero normalized absorbance")
        pairs = [list(r[j:j+2]) for r in rows[2:2+size]]
        assert all(r[j:j+2] == (None, None) for r in rows[2+size:])
        assert all(y is not None for x, y in pairs)
        assert all(a[0] < b[0] for a, b in zip(pairs, pairs[1:]))
        spectra[name] = pairs
    workbook.close()
    return hardness, spectra


def errors(values):
    n = len(values)
    return dict(mae=sum(map(abs, values))/n, bias=sum(values)/n, count=n,
                rmse=(sum(x*x for x in values)/n).sqrt())


def reference(key, params, data):
    if key == METAL:
        def tau(t):
            return D("1e-12") * (D(str(params["barrier"]))/(D("8.617333262145e-5") * D(str(t)))).exp()
        hours = params["duration"]
        hazard = (1000-hours)*3600/tau(300) + hours*3600/tau(params["hot"])
        return dict(survival=100*(-hazard).exp(), control=100*(-3600000/tau(300)).exp(),
                    tau=tau(300), hazard=hazard)
    if key == HBW:
        curve = [(t, sum(D(str(y)) for y in h)/5) for t, *h in data[0][params["temperature"]]]
        a, b, c = [y for t, y in curve[:3]]
        # Solve for the asymptote by eliminating amplitude and decay rate.
        floor = (a*c-b*b)/(a-2*b+c)
        k = -((c-floor)/(a-floor)).ln()/500
        return errors([(floor+(c-floor)*(-k*(t-500)).exp() if params["method"] == "relax" else c)-y
                       for t, y in curve[3:]])
    if key == XAS:
        pairs = data[1][params["sample"]]
        x, target = zip(*[(D(str(x)), D(str(y))) for x, y in pairs])
        source = target
    else:
        assert key == SCAN
        def edge(e):
            return D(".1") + D(".7")/(1+((100-e)/D(".14")).exp())
        x = [96+D(i)/16 for i in range(129)]
        target = list(map(edge, x))
        scale = 1 if params["correction"] == "standard" else 1+D(str(params["gain"]))/100
        source = [scale*edge(e+D(str(params["shift"]))) for e in x]
    # Build an interval queue, splitting the winning interval on each acquisition.
    initial = sorted(set(range(0, len(x), 8)) | {len(x)-1})
    gaps = set(zip(initial, initial[1:]))
    def priority(gap):
        a,b = gap
        values = source if params["method"] == "contrast" else x
        return (abs(values[b]-values[a]).quantize(D("1e-10")), -a)
    for _ in range(int(params["budget"])):
        a,b = max((g for g in gaps if g[1]-g[0] >= 4), key=priority)
        m = (a+b)//4*2
        gaps.remove((a,b))
        gaps.update([(a,m), (m,b)])
    residuals = []
    for a,b in gaps:
        for i in range(a+1,b,2):
            pred = ((x[b]-x[i])*source[a] + (x[i]-x[a])*source[b])/(x[b]-x[a])
            residuals.append(pred-target[i])
    if key == XAS:
        return errors(residuals)
    z = [abs(source[i]-target[i])/(D(2).sqrt()*D(str(params["sigma"])))
         for i in {j for g in gaps for j in g}]
    return dict(mae=errors(residuals)["mae"], peak=max(z), flagged=sum(v > 3 for v in z), acquired=len(z))


if __name__ == "__main__":
    folder = Path(sys.argv[1])
    registry = json.loads(Path("_data/labs.json").read_text())
    studies = {s["id"]:s for s in registry["studies"]+registry["comparisons"]}
    for key in [HBW, XAS]:
        for f in studies[key]["sources"]:
            assert sha256((folder/f["name"]).read_bytes()).hexdigest() == f["sha256"]
    data = extracts(folder)
    script = """
    import {hardness} from "./labs/data/hardness.js";
    import {spectra} from "./labs/data/carbon.js";
    console.log(JSON.stringify([hardness,spectra]));
    """
    assert list(data) == json.loads(subprocess.check_output(["node","--input-type=module","-e",script]))
    for key in [METAL, HBW, SCAN, XAS]:
        s = studies[key]
        for case in s["benchmarks"]:
            params = {f["key"]:f["default"] for f in s["inputs"]} | case["inputs"]
            values = reference(key,params,data)
            assert values.keys() == case["expected"].keys()
            for k,v in values.items():
                expected = D(str(case["expected"][k]))
                assert abs(v-expected) <= D("1e-12")*max(1,abs(expected)), (key,k,v,expected)
        print(key, len(s["benchmarks"]), "decimal benchmarks passed")
