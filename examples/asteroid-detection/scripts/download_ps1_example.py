"""Download and verify the Pan-STARRS1 cutouts used by the 764647 example.

This is a thin wrapper around ``asteroid_detection.ps1``; the installed command
``parallax download`` does the same. By default the files go to ``data/ps1_764647``
in the source checkout.

    python scripts/download_ps1_example.py            # download (if missing) and verify
    python scripts/download_ps1_example.py --check    # verify files already present
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

# Allow running from a source checkout without installing the package.
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from asteroid_detection.ps1 import (  # noqa: E402  (re-exported for existing tests and tools)
    check_metadata,
    download_all,
    pixel_sha256,
    verify_all,
)

__all__ = ["check_metadata", "download_all", "pixel_sha256", "verify_all", "main"]

DATA_DIR = Path(__file__).resolve().parents[1] / "data" / "ps1_764647"


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--check", action="store_true", help="verify existing files only; do not download")
    args = parser.parse_args(argv)
    if args.check:
        problems = verify_all(DATA_DIR)
        for problem in problems:
            print(f"MISMATCH {problem}", file=sys.stderr)
        return 1 if problems else 0
    try:
        download_all(DATA_DIR)
    except (ValueError, OSError) as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
