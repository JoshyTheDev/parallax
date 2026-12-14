# Standalone asteroid detection example

A small, self-contained Python program that finds moving point sources in a short sequence of
FITS exposures and links them into straight-line tracklets. It runs on an ordinary CPU in a few
seconds, needs no paid service, API key or machine-learning model, and does not contain any
part of the private Parallax application.

It is an **example of method**, not a discovery pipeline. The program reports *moving-object
candidates* and, when a reference ephemeris is supplied, *known-object recoveries*. It does not
confirm anything, and nothing it prints is a new asteroid discovery.

The bundled demonstration uses four Pan-STARRS1 DR2 warp exposures of asteroid **764647
(2013 EH178)** from 13 September 2010 UT. The example downloads small cutouts and their warp masks
from MAST. The survey pixels are not stored in this repository (see [DATA.md](DATA.md)).

## What the example does

1. Reads each FITS exposure and its World Coordinate System (WCS) solution. The header time is
   converted from TAI to UTC by subtracting 34 s, the TAI−UTC offset in 2010.
2. Reads the warp mask that sits beside each image. A non-zero mask value marks that pixel as
   affected. (In the archive masks, NaN means no flag.)
3. Detects point sources independently in every exposure: a smooth background, a robust noise
   estimate, a matched Gaussian filter and a signal-to-noise threshold of 5, followed by an iterative
   sub-pixel centroid, flux and elongation for each source.
4. Projects all detections onto one tangent plane using each exposure's WCS, then refines the
   small residual shifts between exposures using the static stars.
5. Removes two kinds of detection that cannot be moving objects: detections around very bright
   stars, and detections that repeat at the same sky position in another exposure (stars).
6. Links detections into straight-line tracklets. Every pair of detections in different exposures
   defines a constant velocity, which is accepted if other exposures contain a detection where it
   predicts one. Each detection belongs to at most one tracklet.
7. Checks every tracklet against the mask. A tracklet with any member inside a flagged region (within
   3 px) is labelled **diagnostic**. It is kept in the output, but it is not used for validated
   measurements. The validated fit uses only the unflagged members.
8. Runs **1,000 control analyses**. In each, every exposure is shifted by a random 20–60 arcsec, which
   destroys real motion, and the linker is run again. The control counts estimate how many tracklets
   chance alignments produce.
9. Optionally compares tracklets with a reference ephemeris, **after** linking, to label known objects.
10. Writes tables, a JSON summary, annotated PNG images and an animated GIF.

Detection and linking never use the ephemeris. For a full description, see [docs/METHOD.md](docs/METHOD.md).
The offset analysis, the T002 check and the control-statistics limits are in
[docs/INVESTIGATION.md](docs/INVESTIGATION.md).

## Install

The example is a Python package named `parallax-asteroids`. It installs one command, `parallax`.
Python 3.12 or 3.13 is required (numpy 2.5.5 has no 3.11 wheels). Linux is the verified platform.

From a checkout of this repository, using any of these:

```bash
pipx install .                 # isolated install, recommended for command-line use
uv tool install .              # the same, with uv
pip install .                  # into the current Python environment or virtual environment
parallax --version
```

Installation puts the package and its pinned dependencies in an isolated or chosen environment. It
writes nothing else. The pinned versions used for the documented outputs are in
[requirements-lock.txt](requirements-lock.txt); `pip install -r requirements.txt` in a virtual
environment reproduces them exactly.

Once the package is published to PyPI, the same commands work with `parallax-asteroids` in place of `.`.
Until then, use a checkout as above.

## Run the real-data demonstration

The Pan-STARRS1 cutouts are not stored in the package. `parallax download` fetches them from the STScI
cutout service (about 8.5 MB, needs internet access) and verifies each file.

```bash
parallax download                 # fetch and verify the 8 cutouts into ./parallax-data/ps1_764647
parallax run real                 # detect and link on those cutouts; outputs to ./parallax-output/real
parallax verify real              # check the files, run the example, and check the documented results
```

