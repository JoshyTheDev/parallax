# Historical results and timestamp revalidation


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

