"""Command-line interfaces.

``parallax`` is the installed command. It runs the synthetic and real-data examples, downloads
the Pan-STARRS1 cutouts and verifies results. Run ``parallax --help`` for the commands.

``python -m asteroid_detection`` is the earlier interface, kept for existing scripts. It runs
the pipeline on arbitrary FITS files (``run``) and writes a synthetic dataset (``synth``).

Both interfaces write only to the directories given on the command line or the defaults in the
current working directory. Nothing is written into the installed package.
"""

from __future__ import annotations

import argparse
import platform
import sys
from importlib import metadata
from pathlib import Path

from . import __version__
from .detect import DetectionParams
from .exposures import DEFAULT_TAI_MINUS_UTC_S, load_exposures
from .link import LinkParams
from .outputs import write_images, write_summary, write_tables
from .pipeline import RunConfig, run_pipeline
from .ps1 import DownloadError, download_all, load_manifest, missing_files, print_error, verify_all
from .resources import REFERENCE_TOPOCENTRIC
from .synth import generate_synthetic_dataset
from .validate import Ephemeris
from .verify import check_ps1, check_synthetic

# Exit codes for ``parallax``. They are part of the interface; scripts may rely on them.
EXIT_OK = 0
EXIT_CHECK_FAILED = 1  # a verification failed, or a file failed its checksum or metadata check
EXIT_USAGE = 2  # invalid command line (argparse)
EXIT_MISSING_DATA = 3  # a required file is missing; run ``parallax download`` first
EXIT_NETWORK = 4  # the archive could not be reached

DEFAULT_OUTPUT = Path("parallax-output")
DEFAULT_DATA = Path("parallax-data") / "ps1_764647"
PS1_KNOWN_NAME = "764647 (2013 EH178)"
SYNTHETIC_KNOWN_NAME = "SYNTHETIC source"
DEFAULT_CONTROLS = 1000


# --------------------------------------------------------------------------------------
# Shared analysis
# --------------------------------------------------------------------------------------

def _versions() -> dict[str, str]:
    out = {"python": platform.python_version(), "asteroid_detection": __version__}
    for name in ("numpy", "astropy", "pillow"):
        try:
            out[name] = metadata.version(name)
        except metadata.PackageNotFoundError:
            out[name] = "not installed"
    return out


def _analyse(
    paths: list[Path],
    out: Path,
    *,
    known: Path | None = None,
    known_name: str = "",
    snr: float = 5.0,
    psf_sigma: float = 1.6,
    min_exposures: int = 4,
    controls: int = DEFAULT_CONTROLS,
    seed: int = 0,
    tai_utc: float = DEFAULT_TAI_MINUS_UTC_S,
    images: bool = True,
    gif: bool = True,
) -> dict:
    """Run the pipeline on ``paths`` and write the outputs to ``out``. Returns the summary."""
    exposures = load_exposures(paths, tai_minus_utc_s=tai_utc)
    ephemeris = Ephemeris.from_csv(known) if known else None
    min_exp = min(min_exposures, len(exposures))
    if min_exp < min_exposures:
        print(f"note: only {len(exposures)} exposures; requiring {min_exp} per tracklet")
    config = RunConfig(
        detection=DetectionParams(snr_threshold=snr, psf_sigma_px=psf_sigma),
        link=LinkParams(min_exposures=min_exp),
        controls=controls,
        seed=seed,
    )
    synthetic = any(e.object_name.upper().startswith("SYNTHETIC") for e in exposures)
    result = run_pipeline(
        exposures,
        config=config,
        ephemeris=ephemeris,
        known_name=known_name,
        synthetic=synthetic,
    )
    write_tables(result, out)
    summary = write_summary(result, out, versions=_versions(), inputs=[p.name for p in paths])
    if images:
        write_images(result, out / "images", gif=gif)
    print(f"exposures: {len(exposures)}  detections: {sum(len(e.detections) for e in result.exposures)}")
    print(f"tracklets (>= {min_exp} exposures): {summary['tracklets']['total']}")
    for label, count in summary["tracklets"]["by_classification"].items():
        print(f"  {label}: {count}")
    for label, count in summary["tracklets"]["by_validation_status"].items():
        print(f"  {label}: {count}")
    if result.control_counts:
        mean = summary["control_runs"]["mean_tracklets"]
        print(f"control runs: {len(result.control_counts)}  mean chance tracklets: {mean:.2f}")
    print(f"outputs written to {out}")
    return summary


