"""Tests for the ``parallax`` command. Offline except where a test replaces the network function."""

import json
from pathlib import Path

import pytest

import asteroid_detection.ps1 as ps1
from asteroid_detection.cli import (
    EXIT_CHECK_FAILED,
    EXIT_MISSING_DATA,
    EXIT_NETWORK,
    EXIT_OK,
    _print_checks,
    parallax_main,
)
from asteroid_detection.ps1 import DownloadError

PACKAGE_DIR = Path(ps1.__file__).resolve().parent


def _listing(root: Path) -> set[str]:
    return {str(p.relative_to(root)) for p in root.rglob("*")}


def test_version_flag(capsys):
    with pytest.raises(SystemExit) as exc:
        parallax_main(["--version"])
    assert exc.value.code == 0
    assert capsys.readouterr().out.strip() == "parallax-asteroids 0.1.1"


def test_help_lists_every_command(capsys):
    with pytest.raises(SystemExit) as exc:
        parallax_main(["--help"])
    assert exc.value.code == 0
    out = capsys.readouterr().out
    for word in ["run", "download", "verify", "exit codes", "synthetic", "real"]:
        assert word in out


def test_no_command_is_a_usage_error(capsys):
    with pytest.raises(SystemExit) as exc:
        parallax_main([])
    assert exc.value.code == 2


def test_unknown_target_is_a_usage_error():
    with pytest.raises(SystemExit) as exc:
        parallax_main(["run", "not-a-target"])
    assert exc.value.code == 2


def test_run_synthetic_writes_to_working_directory_and_not_the_package(tmp_path, monkeypatch, capsys):
    monkeypatch.chdir(tmp_path)
    before = _listing(PACKAGE_DIR)
    code = parallax_main(["run", "synthetic", "--controls", "20", "--no-gif"])
    assert code == EXIT_OK
    out = tmp_path / "parallax-output" / "synthetic"
    assert (out / "summary.json").exists()
    assert (out / "input" / "truth.json").exists()
    summary = json.loads((out / "summary.json").read_text())
    assert summary["label"].startswith("SYNTHETIC")
    assert "tracklets (>= 4 exposures): 1" in capsys.readouterr().out
    assert _listing(PACKAGE_DIR) == before, "the installed package directory must not be written to"


def test_run_synthetic_respects_out_option(tmp_path):
    out = tmp_path / "custom"
    assert parallax_main(["run", "synthetic", "--out", str(out), "--controls", "5", "--no-images"]) == EXIT_OK
    assert (out / "tracklets.csv").exists()
    assert not (out / "images").exists()


def test_verify_synthetic_passes_the_documented_checks(tmp_path, capsys):
    code = parallax_main(["verify", "synthetic", "--out", str(tmp_path / "v")])
    assert code == EXIT_OK
    out = capsys.readouterr().out
    assert "12 of 12 expectations met" in out


def test_run_real_without_data_is_a_missing_data_error(tmp_path, capsys):
    code = parallax_main(["run", "real", "--data-dir", str(tmp_path / "none"), "--out", str(tmp_path / "o")])
    assert code == EXIT_MISSING_DATA
    err = capsys.readouterr().err
    assert "parallax download" in err
    assert not (tmp_path / "o").exists()


def test_verify_real_without_data_is_a_missing_data_error(tmp_path, capsys):
    code = parallax_main(["verify", "real", "--data-dir", str(tmp_path / "none"), "--out", str(tmp_path / "o")])
    assert code == EXIT_MISSING_DATA
    assert "parallax download" in capsys.readouterr().err


def test_download_network_failure_is_reported_with_its_own_exit_code(tmp_path, monkeypatch, capsys):
    def unreachable(url, dest, timeout=0, progress=None):
        raise DownloadError("name resolution failed")

    monkeypatch.setattr(ps1, "fetch", unreachable)
    code = parallax_main(["download", "--data-dir", str(tmp_path / "d")])
    assert code == EXIT_NETWORK
    err = capsys.readouterr().err
    assert "could not reach the STScI cutout service" in err
    assert "synthetic example does not need it" in err
    assert not list((tmp_path / "d").glob("*.fits*")), "no partial files should be left behind"


def test_download_removes_a_file_that_fails_verification(tmp_path, monkeypatch, capsys):
    def corrupt(url, dest, timeout=0, progress=None):
        dest.write_bytes(b"not a FITS file" * 200)

    monkeypatch.setattr(ps1, "fetch", corrupt)
    code = parallax_main(["download", "--data-dir", str(tmp_path / "d")])
    assert code == EXIT_CHECK_FAILED
    assert "Delete the file" in capsys.readouterr().err
    assert not (tmp_path / "d" / ps1.load_manifest()["exposures"][0]["local_name"]).exists()


def test_run_real_refuses_files_that_do_not_match(tmp_path, capsys):
    data = tmp_path / "d"
    data.mkdir()
    for name in ps1.missing_files(data):
        (data / name).write_bytes(b"corrupted")
    code = parallax_main(["run", "real", "--data-dir", str(data), "--out", str(tmp_path / "o")])
    assert code == EXIT_CHECK_FAILED
    err = capsys.readouterr().err
    assert "do not match" in err
    assert not (tmp_path / "o").exists()


def test_print_checks_exit_status():
    assert _print_checks([("a", True), ("b", True)]) == EXIT_OK
    assert _print_checks([("a", True), ("b", False)]) == EXIT_CHECK_FAILED


def test_legacy_interface_still_runs(tmp_path):
    from asteroid_detection.cli import main as legacy_main
    from asteroid_detection.synth import generate_synthetic_dataset

    generate_synthetic_dataset(tmp_path / "data", seed=3)
    assert legacy_main(["run", str(tmp_path / "data"), "--out", str(tmp_path / "out"), "--controls", "5"]) == 0
    assert (tmp_path / "out" / "summary.json").exists()
