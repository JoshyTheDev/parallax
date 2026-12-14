"""Packaging checks: the reference files ship with the package, and the version is consistent."""

import json
import tomllib
from importlib import metadata
from pathlib import Path

import asteroid_detection
from asteroid_detection.ps1 import file_plan, load_manifest
from asteroid_detection.resources import PS1_MANIFEST, REFERENCE_GEOCENTRIC, REFERENCE_TOPOCENTRIC

ROOT = Path(__file__).resolve().parents[1]


def test_reference_files_are_packaged_and_readable():
    for path in [PS1_MANIFEST, REFERENCE_TOPOCENTRIC, REFERENCE_GEOCENTRIC]:
        assert path.is_file(), path
    assert json.loads(PS1_MANIFEST.read_text())["exposures"]


def test_download_plan_covers_images_and_masks():
    plan = file_plan(load_manifest())
    assert len(plan) == 8
    assert sum(1 for item in plan if item["name"].startswith("mask_")) == 4


def test_version_is_consistent_across_code_and_project_metadata():
    project = tomllib.loads((ROOT / "pyproject.toml").read_text())["project"]
    assert project["version"] == asteroid_detection.__version__ == "0.1.1"
    assert project["requires-python"] == ">=3.12"
    assert project["scripts"]["parallax"] == "asteroid_detection.cli:parallax_main"


def test_installed_distribution_exposes_the_parallax_command():
    try:
        dist = metadata.distribution("parallax-asteroids")
    except metadata.PackageNotFoundError:
        import pytest

        pytest.skip("package not installed; the CI install job runs this check")
    scripts = [ep for ep in dist.entry_points if ep.group == "console_scripts"]
    assert any(ep.name == "parallax" and ep.value == "asteroid_detection.cli:parallax_main" for ep in scripts)
