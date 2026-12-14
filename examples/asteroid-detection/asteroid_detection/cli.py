"""Command-line interface: ``python -m asteroid_detection run`` and ``... synth``."""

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
from .synth import generate_synthetic_dataset
from .validate import Ephemeris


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


def _versions() -> dict[str, str]:
    out = {"python": platform.python_version(), "asteroid_detection": __version__}
    for name in ("numpy", "astropy", "pillow"):
        try:
            out[name] = metadata.version(name)
        except metadata.PackageNotFoundError:
            out[name] = "not installed"
    return out


def cmd_run(args: argparse.Namespace) -> int:
    paths = _collect_inputs(args.input)
    exposures = load_exposures(paths, tai_minus_utc_s=args.tai_utc)
    ephemeris = Ephemeris.from_csv(args.known) if args.known else None
    min_exposures = min(args.min_exposures, len(exposures))
    if min_exposures < args.min_exposures:
        print(f"note: only {len(exposures)} exposures; requiring {min_exposures} per tracklet")
    config = RunConfig(
        detection=DetectionParams(snr_threshold=args.snr, psf_sigma_px=args.psf_sigma),
        link=LinkParams(min_exposures=min_exposures),
        controls=args.controls,
        seed=args.seed,
    )
    synthetic = any(e.object_name.upper().startswith("SYNTHETIC") for e in exposures)
    result = run_pipeline(
        exposures,
        config=config,
        ephemeris=ephemeris,
        known_name=args.known_name,
        synthetic=synthetic,
    )
    out = Path(args.out)
    write_tables(result, out)
    summary = write_summary(
        result, out, versions=_versions(), inputs=[str(p.name) for p in paths]
    )
    if not args.no_images:
        write_images(result, out / "images", gif=not args.no_gif)
    print(f"exposures: {len(exposures)}  detections: {sum(len(e.detections) for e in result.exposures)}")
    print(f"tracklets (>= {min_exposures} exposures): {summary['tracklets']['total']}")
    for label, count in summary["tracklets"]["by_classification"].items():
        print(f"  {label}: {count}")
    for label, count in summary["tracklets"]["by_validation_status"].items():
        print(f"  {label}: {count}")
    if result.control_counts:
        mean = summary["control_runs"]["mean_tracklets"]
        print(f"control runs: {len(result.control_counts)}  mean chance tracklets: {mean:.2f}")
    print(f"outputs written to {out}")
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
    run.add_argument("--controls", type=int, default=1000, help="random-shift control runs (default 1000)")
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
