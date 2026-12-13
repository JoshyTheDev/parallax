<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/parallax-wordmark-dark.svg">
    <img alt="Parallax" src="docs/images/parallax-wordmark-light.svg" height="80">
  </picture>
</p>

<p align="center">
  An independent astronomical research project exploring the autonomous detection<br>
  and recovery of solar system objects in archival survey data.
</p>

> [!NOTE]
> **Parallax is an ongoing research project.** This repository hosts the project overview and public demo. The application source code is currently private, with no scheduled release date.

> [!TIP]
> **[Try the Parallax demo](https://joshythedev.github.io/parallax/)**. Explore the real interface with a recorded research run from 12 December 2026: the live research feed, candidate objects, the asteroid 764647 potential precovery case, and the orbit and observation viewers. The demo is read-only and is not connected to the live system.

---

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

### Historical results and timestamp revalidation

Earlier Parallax runs interpreted Pan-STARRS1 DR2 catalogue and warp timestamps in International Atomic Time (TAI) as UTC. The affected epochs were 34 or 35 seconds late, depending on the observation date. This can affect comparisons with predicted positions, asteroid identifications and orbit fits. ZTF and MPC observations already expressed in UTC did not require this correction. See the [MAST timing FAQ](https://outerspace.stsci.edu/pages/viewpage.action?pageId=442401391).

The table records the **historical production snapshot at 10:29 UTC on 12 December 2026**, after the first 32 hours of operation. The classifications and automated checks reflect the original processing.

| Measure | Result |
|---|---:|
| Pan-STARRS1 catalogue field-nights searched | 294 (37.0 square degrees) |
| ZTF image fields searched | 116 (26.2 square degrees) |
| Known asteroids recovered | 600 (662 tracks) |
| Rejected linkages | 10,314 |
| Potential precoveries, automated checks complete | 31 |
| Credible unidentified candidates | 18 |
| Confirmed discoveries | 0 |

The historical potential-precovery count covers the 31 entries that had completed the automated checks. The screenshot also includes three entries still awaiting those checks. The historical unidentified candidates were single-night tracks.

**Corrected-time audit.** The frozen audit identified 946 affected Pan-STARRS1 tracklet records and 3,451 measurement entries, including overlapping records. The interim audit snapshot from 13 December 2026 at 00:18 UTC records 162 identity checks with a resolved disposition, 783 pending and one inconclusive. It also records 32 orbit-consistent potential-precovery refits, of which four could not discriminate against displaced controls. These figures describe separate checks on the audited records. The demo and historical snapshot retain earlier results. No discoveries have been confirmed.

---

### Performance

These historical benchmarks used the original Pan-STARRS1 time interpretation. The ephemeris-based labels and recovery rates await a corrected-time benchmark.

Catalogue-first and image-first searches were compared on the same 11 Pan-STARRS1 field-nights containing 12 reference asteroids.

| Measure | Catalogue-first | Image-first |
|---|---:|---:|
| Median data downloaded per field-night | 1.1 MB | 201 MB |
| Median processing time per field-night | 4.3 s | 179 s |
| Reference asteroids recovered | 6 of 12 | 2 of 12 |

The reported medians correspond to approximately 99.5% less data and 97.6% less processing time for catalogue-first searching. The image-first medians use only the five uncached field-nights, so these are indicative comparisons rather than matched per-field speedups. The small sample and masked image cutouts also limit conclusions about relative detection sensitivity.

On a held-out benchmark of 37 field-nights, the catalogue search recovered 60 of 87 reference asteroids (69%), including 39 of 49 brighter than magnitude 21 (80%).

<details>
<summary><b>Benchmark details</b></summary>

The 77 successfully processed benchmark field-nights were split by sky position into 40 tuning fields and 37 held-out fields. Settings were chosen on the tuning set; the held-out set was evaluated once. Reference asteroids were selected using SkyBoT positions known to within 5 arcseconds and catalogue detections at three or more predicted epochs.

| Held-out set | Recovered |
|---|---:|
| All reference asteroids | 60 of 87 (69%) |
| Brighter than magnitude 21 | 39 of 49 (80%) |
| Magnitude 21 to 22 | 21 of 32 (66%) |
| Fainter than magnitude 22 | 0 of 6 |
| Slow-moving (below 6 arcseconds per hour) | 4 of 9 |

Of the 77 retained tracks, 62 (81%) matched known asteroids. The held-out set required 365 MB of data and 22 minutes of processing. Three additional field-nights failed due to archive timeouts. The sample contains no fast-moving near-Earth objects, so that search profile remains unbenchmarked.

</details>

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

The detection animation and candidate thumbnails use Pan-STARRS1 DR2 warp images obtained from MAST, with position markers added by Parallax. The orbit animation was generated from NASA/JPL Horizons positions. The wordmark uses Inter (SIL Open Font License).