def _print_checks(checks: list[tuple[str, bool]]) -> int:
    for name, ok in checks:
        print(f"{'PASS' if ok else 'FAIL'}  {name}")
    passed = sum(1 for _, ok in checks if ok)
    print(f"{passed} of {len(checks)} expectations met")
    return EXIT_OK if passed == len(checks) else EXIT_CHECK_FAILED


# --------------------------------------------------------------------------------------
# parallax commands
# --------------------------------------------------------------------------------------

def _progress(received: int, total: int | None) -> None:
    """Show download progress on an interactive terminal. Non-interactive output stays quiet."""
    if not sys.stderr.isatty():
        return
    if total:
        sys.stderr.write(f"\r  {received / 1e6:6.2f} of {total / 1e6:.2f} MB")
    else:
        sys.stderr.write(f"\r  {received / 1e6:6.2f} MB")
    sys.stderr.flush()
    if total and received >= total:
        sys.stderr.write("\n")


def _synthetic_inputs(out: Path) -> tuple[list[Path], Path]:
    """Write the synthetic dataset to ``out/input`` and return its exposures and truth file."""
    inp = out / "input"
    truth = generate_synthetic_dataset(inp)
    print(f"wrote {len(truth['moving_source']['exposures'])} synthetic exposures to {inp}")
    print(truth["label"])
    paths = sorted(inp.glob("synthetic_*.fits"))
    return paths, inp / "truth_ephemeris.csv"


def _real_inputs(data_dir: Path) -> list[Path] | int:
    """Return the exposure files, or an exit code if the data is missing or fails verification."""
    manifest = load_manifest()
    total = 2 * len(manifest["exposures"])
    missing = missing_files(data_dir, manifest)
    if missing:
        print_error(
            f"the Pan-STARRS1 cutouts are incomplete in {data_dir} ({len(missing)} of {total} files "
            "missing). Run 'parallax download' first; it needs internet access."
        )
        return EXIT_MISSING_DATA
    problems = verify_all(data_dir)
    if problems:
        print_error("some downloaded files do not match the expected checksums or metadata:")
        for problem in problems:
            print(f"  {problem}", file=sys.stderr)
        print("Delete the listed files and run 'parallax download' again.", file=sys.stderr)
        return EXIT_CHECK_FAILED
    manifest = load_manifest()
    return [data_dir / item["local_name"] for item in manifest["exposures"]]


def cmd_run_synthetic(args: argparse.Namespace) -> int:
    out = Path(args.out)
    paths, truth_eph = _synthetic_inputs(out)
    _analyse(
        paths, out, known=truth_eph, known_name=SYNTHETIC_KNOWN_NAME,
        controls=args.controls, seed=args.seed, images=not args.no_images, gif=not args.no_gif,
    )
    return EXIT_OK


def cmd_run_real(args: argparse.Namespace) -> int:
    data_dir = Path(args.data_dir)
    inputs = _real_inputs(data_dir)
    if isinstance(inputs, int):
        return inputs
    _analyse(
        inputs, Path(args.out), known=REFERENCE_TOPOCENTRIC, known_name=PS1_KNOWN_NAME,
        controls=args.controls, seed=args.seed, images=not args.no_images, gif=not args.no_gif,
    )
    return EXIT_OK


def cmd_download(args: argparse.Namespace) -> int:
    data_dir = Path(args.data_dir)
    print(f"downloading the Pan-STARRS1 cutouts to {data_dir} (about 8.5 MB, needs internet access)")
    try:
        download_all(data_dir, log=lambda m: print(m, flush=True), progress=_progress)
    except DownloadError as exc:
        print_error(
            f"could not reach the STScI cutout service ({exc}). Check your internet connection and "
            "try again later. The synthetic example does not need it."
        )
        return EXIT_NETWORK
    except ValueError as exc:
        print_error(f"{exc}. Delete the file if it is still present, then run 'parallax download' again.")
        return EXIT_CHECK_FAILED
    print(f"all files verified in {data_dir}")
    return EXIT_OK


