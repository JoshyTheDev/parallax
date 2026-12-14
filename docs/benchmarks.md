# Performance benchmarks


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

