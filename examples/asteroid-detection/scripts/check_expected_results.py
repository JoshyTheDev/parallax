"""Check a pipeline run against the results documented in README.md.

Usage::

    python scripts/check_expected_results.py synthetic RUN_DIR --truth TRUTH_JSON
    python scripts/check_expected_results.py ps1-764647 RUN_DIR

This is a thin wrapper around ``asteroid_detection.verify``; the installed command
``parallax verify`` runs the same checks. Exits non-zero if any expectation fails.
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

# Allow running from a source checkout without installing the package.
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from asteroid_detection.verify import check_ps1, check_synthetic  # noqa: E402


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
    for name, ok in checks:
        print(f"{'PASS' if ok else 'FAIL'}  {name}")
    passed = sum(1 for _, ok in checks if ok)
    print(f"{passed} of {len(checks)} expectations met")
    return 0 if passed == len(checks) else 1


if __name__ == "__main__":
    sys.exit(main())