def cmd_verify_synthetic(args: argparse.Namespace) -> int:
    out = Path(args.out)
    paths, truth_eph = _synthetic_inputs(out)
    _analyse(paths, out, known=truth_eph, known_name=SYNTHETIC_KNOWN_NAME, controls=DEFAULT_CONTROLS)
    truth = out / "input" / "truth.json"
    return _print_checks(check_synthetic(out, truth))


def cmd_verify_real(args: argparse.Namespace) -> int:
    data_dir = Path(args.data_dir)
    inputs = _real_inputs(data_dir)
    if isinstance(inputs, int):
        return inputs
    out = Path(args.out)
    _analyse(inputs, out, known=REFERENCE_TOPOCENTRIC, known_name=PS1_KNOWN_NAME, controls=DEFAULT_CONTROLS)
    return _print_checks(check_ps1(out))


def _add_output_options(parser: argparse.ArgumentParser, default: Path) -> None:
    parser.add_argument("--out", default=str(default), help=f"output directory (default: {default})")
    parser.add_argument("--controls", type=int, default=DEFAULT_CONTROLS,
                        help=f"random-shift control runs (default: {DEFAULT_CONTROLS})")
    parser.add_argument("--seed", type=int, default=0, help="random seed for the control runs (default: 0)")
    parser.add_argument("--no-images", action="store_true", help="skip the annotated PNG images")
    parser.add_argument("--no-gif", action="store_true", help="skip the animated GIF")


EPILOG = """\
exit codes:
  0  success
  1  a check failed, or a file did not match its checksum or metadata
  2  invalid command line
  3  a required file is missing (run 'parallax download' first)
  4  the archive could not be reached

examples:
  parallax run synthetic                     offline; no download needed
  parallax download                          fetch the Pan-STARRS1 cutouts (needs internet)
  parallax run real                          detect and link on the downloaded cutouts
  parallax verify synthetic                  run the synthetic example and check the known answer
  parallax verify real                       check the downloaded files, run, and check the results

Outputs go to ./parallax-output by default; downloads go to ./parallax-data. Use --out and
--data-dir to choose other folders.
"""


def build_parallax_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="parallax",
        description=(
            "Standalone asteroid detection example. Runs on archival telescope images, "
            "independently of the private Parallax production pipeline. Results are experimental: "
            "a moving-object candidate is unconfirmed and is not a discovery."
        ),
        epilog=EPILOG,
        formatter_class=argparse.RawDescriptionHelpFormatter,
    )
    parser.add_argument("--version", action="version", version=f"parallax-asteroids {__version__}")
    sub = parser.add_subparsers(dest="command", metavar="COMMAND", required=True)

    run = sub.add_parser("run", help="run the example on synthetic or real data",
                         formatter_class=argparse.RawDescriptionHelpFormatter)
    run_sub = run.add_subparsers(dest="target", metavar="TARGET", required=True)
    run_syn = run_sub.add_parser("synthetic", help="generate and analyse the labelled synthetic dataset (offline)")
    _add_output_options(run_syn, DEFAULT_OUTPUT / "synthetic")
    run_syn.set_defaults(func=cmd_run_synthetic)
    run_real = run_sub.add_parser("real", help="analyse the downloaded Pan-STARRS1 cutouts of 764647")
    run_real.add_argument("--data-dir", default=str(DEFAULT_DATA), help=f"cutout folder (default: {DEFAULT_DATA})")
    _add_output_options(run_real, DEFAULT_OUTPUT / "real")
    run_real.set_defaults(func=cmd_run_real)

    download = sub.add_parser("download", help="download and verify the Pan-STARRS1 cutouts (needs internet)")
    download.add_argument("--data-dir", default=str(DEFAULT_DATA), help=f"download folder (default: {DEFAULT_DATA})")
    download.set_defaults(func=cmd_download)

    verify = sub.add_parser("verify", help="run an example and check its results against the documented values")
    verify_sub = verify.add_subparsers(dest="target", metavar="TARGET", required=True)
    v_syn = verify_sub.add_parser("synthetic", help="run the synthetic example and check the known answer (offline)")
    v_syn.add_argument("--out", default=str(DEFAULT_OUTPUT / "verify-synthetic"), help="output directory")
    v_syn.set_defaults(func=cmd_verify_synthetic)
    v_real = verify_sub.add_parser("real", help="check the downloaded files, run the example and check the results")
    v_real.add_argument("--data-dir", default=str(DEFAULT_DATA), help=f"cutout folder (default: {DEFAULT_DATA})")
    v_real.add_argument("--out", default=str(DEFAULT_OUTPUT / "verify-real"), help="output directory")
    v_real.set_defaults(func=cmd_verify_real)
    return parser


