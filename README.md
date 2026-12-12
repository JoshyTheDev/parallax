# Parallax

An autonomous, distributed astronomical research platform for detecting moving solar system objects and recovering
historical asteroid observations from real survey data.

## Featured observation

<p align="center">
  <img src="docs/images/asteroid.gif" alt="Asteroid 764647 moving across four Pan-STARRS1 exposures taken on 13 September 2010" width="43.5%">
  <img src="docs/images/764647-orbit.gif" alt="One orbit of asteroid 764647 around the Sun, with the orbits of Earth and Mars" width="50%">
</p>

**Asteroid 764647 (2013 EH178).** Left: four Pan-STARRS1 exposures from 13 September 2010. Right: one orbit of the
Sun, starting at that detection. The 2010 detections are a **potential precovery**: they predate the asteroid's
earliest observation held by the Minor Planet Center (MPC) by two and a half years.

<details>
<summary><b>About the detection</b></summary>

The four exposures were taken over 52 minutes. The gold circle marks the asteroid's measured position in the frame
shown; grey circles mark its positions in the other frames.

Parallax found this moving source in the Pan-STARRS1 detection archive without being told where to look, and then
identified it as the known asteroid 764647. The earliest observation of this asteroid held by the MPC dates from
5 March 2013. None of the MPC's 91 observations of it is from 2010.

Three independent checks support the precovery:

- **Identification.** The detected positions agree with the asteroid's predicted path from JPL Horizons at all four
  times.
- **Image confirmation.** Measured directly on the original exposures, the source is present in all four frames
  (signal-to-noise ratio 7.7 to 22.7), with no stationary star or galaxy at those positions.
- **Orbital refit.** A single orbit fits both the 91 MPC observations and the four 2010 positions. The 2010 positions
  lie within 0.1 arcseconds of it, and the fit to the later observations barely changes (RMS 0.32 to 0.33
  arcseconds). As a control, the same test rejects the 2010 positions when they are shifted by 5 arcseconds.

The observation remains a potential precovery until it has been reported to, and accepted by, the MPC. It has not
been submitted.

</details>

<details>
<summary><b>About the orbit</b></summary>

The view is from above the plane of the Solar System. 764647 is an outer main-belt asteroid (average distance from
the Sun 3.18 AU, orbital period 5.7 years). Its orbit is well determined: JPL rates it condition code 0, the most
secure grade, from 91 observations spanning 2013 to 2025.

The marked positions are the 2010 Pan-STARRS1 detection, made close to opposition at 1.87 AU from Earth (dotted
line), and the earliest observation held by the MPC. Positions are from NASA/JPL Horizons.

</details>

## Overview

Large sky surveys have photographed the sky repeatedly for more than a decade. Their public archives contain faint
moving objects that were never linked together, and earlier sightings of asteroids that were only discovered later.
Searching these archives by hand is impractical.

Parallax searches them continuously and without supervision. It chooses sky fields and nights, retrieves the survey
data, and looks for sources that move steadily across consecutive exposures. It then tests each candidate against the
original images and against catalogues of known objects, and keeps the evidence behind every result. Every
decision comes from explicit geometric and statistical tests rather than machine learning, so each result can be
traced back to measurements. A full installation runs within one CPU core and 1 GB of memory, without GPUs or paid
services.

## Current capabilities

<details>
<summary><b>Science:</b> catalogue-first and image-based searches, image confirmation, identification, precovery
searches and orbit refitting</summary>

- Catalogue-first search of the Pan-STARRS1 DR2 detection catalogue. Separate settings cover main-belt asteroids,
  fast-moving near-Earth objects and slow, distant objects.
- Image-based search of Zwicky Transient Facility (ZTF) and Pan-STARRS1 images.
- Image confirmation by direct measurement on the original Pan-STARRS1 exposures.
- A chance-alignment estimate for every track: how many equally good tracks unrelated detections would be expected to
  produce.
