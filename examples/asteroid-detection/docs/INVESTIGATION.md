# Investigation notes for the 764647 demonstration

This document records the checks made before the example was published. It covers the astrometric
offset from the reference, the chance-alignment controls, the mask-based validation, the T002 candidate
and the limits that remain. None of it changes the claim that the example reports candidates, not
discoveries.

All numbers come from the run described in the [README](../README.md) (four Pan-STARRS1 DR2 warp cutouts,
min-exposures 4, 1,000 controls, seed 0), unless stated otherwise.

## The separation from the reference

The first run compared T001 with a geocentric Horizons ephemeris (`CENTER='500@399'`) and found a separation
of 1.78 arcsec. That ephemeris describes the object as seen from Earth's centre. The exposures were taken from
Haleakala, about 6,400 km from the centre, so a topocentric correction of order arcseconds is expected for a
main-belt object at this distance.

We queried Horizons again for the Pan-STARRS1 site (`CENTER='F51'`, geodetic longitude 203.7441° E, latitude
20.7072° N, altitude 3.076 km). The file is
[asteroid_detection/resources/reference/horizons_764647_pan-starrs1_F51.csv](../asteroid_detection/resources/reference/horizons_764647_pan-starrs1_F51.csv).
The geocentric file is kept only for comparison, as
[asteroid_detection/resources/reference/horizons_764647_geocentric.csv](../asteroid_detection/resources/reference/horizons_764647_geocentric.csv).

Residuals of the detected position at each exposure mid-time (MJD-OBS minus 34 s), in arcsec, offset =
(ΔRA·cos δ, ΔDec) of the detection minus the ephemeris:

| Reference | Separation range | Typical offset |
|---|---|---|
| Geocentric (`500@399`) | 1.63–2.17 | ΔDec ≈ −1.5 to −1.6 |
| Topocentric (`F51`) | 0.28–0.45 | ΔRA·cos δ ≈ −0.28 to −0.45, ΔDec ≈ −0.01 to +0.11 |

The topocentric correction removes almost all of the offset. The **0.35 arcsec** separation in the README is
the value for the tracklet's mid-time against the topocentric reference.

### What is not resolved

The remaining offset is about 0.3 arcsec and is mostly along the track. Three possible sources cannot be
separated with the data available here:

1. **Time convention.** The example takes `MJD-OBS` as the mid-exposure time. It has not been confirmed whether
   the header value is the exposure start or the mid-point. A time shift moves the predicted position along the
   track. Fitting a shift is degenerate with a constant offset, so the best free fit is not physical (a 112 s
   shift). Shifting the times by 0, +34 and −34 s gives mean offsets (ΔRA·cos δ, ΔDec) of (−0.36, +0.05),
   (−0.13, +0.23) and (−0.60, −0.14) arcsec. The zero-shift case is the best description of the data, and the
   0.36 arcsec along-track difference is not removed by any shift tested. The example does not resolve the
   convention.
2. **WCS zero-point.** Two Gaia DR3 stars fall inside the cutout (G = 15.30 and 15.55). We propagated their
   positions from the Gaia reference epoch 2016.0 to 2010.7 with their proper motions, and matched them
   against the detections in each frame. The offset detected − Gaia is (ΔRA·cos δ ≈ −0.10 to −0.14,
   ΔDec ≈ +0.23 to +0.28) arcsec in all four frames. This suggests a constant zero-point of about 0.3 arcsec in
   the warp astrometry at this location. Applying it moves the T001 residual to about (−0.24, −0.20) arcsec,
   so it does not close the gap. The Gaia check used two stars only.
3. **Ephemeris uncertainty.** The Horizons orbit for 764647 has its own uncertainty at this epoch. The
   example does not model it. The uncertainty is not published with the file used here.

**Conclusion.** The 1.78 arcsec offset in the first run is explained by topocentric parallax, which the
F51 ephemeris removes. A residual of about 0.35 arcsec remains. It is partly explained by a WCS zero-point of
about 0.3 arcsec, and the rest is consistent with the time-convention and ephemeris uncertainties listed
above. This residual has not been eliminated. A constant offset does not change the fitted rate, and the
known-object check in the example depends on the rate and on the time-ordered positions, not on the absolute
zero-point.

Scripts used for these checks are not part of the example. They used the Horizons output files above and the
Gaia DR3 query `SELECT source_id, ra, dec, ref_epoch, pmra, pmdec, phot_g_mean_mag FROM gaiadr3.gaia_source
WHERE 1=CONTAINS(POINT('ICRS', ra, dec), CIRCLE('ICRS', 0.53542, 0.39083, 0.0425)) AND phot_g_mean_mag < 19`,
run on the ESA TAP service. A VizieR TAP query for the same field timed out and was not used.

