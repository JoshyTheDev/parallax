"""Checks on the downloaded Pan-STARRS1 cutouts for asteroid 764647.

Skipped unless the cutouts have been downloaded (parallax download, or scripts/download_ps1_example.py). Nothing here needs network access.
The tests verify the pixels and the scientifically relevant header metadata against the
manifest, then check the recovery result and the mask-based validation labels.
"""

import json
import os
from pathlib import Path

import pytest

from asteroid_detection.exposures import load_exposures
from asteroid_detection.pipeline import CANDIDATE, DIAGNOSTIC, KNOWN_RECOVERY, VALIDATED, RunConfig, run_pipeline
from asteroid_detection.validate import Ephemeris
from scripts.download_ps1_example import check_metadata, pixel_sha256

from asteroid_detection.resources import PS1_MANIFEST, REFERENCE_TOPOCENTRIC

ROOT = Path(__file__).resolve().parents[1]
# Downloaded cutouts: the repository default, or the folder named by PARALLAX_DATA_DIR.
DATA = Path(os.environ.get("PARALLAX_DATA_DIR", ROOT / "data" / "ps1_764647"))
MANIFEST = json.loads(PS1_MANIFEST.read_text())
IMAGES = [DATA / e["local_name"] for e in MANIFEST["exposures"]]
MASKS = [DATA / e["mask_local_name"] for e in MANIFEST["exposures"]]
REFERENCE = REFERENCE_TOPOCENTRIC

pytestmark = pytest.mark.skipif(
    not all(f.exists() for f in IMAGES + MASKS),
    reason="PS1 cutouts not downloaded; run scripts/download_ps1_example.py",
)


def test_pixels_match_manifest_checksums():
    for item in MANIFEST["exposures"]:
        assert pixel_sha256(DATA / item["local_name"]) == item["pixel_sha256"], item["local_name"]
        assert pixel_sha256(DATA / item["mask_local_name"]) == item["mask_pixel_sha256"], item["mask_local_name"]


def test_header_metadata_matches_manifest():
    for item in MANIFEST["exposures"]:
        assert check_metadata(DATA / item["local_name"], item["metadata"]) == []
        assert check_metadata(DATA / item["mask_local_name"], item["mask_metadata"]) == []


def test_wcs_is_centred_on_the_requested_cutout_position():
    from astropy.wcs import WCS
    from astropy.io import fits

    cut = MANIFEST["cutout"]
    for path in IMAGES:
        header = fits.getheader(path)
        wcs = WCS(header)
        ra, dec = wcs.all_pix2world((header["NAXIS1"] - 1) / 2, (header["NAXIS2"] - 1) / 2, 0)
        assert abs(float(ra) - cut["ra_deg"]) < 0.01 and abs(float(dec) - cut["dec_deg"]) < 0.01, path.name
        # 0.25 arcsec per pixel, and no rotation or flip beyond the TAN convention stored in the header.
        scale = abs(header["CDELT1"]) * 3600.0
        assert abs(scale - 0.25) < 1e-3, path.name


def test_known_object_recovered_with_topocentric_reference():
    exposures = load_exposures(IMAGES)
    eph = Ephemeris.from_csv(REFERENCE)
    result = run_pipeline(exposures, RunConfig(controls=5), ephemeris=eph, known_name="764647")
    known = [t for t in result.tracklets if t.classification == KNOWN_RECOVERY]
    assert len(known) == 1
    tr = known[0].tracklet
    assert tr.n_exposures == 4
    assert known[0].known_separation_arcsec < 1.0
    assert abs(tr.rate_arcsec_per_hour - 31.5) < 1.0
    assert abs(tr.position_angle_deg - 232.0) < 5.0


def test_mask_flag_marks_the_first_exposure_as_diagnostic():
    exposures = load_exposures(IMAGES)
    result = run_pipeline(exposures, RunConfig(controls=0), ephemeris=Ephemeris.from_csv(REFERENCE), known_name="764647")
    known = [t for t in result.tracklets if t.classification == KNOWN_RECOVERY][0]
    assert known.validation_status == DIAGNOSTIC
    assert known.flagged_exposures == (exposures[0].name,)
    # The validated refit uses only the three unflagged exposures and stays close to the 4-exposure fit.
    assert known.validated_fit is not None
    assert known.validated_fit.n_exposures == 3
    assert abs(known.validated_fit.rate_arcsec_per_hour - known.tracklet.rate_arcsec_per_hour) < 0.5


def test_candidate_outside_masked_regions_is_validated():
    exposures = load_exposures(IMAGES)
    result = run_pipeline(exposures, RunConfig(controls=0), ephemeris=Ephemeris.from_csv(REFERENCE), known_name="764647")
    candidates = [t for t in result.tracklets if t.classification == CANDIDATE]
    assert candidates, "expected the second four-exposure tracklet"
    assert all(t.validation_status == VALIDATED for t in candidates)
