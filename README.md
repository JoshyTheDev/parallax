<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/parallax-wordmark-dark.svg">
    <img alt="Parallax" src="docs/images/parallax-wordmark-light.svg" height="80">
  </picture>
</p>

<p align="center">
  An independent astronomical research project focused on detecting moving solar system objects<br>
  and recovering historical asteroid observations through autonomous archival searches.
</p>

> [!NOTE]
> Parallax is an ongoing research project. Results are preliminary and have not been independently validated or peer reviewed. Source code release is pending a security and licensing review.

---

### Featured observation
<p align="center">
  <img src="docs/images/asteroid.gif" alt="Asteroid 764647 moving across four Pan-STARRS1 exposures taken on 13 September 2010" width="43.5%">
  <img src="docs/images/764647-orbit.gif" alt="One orbit of asteroid 764647 around the Sun, with the orbits of Earth and Mars" width="50%">
</p>

**Asteroid 764647 (2013 EH178)**, recovered by Parallax in four Pan-STARRS1 exposures from 13 September 2010 (left). The right-hand panel shows its orbit, drawn from NASA/JPL Horizons. The detections predate the earliest observation held by the Minor Planet Center (MPC) by approximately two and a half years. They represent a **potential precovery**, pending independent validation and submission.

<details>
<summary><b>About this observation</b></summary>

The exposures span 52 minutes. The gold circle marks the measured position in the current frame; grey circles mark positions in the other frames. Three complementary checks support the potential precovery:

- The positions agree with the JPL prediction at all four epochs.
- The source is present in the original pixels, with signal-to-noise ratios of 7.7–22.7 and no detected stationary counterpart.
- A single orbit fits the 91 MPC observations and the 2010 positions, with residuals within 0.1 arcseconds for the recovered positions.

764647 is an outer main-belt asteroid with an orbital period of 5.7 years and a JPL orbit condition code of 0. The orbit visualisation marks the 2010 detection, made 1.87 AU from Earth, and the earliest MPC observation, from March 2013.

</details>
<br>

---

### Overview

Large sky surveys repeatedly photograph the sky. Their archives may contain moving objects that were never linked together, as well as earlier observations of subsequently discovered asteroids. Parallax searches these archives continuously and without supervision.

It links moving detections across exposures, checks the original images, identifies known objects and preserves the evidence behind each result. Detection uses explicit geometric and statistical tests rather than machine learning. The current standalone production installation runs within one CPU core and 1 GB of memory.
<br>

---

### Capabilities

- Catalogue-first searches of Pan-STARRS1 DR2 and image-based searches of ZTF and Pan-STARRS1.
- Separate search profiles for main-belt asteroids, fast near-Earth objects and slow, distant objects.
- Statistical estimates of chance alignments and confirmation using original exposures.
- Known-object identification through SkyBoT and JPL Horizons, including poorly constrained orbits.
- Historical precovery searches, orbital refits and negative controls.
- Distributed processing across multiple machines, implemented but not yet commissioned for production.
<br>

---

### How it works

```mermaid
flowchart TD
    A[Survey archives] --> B[Link detections]
    B --> C[Score candidates]
    C --> D[Image confirmation]
    D --> E[Known-object matching]
    E -->|Known object| F[Precovery checks and orbit refit]
    E -->|Unmatched| G[Unidentified candidate investigation]
```

<p align="center">
  <img src="docs/images/science-panel.png" alt="The Parallax science summary, showing search statistics and image-confirmed unidentified candidates" width="100%">
</p>
<p align="center"><sub>The Parallax Science interface, showing production data.</sub></p>
<br>

---

### Preliminary results

Production snapshot at **10:29 UTC on 12 December 2026**, after the first 32 hours of operation.

| Measure | Result |
|---|---:|
| Pan-STARRS1 catalogue field-nights searched | 294 (37.0 square degrees) |
| ZTF image fields searched | 116 (26.2 square degrees) |
| Known asteroids recovered | 600 (662 tracks) |
| Rejected linkages | 10,314 |
| Potential precoveries, automated checks complete | 31 |
| Credible unidentified candidates | 18 |
| Confirmed discoveries | 0 |

**Potential precoveries.** Pan-STARRS1 recorded these 31 known asteroids between 2009 and 2014, before their earliest MPC observations. Image checks confirm 28, and all 31 are consistent with orbital refits. For 21, the refit rejects positions displaced by 5 arcseconds. Three additional asteroids await the same checks.

**Unidentified candidates.** These 18 single-night tracks pass all current automated validation checks, including image confirmation, a complete search for poorly constrained known objects and an estimated chance-alignment expectation below 0.01 per track. A further 67 tracks with weaker evidence are retained. Across all unidentified tracks, approximately 25 chance alignments are expected. None constitutes a confirmed discovery.
<br>

---

### Performance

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
<br>

---

### Limitations

- Unidentified candidates are single-night tracks and remain unconfirmed.
- Potential precoveries have not been submitted to or accepted by the MPC. For five of the 31, the orbit refit cannot discriminate between the recovered and displaced positions.
- Precovery astrometry still requires independent pixel-level remeasurement.
- Search completeness has not been established beyond the benchmark described above.
- Production runs on one machine. Distributed operation has passed controlled tests but is not yet commissioned.
<br>

---

### Data sources and acknowledgements

- **Pan-STARRS1 DR2:** catalogue and warp images from the Mikulski Archive for Space Telescopes (MAST), Space Telescope Science Institute ([DOI](https://doi.org/10.17909/s0zg-jx37); [full PS1 acknowledgement](https://outerspace.stsci.edu/display/PANSTARRS/Pan-STARRS1+data+archive+home+page)).
- **Zwicky Transient Facility:** Samuel Oschin 48-inch Telescope at Palomar Observatory, via NASA/IPAC IRSA.
- **SkyBoT:** IMCCE / LTE (Observatoire de Paris), for known solar system object identification.
- **NASA/JPL Solar System Dynamics:** Horizons ephemerides and the Small-Body Database.
- **IAU Minor Planet Center:** published observations, used for comparison only.
- **Find_Orb:** Bill Gray (Project Pluto), with the JPL DE430 planetary ephemeris.

The detection animation and candidate thumbnails use Pan-STARRS1 DR2 warp images obtained from MAST, with position markers added by Parallax. The orbit animation was generated from NASA/JPL Horizons positions. The wordmark uses Inter (SIL Open Font License).
<br>

---
<sub>
Parallax is under active development. Results are preliminary and have not been peer reviewed. No observations have been submitted to the Minor Planet Center. Source code release is pending a security and licensing review.
</sub>
