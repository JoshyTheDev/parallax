# Development log

## 14 December 2026, version 0.1.1 (packaging)
- Packaged the standalone example as `parallax-asteroids`, with one command, `parallax`. Commands: `run synthetic`, `download`, `run real`, `verify synthetic`, `verify real`, `--help` and `--version`. The earlier `python -m asteroid_detection` interface is unchanged.
- The Pan-STARRS1 manifest and the JPL Horizons reference files are now installed with the package. Downloads and outputs go to folders in the current directory, and the installed package is never written to.
- Exit codes: 0 success, 1 a check failed, 2 invalid command line, 3 a required file is missing, 4 the archive could not be reached.
- The scientific code, expectations and results are unchanged. The documented real-data outputs were reproduced from the installed command.
- Added packaging CI jobs for the distributions and for the installed command on Linux, macOS and Windows, and a release-only publishing workflow that uses PyPI trusted publishing. Nothing has been published to PyPI.

## 14 December 2026
- Added a standalone, reproducible detection example that uses four real Pan-STARRS1 cutouts of asteroid 764647. It runs on CPU with NumPy, Astropy and Pillow, uses the warp masks to label diagnostic tracklets, includes 1,000 random-shift controls and 22 tests, and labels its results as known-object recovery or moving-object candidate. Licences: MIT for the example code, CC BY 4.0 for the original documentation (see LICENSING.md).
- Added community guidance on reporting scientific inaccuracies, and automated checks for the example and public Markdown.

## 13 December 2026
- Documented interim corrected-time audit and historical benchmark limitations.

## 12 December 2026
- Published recorded-run demo and potential precovery case for asteroid 764647.

See [validation](docs/validation.md) for evidence and caveats.