- Identification against SkyBoT and JPL Horizons, including a wider search for known asteroids whose predicted
  positions are poorly constrained.
- Historical precovery searches. For asteroids with short or uncertain orbits, Parallax predicts their positions during
  2010 to 2014 and searches the Pan-STARRS1 catalogue there.
- Orbit refitting with Find_Orb, with negative controls that measure how sensitive each refit is.
- A read-only check against the MPC's archive of published observations.

</details>

<details>
<summary><b>Distributed computing:</b> implemented and tested, not yet fully commissioned for production</summary>

- A coordinator that assigns work to additional machines under time-limited leases. If a machine disappears, its
  work is reassigned.
- Authenticated workers and signed, checksummed result bundles. Repeated work never creates duplicate records.
- In laboratory tests, a crashed worker's job was reassigned in a median of 124 seconds, and a standby coordinator
  took over in a median of 44 seconds (4 trials each). In a two-hour trial on two machines, 23 of 25 jobs completed.
  The other 2 failed on archive errors, and no duplicate records were created.
- Production currently runs on a single machine.

</details>

## How it works

**Acquisition → detection and linking → scoring → image confirmation → catalogue cross-matching → orbital analysis**

<details>
<summary><b>Each step</b></summary>

1. **Acquisition.** Parallax selects a field and night, then downloads the survey's detection catalogue or images
   through the archive's public interface. It stays within the archive's rate limits and records the source and
   checksum of every file.
2. **Detection and linking.** It looks for three or more detections on one night that lie on a straight line and
   move at a constant rate. Stationary sources are discarded.
3. **Scoring.** Each track receives a chance-alignment estimate and an evidence level, based on positional accuracy,
   signal-to-noise ratio and image quality.
4. **Image confirmation.** For promising tracks, Parallax retrieves the original exposures. It measures the source at
   each position and checks that nothing stationary is there.
5. **Catalogue cross-matching.** Each track is compared with known-object services. Unmatched tracks then go through
   a wider search for known asteroids with uncertain orbits.
6. **Orbital analysis.** For known asteroids seen earlier than their first recorded observation, Parallax checks the
   MPC archive and refits the orbit with the new positions.

</details>

## Preliminary scientific results

The figures below come from the production system on 12 December 2026, covering its first 32 hours of autonomous
operation.

| | |
|---|---|
| Pan-STARRS1 catalogue field-nights searched | 286 (35.9 square degrees) |
| ZTF image fields searched | 115 (26.0 square degrees) |
| Known asteroids recovered | 584 (639 tracks) |
| Linkages rejected by the checks above | 9,463 |
| Potential precoveries, all checks complete | 31 |
| Credible unidentified candidates | 18 |
| Confirmed discoveries | 0 |

<details>
<summary><b>Potential precoveries:</b> 31 known asteroids seen by Pan-STARRS1 before their earliest MPC
observation, from two days to almost 15 years earlier</summary>

The 31 known asteroids were detected by Pan-STARRS1 between 2009 and 2014, before their earliest observation in the
MPC archive.

- **Image checks:** 28 confirmed, 3 inconclusive.
- **Orbit refits:** all 31 fit a single orbit with the existing observations.
- **Test sensitivity:** the refit test rejects a 5-arcsecond error for 21 of them and a 20-arcsecond error for 5 more.
  For the remaining 5 it cannot discriminate, and the evidence rests on the other checks.

Two further asteroids flagged by the system are awaiting the same checks and are not counted. A dedicated search of
296 poorly constrained asteroids found three of the 31. Of the rest, 279 had no Pan-STARRS1 coverage and 14 were not
detected. Four control asteroids were correctly recognised as already observed.

</details>

<details>
<summary><b>Credible unidentified candidates:</b> 18 single-night tracks that pass every check; none can be
confirmed without further observations</summary>

The 18 tracks are in Pan-STARRS1 data from 2009 to 2014. Each one has:

- 4 or 5 detections, at magnitudes 19 to 22;
- confirmation in the original pixels;
- a chance-alignment expectation below 0.01;
- no known object found, even in the wider search.