`parallax download` checks each file in two ways: the SHA-256 of the pixel data, and the header keywords
that carry scientific meaning (WCS, `MJD-OBS`, `EXPTIME`, filter, observatory position). See
[DATA.md](DATA.md#verification-of-downloaded-files).

Expected console output of `parallax run real` (reproducible; see [Verification](#verification)):

```text
exposures: 4  detections: 123
tracklets (>= 4 exposures): 2
  known-object recovery: 1
  moving-object candidate: 1
  validated: 1
  diagnostic: 1
control runs: 1000  mean chance tracklets: 0.00
outputs written to parallax-output/real
```

Key rows of `parallax-output/real/tracklets.csv`:

| tracklet | classification | validation | exposures | rate (arcsec/h) | PA (°) | fit RMS (arcsec) | mean S/N | separation from reference (arcsec) |
|---|---|---|---|---|---|---|---|---|
| T001 | known-object recovery (764647) | diagnostic: exposure 1 has a mask flag | 4 | 31.54 | 232.4 | 0.048 | 13.7 | 0.35 |
| T001, validated fit only | (same tracklet) | 3 unflagged exposures | 3 | 31.60 | — | 0.025 | — | — |
| T002 | moving-object candidate | validated (no mask flag) | 4 | 16.28 | 277.9 | 0.220 | 7.6 | — |

- **T001** is the known object. It was found without using its position, and it was labelled only
  afterwards. Its first measurement lies in a region flagged by the warp mask, so the four-exposure fit
  is labelled diagnostic. The three unflagged exposures give the same rate (31.60 against 31.54 arcsec/h).
- **T002** is an unconfirmed candidate. It is faint (S/N 5.4–9.2 per exposure) and lies 13 px from the
  top edge of the cutout. Its neighbourhood contains diagonal linear features. See
  [docs/INVESTIGATION.md](docs/INVESTIGATION.md#t002). It is not a confirmed object.
- The 0.35 arcsec separation uses the topocentric reference for the Pan-STARRS1 site. A geocentric reference
  differs by 1.6–2.2 arcsec, which accounts for the bulk of the earlier 1.78 arcsec figure.
  See [docs/INVESTIGATION.md](docs/INVESTIGATION.md#the-separation-from-the-reference).

## Run on synthetic data (no download)

A labelled synthetic dataset with a known answer lets you run the whole pipeline offline:

```bash
parallax run synthetic            # writes ./parallax-output/synthetic (input FITS in input/)
parallax verify synthetic         # the same run, then checks it against the known truth
```

Every synthetic file is labelled `SYNTHETIC TEST DATA - NOT AN ASTRONOMICAL OBSERVATION`, including the
images and the summary. The output reports a single known-object recovery with a rate of 24.99 arcsec/h
against a true 25.0 arcsec/h, and a separation of 0.09 arcsec from the true position. The synthetic run has no mask files, so every
tracklet is validated. Neither synthetic command needs internet access.

## Outputs

| File | Contents |
|---|---|
| `detections.csv` | Every detection in every exposure, with pixel and sky position, S/N, flux, elongation and the reason it was screened out (if any). |
| `tracklets.csv` | One row per tracklet: classification, exposures, mid-time, sky position, rate, position angle, fit RMS, mean S/N, separation from the reference, distance to the frame edge, validation status, flagged exposures and the validated fit. |
| `tracklet_members.csv` | The individual measurement of each tracklet in each exposure. |
| `summary.json` | Inputs, software versions, parameters, registration offsets, counts, validation counts and control-run statistics. |
| `images/*.png`, `images/animation.gif` | Annotated frames and an animation. Diagnostic tracklets are marked. |

Column definitions are in [docs/OUTPUT_FORMAT.md](docs/OUTPUT_FORMAT.md).

## Command-line reference

```text
parallax --version
parallax run synthetic  [--out DIR] [--controls N] [--seed N] [--no-images] [--no-gif]
parallax run real       [--data-dir DIR] [--out DIR] [--controls N] [--seed N] [--no-images] [--no-gif]
parallax download       [--data-dir DIR]
parallax verify synthetic [--out DIR]
parallax verify real    [--data-dir DIR] [--out DIR]
```

Defaults: outputs go to `./parallax-output/...` and downloads to `./parallax-data/ps1_764647`, in the
directory you run the command from. The installed package never writes into its own folder.

Exit codes: `0` success; `1` a check failed, or a file did not match its checksum or metadata; `2` an
invalid command line; `3` a required file is missing (run `parallax download` first); `4` the archive could
not be reached.

The earlier module interface still works, and runs the pipeline on any FITS files:

```text
python -m asteroid_detection run INPUT... --out DIR [--known EPHEMERIS.csv] [--known-name NAME]
    [--snr 5] [--psf-sigma 1.6] [--min-exposures 4] [--controls 1000] [--seed 0] [--tai-utc 34]
    [--no-images] [--no-gif]
```

`INPUT` is a list of FITS files or a directory containing `*.fits`. Files named `mask_<image>` are
read as masks for the image and are not treated as exposures.

`--min-exposures 3` gives more tracklets, but the controls show that chance alignments are common at that
setting. See [docs/INVESTIGATION.md](docs/INVESTIGATION.md#chance-alignment-controls).

## Tests and checks

```bash
python -m pip install -r requirements-dev.txt
python -m pyflakes asteroid_detection tests scripts
python -m pytest -rs
parallax run synthetic
parallax verify synthetic        # or: python scripts/check_expected_results.py synthetic RUN_DIR --truth TRUTH_JSON
```

The suite contains 40 tests. It covers WCS projection, registration, detection accuracy on simulated
sources, linking, screening, time handling, mask flags, the command-line interface and an end-to-end run
on synthetic data with a known answer. When the cutouts are present it also checks the pixel checksums,
the header metadata, the WCS centring, the 764647 recovery and the mask-based validation labels.
Tests that need the downloaded cutouts are skipped when they are missing (`-rs` lists each skip).

The last command checks the synthetic run against the truth it generated. The same checks run on every
pull request to `main` in `.github/workflows/validate-public.yml`, together with Markdown link checking.
They need no network access and no survey data.

**Routine checks and real-data reproduction are different.** The routine checks above are automated
software tests. They confirm that the code runs and that the synthetic answer is recovered. They do not
reproduce the scientific result on the survey data. The full reproduction downloads the four Pan-STARRS1
cutouts and masks, verifies them, runs the six real-data tests and the documented 764647 run, and checks
the counts against the values in this README. It is in `.github/workflows/real-data-reproduction.yml` and
is started by hand from the Actions tab, because it depends on the STScI cutout service being available.
Locally, run `parallax download`, then `parallax verify real`. The equivalent steps in the source tree are
[Run the real-data demonstration](#run-the-real-data-demonstration), followed by
`python scripts/download_ps1_example.py` and `python scripts/check_expected_results.py ps1-764647 RUN_DIR`.

## Validation and limits

- **Known-object recovery:** 764647 is recovered with four exposures, a fit residual of 0.05 arcsec and a
  rate within 2 % of the topocentric reference. The first exposure is excluded from validated measurements.
- **Chance-alignment control (four exposures):** in 1,000 shifted runs on the same data, the linker
  produced no four-exposure tracklets. The rule-of-three 95 % upper bound on the chance rate per run is
  3/1000 = 0.003.
- **Chance-alignment control (three exposures):** 384 of 1,000 shifted runs produced at least one tracklet,
  with a mean of 0.60 per run. The real run at this setting produces eight tracklets, but individual
  three-exposure tracklets cannot be distinguished from chance in this field. See
  [docs/INVESTIGATION.md](docs/INVESTIGATION.md#chance-alignment-controls).
- **Scope:** one 512 × 512 px field and four exposures. Nothing here tests completeness, sensitivity or
  false-negative rates across a survey.
- **Faint targets:** the 764647 source has a per-exposure S/N of 8–18. Fainter moving objects will be missed.
- **Mask use:** the mask flags a tracklet as diagnostic. The mask does not remove pixels from detection.
- **Not handled:** trailed or fast objects, multi-week arcs, orbit fitting, and identification of unknown
  objects against catalogues.
- **Shape cuts:** elongated detections (trails, streaks) are removed only by a simple elongation test.
  Streak fragments can still produce candidates.

A detection is not a measurement of an orbit. Before any astrometry is reported to the Minor Planet
Center, a human must check the images, the photometry and the identification.

## Verification

Results recorded for this version (Python 3.13, numpy 2.5.5, astropy 8.0.3, Pillow 13.0.0):

- `python -m pytest` with the cutouts present: 39 passed, 1 skipped (the installed-package test runs only in
  the CI install job). Without the cutouts: 33 passed, 7 skipped.
- `python -m pyflakes asteroid_detection tests scripts`: no warnings.
- Real-data run: as shown above.
- The downloaded cutouts and masks match the pixel SHA-256 values and the header metadata in
  [asteroid_detection/resources/ps1_764647/manifest.json](asteroid_detection/resources/ps1_764647/manifest.json).

## Attribution and licence

- Pan-STARRS1 DR2 data are obtained from MAST, Space Telescope Science Institute. See [DATA.md](DATA.md)
  for the required acknowledgement and citation.
- The reference ephemeris is from NASA/JPL Horizons. See the header of
  [asteroid_detection/resources/reference/horizons_764647_pan-starrs1_F51.csv](asteroid_detection/resources/reference/horizons_764647_pan-starrs1_F51.csv).
- **Licence.** The code in this directory is released under the MIT licence ([LICENSE](LICENSE)). The
  documentation is released under CC BY 4.0. Third-party data keep their own terms. The full scope is in
  [LICENSING.md](LICENSING.md).

This example is an independent hobby research project. It is not affiliated with the Pan-STARRS team,
MAST, JPL or the Minor Planet Center.
