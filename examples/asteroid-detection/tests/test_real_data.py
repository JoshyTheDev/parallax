"""Optional check on the downloaded Pan-STARRS1 cutouts for asteroid 764647.

Skipped unless scripts/download_ps1_example.py has been run and the files match
their recorded checksums. Nothing here requires network access.
"""

import json
from pathlib import Path

import pytest

from asteroid_detection.exposures import load_exposures
from asteroid_detection.pipeline import KNOWN_RECOVERY, RunConfig, run_pipeline
from asteroid_detection.validate import Ephemeris
from scripts.download_ps1_example import pixel_sha256

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data" / "ps1_764647"
MANIFEST = json.loads((DATA / "manifest.json").read_text())
FILES = [DATA / e["local_name"] for e in MANIFEST["exposures"]]

pytestmark = pytest.mark.skipif(
    not all(f.exists() for f in FILES),
    reason="PS1 cutouts not downloaded; run scripts/download_ps1_example.py",
)


def test_cutouts_match_manifest_checksums():
    for item, path in zip(MANIFEST["exposures"], FILES):
        assert pixel_sha256(path) == item["pixel_sha256"], path.name


def test_known_object_recovered_without_using_its_position_for_detection():
    exposures = load_exposures(FILES)
    eph = Ephemeris.from_csv(ROOT / "data" / "reference" / "horizons_764647.csv")
    result = run_pipeline(exposures, RunConfig(controls=5), ephemeris=eph, known_name="764647 (2013 EH178)")
    known = [t for t in result.tracklets if t.classification == KNOWN_RECOVERY]
    assert len(known) == 1
    tr = known[0].tracklet
    assert tr.n_exposures == 4
    assert known[0].known_separation_arcsec < 5.0
    assert abs(tr.rate_arcsec_per_hour - 30.0) < 3.0
    assert abs(tr.position_angle_deg - 232.0) < 5.0