They may be uncatalogued asteroids or known asteroids with poorly determined orbits. One night of data is not enough
to compute an orbit, so none can be confirmed or reported without further observations. A further 67 unidentified
tracks with weaker evidence are retained. About 24 of all unidentified tracks are expected to be chance alignments.

</details>

## Performance

**Catalogue-first compared with image-first searching**, on the same 11 Pan-STARRS1 field-nights containing 12
reference asteroids:

| | Catalogue-first | Image-first |
|---|---|---|
| Data downloaded per field-night (median) | 1.1 MB | 201 MB |
| Processing time per field-night (median) | 4.3 s | 179 s |
| Reference asteroids recovered | 6 of 12 | 2 of 12 |

<details>
<summary><b>Notes on this comparison</b></summary>

The image-first medians are from the 5 field-nights whose images were not already cached. The comparison was recorded
on 12 December 2026 with an earlier version of the search. The sample is too small to give precise recovery rates; it
mainly shows the difference in data volume and time.

</details>

**Catalogue-first benchmark, current version:** 60 of 87 reference asteroids recovered (69%) in a held-out set of
37 field-nights.

<details>
<summary><b>Benchmark details</b></summary>

The benchmark has 77 Pan-STARRS1 field-nights. They are split by sky position into a tuning set of 40 and a held-out
set of 37, and the held-out set was evaluated once. Reference asteroids come from SkyBoT, limited to those with
positions known to within 5 arcseconds.

| Held-out set (37 field-nights) | Recovered |
|---|---|
| All reference asteroids | 60 of 87 (69%) |
| Brighter than magnitude 21 | 39 of 49 (80%) |
| Magnitude 21 to 22 | 21 of 32 (66%) |
| Fainter than magnitude 22 | 0 of 6 |
| Slow-moving (below 6 arcseconds per hour) | 4 of 9 |

- **Kept tracks:** of 77 tracks kept in the held-out fields, 62 (81%) matched known asteroids. The other 15 are
  unidentified and are counted as errors, although some may be real.
- **Data and time:** the held-out set needed 365 MB of data and 22 minutes of processing.
- **Not benchmarked:** the reference sample contains no fast-moving near-Earth objects, so that search mode has not
  been benchmarked.

</details>

## Data sources

- **Pan-STARRS1 DR2** detection catalogue and warp images, from the Mikulski Archive for Space Telescopes (MAST) at the
  Space Telescope Science Institute. Data DOI: [10.17909/s0zg-jx37](https://doi.org/10.17909/s0zg-jx37). The
  Pan-STARRS1 Surveys and the PS1 public science archive were made possible by the institutions named in the
  [full PS1 acknowledgement](https://outerspace.stsci.edu/display/PANSTARRS/Pan-STARRS1+data+archive+home+page).
- **Zwicky Transient Facility**, using the Samuel Oschin 48-inch Telescope at Palomar Observatory, via the NASA/IPAC
  Infrared Science Archive (IRSA).
- **SkyBoT**, the IMCCE / LTE (Observatoire de Paris) service for identifying known solar system objects.
- **NASA/JPL Solar System Dynamics:** Horizons ephemerides and the Small-Body Database.
- **IAU Minor Planet Center:** published observations, read for comparison only.
- **Find_Orb** by Bill Gray (Project Pluto), with the JPL DE430 planetary ephemeris.

<details>
<summary><b>Image credits</b></summary>

The detection animation is made solely from Pan-STARRS1 DR2 warp images obtained from MAST, with position markers
added by Parallax. MAST states that most of the data it hosts is in the public domain, and lists no restriction on
Pan-STARRS1 images. The orbit animation was drawn by Parallax from NASA/JPL Horizons positions.

</details>

## Project status

Parallax is under active development. The results above are preliminary and have not been peer reviewed, and no
observations have been submitted to the Minor Planet Center. Release of the source code is pending a security and
licensing review.
