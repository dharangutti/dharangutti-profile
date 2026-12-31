"""Offline audit of all Phase II extracts and benchmark targets. Run from the repo root.

Pass the folder containing the original downloads named as in the registry.
Requires Node 24 and openpyxl. The website and CI require neither Python nor network data.
"""
import csv
import hashlib
import json
from collections import defaultdict
from datetime import datetime
from decimal import Decimal as D
from pathlib import Path
import subprocess
import sys

import openpyxl

folder = Path(sys.argv[1])
phase2 = {"rvat-transfer", "leo-rtt", "leo-loss", "leo-download", "sofc-voltage"}
studies = [s for s in json.loads(Path("_data/labs.json").read_text())["comparisons"]
           if s["id"] in phase2]
assert {s["id"] for s in studies} == phase2
for study in studies:
    for source in study["sources"]:
        path = folder / source["name"]
        assert hashlib.sha256(path.read_bytes()).hexdigest() == source["sha256"], path

# Read exactly the numeric datasets imported by the application, without running models.
modules = """
import {road} from "./labs/data/road.js";
import {curves} from "./labs/data/sofc.js";
import {tests} from "./labs/data/rvat-transfer.js";
import {observations} from "./labs/data/unh-rvat.js";
console.log(JSON.stringify({road,curves,rotor:{...tests,"1.0":observations}}));
"""
data = json.loads(subprocess.check_output(["node", "--input-type=module", "-e", modules]))


def records(name):
    with (folder / name).open(newline="") as stream:
        return list(csv.DictReader(stream))


def metrics(errors):
    n = len(errors)
    return dict(count=n, bias=sum(errors)/n, mae=sum(map(abs, errors))/n,
                rmse=(sum(x*x for x in errors)/n).sqrt())


rotor = {}
for speed in ("0.8", "1.0", "1.2"):
    perf = records(f"Perf-{speed}.csv")
    plan = records(f"Plan-{speed}.csv")
    assert len(plan) == len(perf) == 31
    rows = []
    for i, (p, r) in enumerate(zip(plan, perf)):
        assert int(p["Run"]) == int(r["run"]) == i
        assert D(p["TSR"]) == D(31-i)/10 and D(p["U"]) == D(speed)
        bound = r["exp_unc_cp"]
        rows.append([i, float(r["mean_tow_speed"]), float(r["mean_tsr"]),
                     float(r["mean_cp"]), None if bound == "NaN" else float(bound)])
    assert rows == data["rotor"][speed]
    rotor[speed] = [D(row["mean_cp"]) for row in perf]

daily = {}
for key, field in [("rtt", "ping_avg"), ("loss", "packet_loss"), ("download", "download_mbps")]:
    udp = key == "download"
    days = defaultdict(list)
    for row in records("iperf.csv" if udp else "ping.csv"):
        start = datetime.fromisoformat(row["timestamp_start"])
        assert row["ip_protocol"] == "v4"
        assert (row.get("target") or row["server"]) == "131.173.23.81"
        if udp:
            duration = datetime.fromisoformat(row["timestamp_end"]) - start
            assert row["transport_protocol"] == "UDP"
            if row["priority"] != "0" or duration.total_seconds() != 1 or not row[field]:
                continue
        else:
            assert row["packets_send"] == "250"
        days[start.date().isoformat()].append(D(row[field]))
    aggregate = [[date, len(v), float(sum(v)), float(min(v)), float(max(v))]
                 for date, v in sorted(days.items())]
    assert data["road"][key] == aggregate
    daily[key] = [sum(v)/len(v) for date, v in sorted(days.items())]

metadata = json.loads((folder/"meta.json").read_text())
assert metadata["metadata"]["license"]["id"] == "cc-by-4.0"
file = next(f for f in metadata["files"] if f["key"].startswith("DATA 2 "))
book = folder/"DATA2.xlsx"
assert file["checksum"] == "md5:" + hashlib.md5(book.read_bytes(), usedforsecurity=False).hexdigest()
workbook = openpyxl.load_workbook(book, read_only=True, data_only=True)
voltage = {}
for temperature in ("700", "750", "800"):
    sheet = list(workbook[f"BC_SP_02_IV_H2_std_{temperature}C"].values)
    assert sheet[3][9] == int(temperature)
    assert (sheet[3][3], sheet[4][3], sheet[3][6]) == (75, 75, 250)
    assert (sheet[7][1], sheet[7][3]) == ("Current(A)", "V_corr (V)")
    points = [[row[1], row[3]] for row in sheet[8:31]]
    assert all(i/10 == x for i, (x, _) in enumerate(points))
    assert points == data["curves"][temperature]
    voltage[temperature] = [D(str(y)) for _, y in points]
workbook.close()

for s in studies:
    for case in s["benchmarks"]:
        args = {f["key"]: f["default"] for f in s["inputs"]} | case["inputs"]
        if s["id"] == "rvat-transfer":
            prediction = rotor["1.0"] if args["predictor"] == "curve" else [D("0.4")]*31
            errors = [p-y for p, y in zip(prediction, rotor[args["speed"]])]
        elif s["id"].startswith("leo-"):
            y = daily[s["id"][4:]]
            k = args["training"]
            frozen = sum(y[:k])/k
            errors = [(frozen if args["method"] == "frozen" else y[i-1])-y[i]
                      for i in range(k, len(y))]
        else:
            assert s["id"] == "sofc-voltage"
            y = voltage[args["temperature"]]
            errors = []
            for i in range(1, 22, 2):
                pred = ((y[i-1]+y[i+1])/2 if args["method"] == "local"
                        else ((22-i)*y[0]+i*y[22])/22)
                errors.append(pred-y[i])
        for name, value in metrics(errors).items():
            assert abs(value-D(str(case["expected"][name]))) <= D("1e-12"), (s["id"], name)
    print(s["id"], "source and decimal benchmarks verified")
