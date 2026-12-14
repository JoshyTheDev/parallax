# Standalone asteroid detection example

A small, self-contained Python program that finds moving point sources in a short sequence of
FITS exposures and links them into straight-line tracklets. It runs on an ordinary CPU in a few
seconds, needs no paid service, API key or machine-learning model, and does not contain any
part of the private Parallax application.

It is an **example of method**, not a discovery pipeline. The program reports *moving-object
candidates* and, when a reference ephemeris is supplied, *known-object recoveries*. It does not
confirm anything, and nothing it prints is a new asteroid discovery.

The bundled demonstration uses four real Pan-STARRS1 DR2 warp exposures of asteroid **764647
(2013 EH178)** from 13 September 2010 UT. The example downloads them from MAST; the survey pixels
are not stored in this repository (see [DATA.md](DATA.md)).

![Four Pan-STARRS1 exposures with detections from the example. Gold marks the known-object recovery, blue a moving-object candidate.](docs/images/764647-example-output.gif)

## What the example does

1. Reads each FITS exposure and its World Coordinate System (WCS) solution. The header time is
   converted from TAI to UTC by subtracting 34 s, the TAI−UTC offset in 2010.
2. Detects point sources independently in every exposure: a smooth background, a robust noise
   estimate, a matched Gaussian filter and a signal-to-noise threshold of 5, followed by a
   sub-pixel centroid, flux and elongation for each source.
3. Projects all detections onto one tangent plane using each exposure's WCS, then refines the
   small residual shifts between exposures using the static stars.
4. Removes two kinds of detection that cannot be moving objects: detections around very bright
   stars, and detections that repeat at the same sky position in another exposure (stars).
5. Links detections into straight-line tracklets. Every pair of detections in different exposures
   defines a constant velocity, which is accepted if other exposures contain a detection where it
   predicts one. Each detection belongs to at most one tracklet.
6. Runs **50 control analyses**. In each, every exposure is shifted by a random 20–60 arcsec, which
   destroys real motion, and the linker is run again. The control counts estimate how many tracklets
   chance alignments produce.
7. Optionally compares tracklets with a reference ephemeris, **after** linking, to label known objects.
8. Writes tables, a JSON summary, annotated PNG images and an animated GIF.

Detection and linking never use the ephemeris. For a full description, see [docs/METHOD.md](docs/METHOD.md).

## Install

Requires Python 3.11 or newer. Tested with Python 3.13.5 on Linux.

```bash
cd examples/asteroid-detection
python3 -m venv .venv
. .venv/bin/activate                      # Windows: .venv\Scripts\activate
pip install -r requirements.txt           # numpy 2.5.5, astropy 8.0.3, pillow 13.0.0
```

For the tests as well: `pip install -r requirements-dev.txt`. The full set of versions used in testing is in
[requirements-lock.txt](requirements-lock.txt).

## Run the real-data demonstration

```bash
python scripts/download_ps1_example.py          # fetches four small cutouts (about 4 MB) and verifies SHA-256
python -m asteroid_detection run data/ps1_764647 \
    --out outputs/ps1_764647 \
    --known data/reference/horizons_764647.csv \
    --known-name "764647 (2013 EH178)"
```