def parallax_main(argv: list[str] | None = None) -> int:
    args = build_parallax_parser().parse_args(argv)
    try:
        return args.func(args)
    except KeyboardInterrupt:
        print_error("interrupted")
        return 130


# --------------------------------------------------------------------------------------
# Earlier interface: python -m asteroid_detection
# --------------------------------------------------------------------------------------

def _collect_inputs(items: list[str]) -> list[Path]:
    paths: list[Path] = []
    for item in items:
        p = Path(item)
        if p.is_dir():
            # Warp masks sit beside their images as mask_<name>.fits; they are not exposures.
            paths.extend(q for q in sorted(p.glob("*.fits")) if not q.name.startswith("mask_"))
        else:
            paths.append(p)
    if len(paths) < 2:
        raise SystemExit("error: provide at least two FITS exposures")
    return paths


def cmd_run(args: argparse.Namespace) -> int:
    paths = _collect_inputs(args.input)
    _analyse(
        paths, Path(args.out), known=Path(args.known) if args.known else None, known_name=args.known_name,
        snr=args.snr, psf_sigma=args.psf_sigma, min_exposures=args.min_exposures,
        controls=args.controls, seed=args.seed, tai_utc=args.tai_utc,
        images=not args.no_images, gif=not args.no_gif,
    )
    return 0


def cmd_synth(args: argparse.Namespace) -> int:
    truth = generate_synthetic_dataset(args.out, seed=args.seed)
    print(f"wrote {len(truth['moving_source']['exposures'])} synthetic exposures to {args.out}")
    print(truth["label"])
    return 0


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog="asteroid_detection", description=__doc__)
    sub = parser.add_subparsers(dest="command", required=True)

    run = sub.add_parser("run", help="detect and link moving sources in FITS exposures")
    run.add_argument("input", nargs="+", help="FITS files, or a directory containing *.fits")
    run.add_argument("--out", required=True, help="output directory")
    run.add_argument("--known", help="optional reference ephemeris CSV (utc_iso, ra_deg, dec_deg)")
    run.add_argument("--known-name", default="", help="name for the reference object")
    run.add_argument("--snr", type=float, default=5.0, help="detection threshold (default 5)")
    run.add_argument("--psf-sigma", type=float, default=1.6, help="PSF Gaussian sigma in pixels")
    run.add_argument("--min-exposures", type=int, default=4,
                     help="exposures required per tracklet (default 4; 3 gives more, chance-prone candidates)")
    run.add_argument("--controls", type=int, default=DEFAULT_CONTROLS,
                     help=f"random-shift control runs (default {DEFAULT_CONTROLS})")
    run.add_argument("--seed", type=int, default=0, help="random seed for control runs")
    run.add_argument("--tai-utc", type=float, default=DEFAULT_TAI_MINUS_UTC_S,
                     help="TAI minus UTC in seconds for MJD-OBS (default 34)")
    run.add_argument("--no-images", action="store_true", help="skip annotated PNG images")
    run.add_argument("--no-gif", action="store_true", help="skip the animated GIF")
    run.set_defaults(func=cmd_run)

    synth = sub.add_parser("synth", help="write a SYNTHETIC test dataset (not astronomical data)")
    synth.add_argument("--out", required=True)
    synth.add_argument("--seed", type=int, default=1)
    synth.set_defaults(func=cmd_synth)
    return parser


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    return args.func(args)


if __name__ == "__main__":
    sys.exit(main())
