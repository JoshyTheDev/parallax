"""End-to-end test on a SYNTHETIC dataset with a known answer (not an astronomical observation)."""

import json

import numpy as np

from asteroid_detection.cli import main
from asteroid_detection.exposures import load_exposures
from asteroid_detection.pipeline import KNOWN_RECOVERY, RunConfig, run_pipeline
from asteroid_detection.synth import generate_synthetic_dataset
from asteroid_detection.validate import Ephemeris


def test_synthetic_track_recovered_with_known_truth(tmp_path):
    truth = generate_synthetic_dataset(tmp_path / "data", seed=1)
    exposures = load_exposures(sorted((tmp_path / "data").glob("synthetic_*.fits")))
    eph = Ephemeris.from_csv(tmp_path / "data" / "truth_ephemeris.csv")
    result = run_pipeline(exposures, RunConfig(controls=10), ephemeris=eph, known_name="SYNTHETIC source", synthetic=True)

    assert len(result.tracklets) == 1
    tr = result.tracklets[0]
    assert tr.classification == KNOWN_RECOVERY
    assert tr.known_separation_arcsec < 1.0
    truth_rate = truth["moving_source"]["rate_arcsec_per_hour"]
    assert abs(tr.tracklet.rate_arcsec_per_hour - truth_rate) / truth_rate < 0.02
    assert abs(tr.tracklet.position_angle_deg - truth["moving_source"]["position_angle_deg"]) < 1.0
    assert result.control_counts == [0] * 10


def test_cli_writes_tables_summary_and_images(tmp_path):
    generate_synthetic_dataset(tmp_path / "data", seed=2)
    out = tmp_path / "out"
    code = main(["run", str(tmp_path / "data"), "--out", str(out), "--controls", "5"])
    assert code == 0
    for name in ["detections.csv", "tracklets.csv", "tracklet_members.csv", "summary.json"]:
        assert (out / name).exists(), name
    assert (out / "images" / "animation.gif").exists()
    summary = json.loads((out / "summary.json").read_text())
    assert summary["label"].startswith("SYNTHETIC")
    assert "Nothing in this run is a confirmed discovery" in summary["classification_note"]
    assert summary["control_runs"]["runs"] == 5
    assert np.isclose(summary["tracklets"]["total"], 1)