Expected console output (the numbers are reproducible; see [the verification notes](#verification)):

```text
exposures: 4  detections: 123
tracklets (>= 4 exposures): 2
  known-object recovery: 1
  moving-object candidate: 1
control runs: 50  mean chance tracklets: 0.00
outputs written to outputs/ps1_764647
```

Key rows of `outputs/ps1_764647/tracklets.csv`:

| tracklet | classification | exposures | rate (arcsec/h) | position angle (°) | fit RMS (arcsec) | mean S/N | separation from reference (arcsec) |
|---|---|---|---|---|---|---|---|
| T001 | known-object recovery (764647) | 4 | 31.54 | 232.4 | 0.048 | 13.7 | 1.78 |
| T002 | moving-object candidate | 4 | 16.28 | 277.9 | 0.220 | 7.6 | — |

T002 lies 13 pixels from the edge of its cutout. It has not been inspected in detail and is not a
confirmed object. The 764647 result is a known-object recovery: the track was found without using its
position, and it was labelled only afterwards.

The 1.78 arcsec separation is much larger than the 0.05 arcsec fit residual. It suggests a systematic
difference between the archive astrometry and the reference ephemeris at that epoch. The source of that
difference has not been investigated here.

## Run on synthetic data (no download)

A labelled synthetic dataset with a known answer lets you run the whole pipeline offline:

```bash
python -m asteroid_detection synth --out outputs/synthetic
python -m asteroid_detection run outputs/synthetic --out outputs/synthetic_run \
    --known outputs/synthetic/truth_ephemeris.csv --known-name "SYNTHETIC source"
```

Every synthetic file is labelled `SYNTHETIC TEST DATA - NOT AN ASTRONOMICAL OBSERVATION`, including the
images and the summary. The output reports a single known-object recovery with a rate of 24.99 arcsec/h
against a true 25.0, and a separation of about 0.1 arcsec.

## Outputs

| File | Contents |
|---|---|
| `detections.csv` | Every detection in every exposure, with pixel and sky position, S/N, flux, elongation and the reason it was screened out (if any). |
| `tracklets.csv` | One row per tracklet: classification, exposures, mid-time, sky position, rate, position angle, fit RMS, mean S/N, distance from the reference ephemeris and distance to the frame edge. |
| `tracklet_members.csv` | The individual measurement of each tracklet in each exposure. |
| `summary.json` | Inputs, software versions, parameters, registration offsets, counts and the control-run statistics. |
| `images/*.png`, `images/animation.gif` | Annotated frames and an animation. |

Column definitions are in [docs/OUTPUT_FORMAT.md](docs/OUTPUT_FORMAT.md).

## Command-line options

```text
python -m asteroid_detection run INPUT... --out DIR
    [--known EPHEMERIS.csv] [--known-name NAME]
    [--snr 5] [--psf-sigma 1.6] [--min-exposures 4]
    [--controls 50] [--seed 0] [--tai-utc 34] [--no-images] [--no-gif]
```

`INPUT` is a list of FITS files or a directory containing `*.fits`. `--min-exposures 3` gives more
tracklets, but the controls show that a few of them are chance alignments (about 0.5 per field in the
764647 run). Use it only with that caveat.

## Tests

```bash
python -m pytest
```

The suite contains 18 tests and runs in about two seconds. It covers WCS projection, registration,
detection accuracy on simulated sources, linking, screening, time handling, an end-to-end run on
synthetic data with a known answer, the command-line interface, and the 764647 recovery when the
cutouts are present. Tests that need the downloaded cutouts are skipped when they are missing.

## Validation and limits

- **Known-object recovery:** 764647 is recovered with four exposures, a fit residual of 0.05 arcsec and a
  rate within 2 % of the reference.
- **Chance-alignment control:** in 50 shifted runs on the same data, the linker produced no four-exposure
  tracklets. For three exposures, the control averages 0.46 tracklets per field, which is why four is the default.
- **Scope:** one 512 × 512 px field and four exposures. Nothing here tests completeness, sensitivity or
  false-negative rates across a survey.
- **Faint targets:** the 764647 source has a per-exposure S/N of 8–18. Fainter moving objects will be missed.
- **Not handled:** trailed or fast objects, detector masks (the warp mask files are not used),
  multi-week arcs, orbit fitting, and identification of unknown objects against catalogues.
- **Shape cuts:** elongated detections (trails, streaks) are removed only by a simple elongation
  test. Streak fragments can still produce candidates, as the T002 example illustrates.

A detection is not a measurement of an orbit. Before any astrometry is reported to the Minor Planet
Center, a human must check the images, the photometry and the identification.

## Verification

Results recorded for this version (Python 3.13.5, numpy 2.5.5, astropy 8.0.3, Pillow 13.0.0):

- `python -m pytest`: 18 passed.
- Real-data run: as shown above; the control count was 0 of 50 runs for four-exposure tracklets.
- The downloaded cutouts match the SHA-256 values in [data/ps1_764647/manifest.json](data/ps1_764647/manifest.json).

## Attribution and licence

- Pan-STARRS1 DR2 data are obtained from MAST, Space Telescope Science Institute. See [DATA.md](DATA.md)
  for the required acknowledgement, DOI and terms.
- The reference ephemeris is from NASA/JPL Horizons. See the header of
  [data/reference/horizons_764647.csv](data/reference/horizons_764647.csv).
- **Licence: not yet granted.** The repository owner has not yet decided the reuse terms for this
  example. Until they do, the code, documentation and images here have no licence beyond what GitHub
  allows for viewing. See [DATA.md](DATA.md#licensing-status).

This example is an independent hobby research project. It is not affiliated with the Pan-STARRS team,
MAST, JPL or the Minor Planet Center.
