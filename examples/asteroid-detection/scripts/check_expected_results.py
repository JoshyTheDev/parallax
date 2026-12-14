"""Check a pipeline run against the results documented in README.md.

Usage::

    python scripts/check_expected_results.py synthetic RUN_DIR --truth TRUTH_JSON
    python scripts/check_expected_results.py ps1-764647 RUN_DIR

``synthetic`` checks a run on the generated SYNTHETIC dataset against the truth it wrote.
``ps1-764647`` checks a run on the downloaded Pan-STARRS1 cutouts against the values in the
README. Every expectation is printed; the exit status is non-zero if any of them fails.
"""

from __future__ import annotations

import argparse
import csv
import json
import sys
from pathlib import Path

KNOWN = "known-object recovery"
CANDIDATE = "moving-object candidate"
DISCOVERY_DISCLAIMER = "Nothing in this run is a confirmed discovery"


def _load(run_dir: Path) -> tuple[dict, list[dict], int]:
    summary = json.loads((run_dir / "summary.json").read_text())
    with (run_dir / "tracklets.csv").open(newline="") as fh:
        tracklets = list(csv.DictReader(fh))
    with (run_dir / "detections.csv").open(newline="") as fh:
        n_detections = sum(1 for _ in csv.DictReader(fh))
    return summary, tracklets, n_detections


def _common(run_dir: Path, summary: dict, tracklets: list[dict], n_detections: int) -> list[tuple[str, bool]]:
    for name in ["detections.csv", "tracklets.csv", "tracklet_members.csv", "summary.json", "images/animation.gif"]:
        if not (run_dir / name).exists():
            return [(f"output {name} is written", False)]
    return [
        ("summary states that nothing is a confirmed discovery", DISCOVERY_DISCLAIMER in summary["classification_note"]),
        ("tracklet count matches the number of tracklets listed", summary["tracklets"]["total"] == len(tracklets)),
        ("control runs are reported with the default 1000 runs", summary["control_runs"]["runs"] == 1000),
    ]


def check_synthetic(run_dir: Path, truth_path: Path) -> list[tuple[str, bool]]:
    summary, tracklets, n_detections = _load(run_dir)
    truth = json.loads(truth_path.read_text())
    source = truth["moving_source"]
    checks = _common(run_dir, summary, tracklets, n_detections)
    checks += [
        ("synthetic label is present", summary["label"].startswith("SYNTHETIC")),
        ("124 detections", n_detections == 124),
        ("exactly one tracklet", len(tracklets) == 1),
        ("one known-object recovery", summary["tracklets"]["by_classification"] == {KNOWN: 1}),
        ("validated, not diagnostic (no masks)", summary["tracklets"]["by_validation_status"] == {"validated": 1, "diagnostic": 0}),
        ("recovered within 1 arcsec of the true position", bool(tracklets) and float(tracklets[0]["known_separation_arcsec"]) < 1.0),
        (
            "rate within 2 % of the true rate",
            bool(tracklets) and abs(float(tracklets[0]["rate_arcsec_per_hour"]) / source["rate_arcsec_per_hour"] - 1) < 0.02,
        ),
        (
            "position angle within 1 degree of the true value",
            bool(tracklets) and abs(float(tracklets[0]["position_angle_deg"]) - source["position_angle_deg"]) < 1.0,
        ),
        ("no chance tracklets in any control run", summary["control_runs"]["max_tracklets"] == 0),
    ]
    return checks


def check_ps1(run_dir: Path) -> list[tuple[str, bool]]:
    summary, tracklets, n_detections = _load(run_dir)
    checks = _common(run_dir, summary, tracklets, n_detections)
    known = [t for t in tracklets if t["classification"] == KNOWN]
    checks += [
        ("Pan-STARRS1 label, not synthetic", summary["label"].startswith("Pan-STARRS1")),
        ("123 detections", n_detections == 123),
        ("two tracklets", len(tracklets) == 2),
        (
            "one known-object recovery and one moving-object candidate",
            summary["tracklets"]["by_classification"] == {KNOWN: 1, CANDIDATE: 1},
        ),
        (
            "one validated and one diagnostic tracklet",
            summary["tracklets"]["by_validation_status"] == {"validated": 1, "diagnostic": 1},
        ),
        ("764647 within 0.5 arcsec of the topocentric reference", bool(known) and float(known[0]["known_separation_arcsec"]) < 0.5),
        ("764647 rate 30.5-32.5 arcsec/h", bool(known) and 30.5 <= float(known[0]["rate_arcsec_per_hour"]) <= 32.5),
        ("no chance four-exposure tracklets in 1000 controls", summary["control_runs"]["max_tracklets"] == 0),
    ]
    return checks


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("profile", choices=["synthetic", "ps1-764647"])
    parser.add_argument("run_dir", type=Path)
    parser.add_argument("--truth", type=Path, help="truth.json written by the synthetic generator")
    args = parser.parse_args(argv)

    if args.profile == "synthetic":
        if args.truth is None:
            parser.error("--truth is required for the synthetic profile")
        checks = check_synthetic(args.run_dir, args.truth)
    else:
        checks = check_ps1(args.run_dir)

    failed = [name for name, ok in checks if not ok]
    for name, ok in checks:
        print(f"{'PASS' if ok else 'FAIL'}  {name}")
    print(f"{len(checks) - len(failed)} of {len(checks)} expectations met")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
