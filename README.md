<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/parallax-wordmark-dark.svg">
    <img alt="Parallax" src="docs/images/parallax-wordmark-light.svg" height="80">
  </picture>
</p>

<p align="center">
  Autonomous asteroid detection and recovery from archival telescope imagery.
</p>

<p align="center">
  <a href="https://github.com/JoshyTheDev/parallax/actions/workflows/validate-public.yml"><img alt="Validate public code and documentation" src="https://github.com/JoshyTheDev/parallax/actions/workflows/validate-public.yml/badge.svg?branch=main"></a>
</p>

> [!NOTE]
> **Parallax is an ongoing research project.** This repository hosts the project overview and public demo. The application source code is currently private, with no scheduled release date.

> [!TIP]
> **[Try the Parallax demo](https://joshythedev.github.io/parallax/)**. Explore the real interface with a recorded research run from 12 December 2026: the live research feed, candidate objects, the asteroid 764647 potential precovery case, and the orbit and observation viewers. The demo is read-only and is not connected to the live system.

---

[Standalone example](examples/asteroid-detection/README.md) · [Discussions](https://github.com/JoshyTheDev/parallax/discussions) · [Roadmap](ROADMAP.md) · [Development log](CHANGELOG.md) · [Feedback](CONTRIBUTING.md) · [Validation](docs/validation.md) · [Benchmarks](docs/benchmarks.md)

### What Parallax can do
<p align="center">
  <img src="docs/images/asteroid.gif" alt="Four Pan-STARRS1 exposures of asteroid 764647 from 13 September 2010, with the first marked as excluded" width="43.5%">
  <img src="docs/images/764647-orbit.gif" alt="One orbit of asteroid 764647 around the Sun, with the orbits of Earth and Mars" width="50%">
</p>

**Asteroid 764647 (2013 EH178)** appears in four Pan-STARRS1 exposures from 13 September 2010. The timing audit retained **three observations** and excluded the first exposure because a detector mask flag crosses the source footprint. The animation shows that frame for context and marks it as excluded. The three retained observations precede the earliest public Minor Planet Center (MPC) record by about two and a half years. They support a **potential precovery** of a known asteroid.

<details>
<summary><b>About this observation</b></summary>

The four exposures span about 52 minutes. The gold circle marks the position in the current frame and grey circles mark positions in the other frames. The first exposure remains diagnostic only.

- The three retained positions were independently remeasured against Gaia reference stars.
- The orbital checks used corrected UTC epochs, 34 seconds earlier than the original Pan-STARRS1 TAI values for this night. A fit to the 91 public MPC observations predicts the withheld 2010 positions. JPL Horizons also agrees at the corrected epochs.
- A joint fit retains all 91 MPC observations and the three new measurements, with residuals of about 0.03–0.07 arcseconds for the retained 2010 positions.

The orbit animation shows the known orbit from NASA/JPL Horizons and marks the two observation dates. The case awaits external scientific review. The observations have not been submitted to the MPC.

</details>

---

### Try it yourself: standalone detection example

**[examples/asteroid-detection](examples/asteroid-detection/README.md)** is a small Python program that runs on an ordinary computer in seconds. It detects point sources independently in four real Pan-STARRS1 exposures of asteroid 764647, links them into a straight-line tracklet and labels the result against a reference ephemeris. It needs no paid service, API key or AI model, and it contains no part of the private Parallax application.

```bash
cd examples/asteroid-detection
pip install -r requirements.txt
python scripts/download_ps1_example.py
python -m asteroid_detection run data/ps1_764647 --out outputs/ps1_764647 \
    --known data/reference/horizons_764647_pan-starrs1_F51.csv --known-name "764647 (2013 EH178)"
```

The example recovers the known object within 0.4 arcseconds of its topocentric reference position, with a fit residual of 0.05 arcseconds across four exposures. The first exposure is flagged by a detector-mask bit and is reported as diagnostic only. The example also reports one unconfirmed candidate. Neither result is a new discovery. The example does not publish its animation, because the redistribution terms for the Pan-STARRS1 images were not verified. The [example README](examples/asteroid-detection/README.md) describes the method, its limits and the control experiment that estimates chance alignments.

---

### Overview

Large sky surveys repeatedly photograph the sky. Their archives may contain moving objects that were never linked together, as well as earlier observations of subsequently discovered asteroids. Parallax searches these archives continuously and without supervision.

It links moving detections across exposures, checks the original images, identifies known objects and preserves the evidence behind each result. Detection uses explicit geometric and statistical tests rather than machine learning. The current standalone production installation runs within one CPU core and 1 GB of memory.

---

### Capabilities

- Catalogue-first searches of Pan-STARRS1 DR2 and image-based searches of ZTF and Pan-STARRS1.
- Separate search profiles for main-belt asteroids, fast near-Earth objects and slow, distant objects.
- Statistical estimates of chance alignments and confirmation using original exposures.
- Known-object identification through SkyBoT and JPL Horizons, including poorly constrained orbits.
- Historical precovery searches, orbital refits and negative controls.
- Distributed processing across multiple machines, implemented but not yet commissioned for production.

---

### How it works

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/parallax-pipeline-dark.svg">
    <img alt="Parallax detection and validation pipeline" src="docs/images/parallax-pipeline-light.svg" width="100%">
  </picture>
</p>

<p align="center">
  <img src="docs/images/science-panel.png" alt="Historical Parallax Science interface with pre-audit search statistics and candidate classifications" width="100%">
</p>
<p align="center"><sub>Historical Science interface from 12 December 2026, before the Pan-STARRS1 timing correction. The screenshot preserves the original counts, classifications and time labels.</sub></p>

---

### Research status

Historical Pan-STARRS1 results are undergoing revalidation after a TAI-to-UTC timing correction. No discoveries have been confirmed. See the [full historical results and timing audit](docs/validation.md).

---

### Performance

The standalone production installation runs within one CPU core and 1 GB of memory. Historical detection benchmarks require corrected-time revalidation; see [benchmark results and limitations](docs/benchmarks.md).

---

### Limitations

- Unidentified candidates are single-night tracks and remain unconfirmed.
- Potential precoveries have not been submitted to or accepted by the MPC. Orbit consistency alone does not establish a precovery.
- Case-level astrometry and scientific review remain necessary before reporting potential precoveries.
- Search completeness has not been established beyond the benchmark described above.
- Production runs on one machine. Distributed operation has passed controlled tests but is not yet commissioned.

---

### Data sources and acknowledgements

- **Pan-STARRS1 DR2:** catalogue and warp images from the Mikulski Archive for Space Telescopes (MAST), Space Telescope Science Institute ([DOI](https://doi.org/10.17909/s0zg-jx37); [full PS1 acknowledgement](https://outerspace.stsci.edu/display/PANSTARRS/Pan-STARRS1+data+archive+home+page)).
- **Zwicky Transient Facility:** Samuel Oschin 48-inch Telescope at Palomar Observatory, via NASA/IPAC IRSA.
- **SkyBoT:** IMCCE / LTE (Observatoire de Paris), for known solar system object identification.
- **NASA/JPL Solar System Dynamics:** Horizons ephemerides and the Small-Body Database.
- **IAU Minor Planet Center:** published observations, used for comparison only.
- **Find_Orb:** Bill Gray (Project Pluto), with the JPL DE430 planetary ephemeris.

The detection animation and candidate thumbnails use Pan-STARRS1 DR2 warp images obtained from MAST, with position markers added by Parallax. The orbit animation was generated from NASA/JPL Horizons positions. The standalone example downloads its own small set of the same Pan-STARRS1 cutouts and its own JPL Horizons reference ephemeris; see [examples/asteroid-detection/DATA.md](examples/asteroid-detection/DATA.md). The wordmark uses Inter (SIL Open Font License). Licensing for the code, documentation and images is set out in [LICENSING.md](LICENSING.md).

---

### Get involved

- Questions, ideas and results from the example are welcome in [Discussions](https://github.com/JoshyTheDev/parallax/discussions).
- Scientific corrections and reproducibility problems: see [how to report them](CONTRIBUTING.md#reporting-a-scientific-inaccuracy).
- If Parallax or the example is interesting to you, a star on GitHub helps other people find it.