## Mask-based validation

The warp mask has bit flags. We checked each tracklet member against any non-zero mask value within 3 px.

- The first exposure (`i.55452_45824`) has mask bit 128 across the target footprint. The T001 member in that
  exposure lies inside a band of 343 pixels with bit 128 (x 165–273, y 279–307). This matches the exclusion in
  the existing Parallax timing audit.
- T001's other three members and all four T002 members have no finite mask flag within 3 px.
- The validated fit on T001 uses its three unflagged exposures: rate 31.60 arcsec/h, rms 0.025 arcsec. The
  four-exposure fit gives 31.54 arcsec/h, rms 0.048 arcsec. Both are reported.
- The first exposure's detections are kept in `detections.csv`, and its membership is listed in
  `tracklet_members.csv`, so the diagnostic result can be inspected.

## Chance-alignment controls

Each control shifts every exposure by an independent random offset of 20–60 arcsec after screening and runs the
same linker. A shift of this size destroys real motion while keeping the star-removal step unchanged.

| Setting | Runs | Mean tracklets per run | Runs with at least one | Largest count | Real-data tracklets |
|---|---|---|---|---|---|
| min-exposures 4 | 1,000 | 0.00 | 0 (0.0 %) | 0 | 2 |
| min-exposures 3 | 1,000 | 0.60 | 384 (38.4 %) | 6 | 8 |

For four exposures, zero chance tracklets appeared in 1,000 runs. The rule-of-three 95 % upper bound on the
chance-alignment probability per field is 3/1,000 = 0.003. This bound is a statistical statement about these
controls. It does not show that every four-exposure tracklet is real.

For three exposures, chance alignments are common in this field (mean 0.60 per run). The real run finds eight
tracklets, five of them diagnostic. Individual three-exposure tracklets therefore cannot be distinguished from
chance, and the README does not present them as candidates.

### Limitations of the controls

- The controls use one field and one epoch. The chance rate depends on the density of detections and on the
  screening, which differs between fields.
- The controls shift each exposure independently by a random offset. Real chance alignments can come from
  stationary artefacts that do not shift in this way. Stars are removed by the static screen; other artefacts
  are not.
- A false-positive rate measured with 1,000 runs cannot resolve rates below about 0.1 %. Larger numbers of
  controls, over many fields, would be needed for a survey-level rate.

## T002

T002 is a four-exposure tracklet with a fitted rate of 16.28 arcsec/h, a position angle of 277.9°, fit rms
0.22 arcsec and mean S/N 7.6. Its member S/N values are 5.4, 6.7, 8.9 and 9.2, and its members lie 13–21 px
from the top edge of the cutout. This is a faint, edge-adjacent candidate. It is not a confirmed object.

What was checked:

- **Mask.** None of its four members falls in a flagged pixel (within 3 px). The mask does not explain it.
- **Image inspection.** Zoomed crops (120 × 62 px, 3× magnification, 5th–99.5th percentile stretch per frame)
  show a faint blob near the T002 position in exposures 2–4. In exposure 1 the member is at the faint limit and is
  not visible in the stretch used. In exposures 2–4 the blob lies close to diagonal linear bright features that
  cross the cutout. The origin of those features (satellite, diffraction spike, reflection or warp-edge
  artefact) was not determined.
- **Edge.** The members are 13–21 px from the top edge. The screen does not remove detections near the edge,
  so an edge effect is possible.
- **Elongation.** Member elongations are 1.13–1.68, which is not an unusual shape for a faint source but does
  not rule out a streak fragment.

Given these checks, T002 is an unconfirmed candidate that may be associated with image structure near the
edge. The evidence for that association is not conclusive. It is listed in the output because the method found it. It should not be described as a discovery or as
a detection of a moving object. A check against the neighbouring frames, the archive's difference images and
the source's exact location in each exposure would be needed to test it further.

## What remains uncertain

- The 0.35 arcsec residual against the topocentric reference, and its origin (time convention, WCS zero-point,
  ephemeris uncertainty), as above.
- The per-exposure S/N of the 764647 source is 8–18. Its exposure-1 measurement lies in a mask-flagged band,
  so the validated fit leaves it out.
- T002 is unconfirmed. Its origin is not established.
- The chance-alignment statistics are from one field and one set of controls.
- The example has been run on one field only. Nothing here measures completeness or sensitivity.
