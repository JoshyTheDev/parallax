# Method

This example implements a transparent, deliberately simple version of the steps used to search
archival exposures for moving sources. It is intended to be read, run and checked, not to match a
production survey pipeline.

## 1. Inputs

Each exposure is a single 2D FITS image with a TAN (gnomonic) WCS in its primary header and a
mid-exposure time in `MJD-OBS`. For the Pan-STARRS1 warp files, `MJD-OBS` is on the TAI scale, so the
example subtracts `--tai-utc` seconds (default 34, the TAI−UTC offset in 2010) to obtain UTC. Blank
(NaN) pixels are treated as invalid. Exposures are sorted by time.

## 2. Detection, per exposure

Each exposure is analysed on its own, without the other exposures and without any catalogue.

1. **Background.** The median of the valid pixels is computed in 64 × 64 px blocks. Blocks with fewer than
   a quarter valid pixels are replaced by the frame median. The block values are interpolated linearly.
2. **Noise.** The robust standard deviation of the background-subtracted image, `1.4826 × median(|r|)`.
3. **Matched filter.** The background-subtracted image is smoothed with a Gaussian of σ = 1.6 px (the
   point-spread function). The smoothing is normalised by the local count of valid pixels, so that
   regions next to invalid pixels are not biased.
4. **Peaks.** A pixel is a source if it is the maximum of its 3 × 3 neighbourhood and its smoothed
   signal-to-noise is at least 5. Peaks within 6 px of an invalid pixel are ignored, and so are peaks
   whose 7 × 7 window touches an invalid pixel.
5. **Centroid.** The intensity-weighted centroid is computed in a 7 × 7 window, re-centred on the running
   centroid for up to four iterations. This reduces the pull toward the peak pixel. On simulated
   sources the mean centroid offset is below 0.01 px, with a scatter of about 0.1 px at a peak
   signal-to-noise of 10.
6. **Shape.** The ratio of the principal axes from second moments is the elongation. Sources with
   elongation above 2.5 are rejected, which removes most trails and streaks.

## 3. Registration

Each exposure's detections are converted to sky coordinates with its own WCS and then projected onto
a gnomonic plane centred on the first exposure. Small residual offsets between exposures are removed by
matching the 80 brightest detections of each exposure to the first exposure within 1 arcsec, and taking
the median displacement. Three iterations are run. A moving object is not matched in this step, because its
displacement between exposures is several arcseconds.

## 4. Screening

- **Bright-source halos.** Detections within 15 px of any source with a signal-to-noise of 200 or more
  are removed from every exposure.
- **Static sources.** A detection with a counterpart within 0.5 arcsec in another exposure is treated as
  stationary and removed. Real asteroids move several arcseconds between consecutive exposures, so this
  step does not remove them.

## 5. Linking

For every pair of surviving detections in two different exposures, the implied constant velocity is
computed on the tangent plane. The candidate is kept if its speed lies between 2 and 3600 arcsec/h.
For each other exposure, the predicted position is compared with the detections there, and the nearest
detection within 0.6 arcsec is adopted. A candidate with at least `--min-exposures` matched exposures
(default 4) is kept. Candidates are ranked by the number of matched exposures and then by summed
signal-to-noise. Each one is refitted with a least-squares straight line. If a member lies more than 0.8 arcsec from
the line, the member with the largest residual is dropped and the fit is repeated, up to three times. A detection can belong to at most one tracklet.

## 6. Controls

To estimate how many tracklets chance alignments would produce, the same linker is run on copies of the
screened detections in which each exposure is shifted by an independent random offset of 20–60 arcsec.
Real motion is destroyed by these shifts, and stars are no longer static. The number of tracklets found in
each control is recorded in `summary.json`, together with the number of runs that produced at least one tracklet and
a rule-of-three upper bound when no run did. The default is 1,000 controls.

A control is not a full statistical test. It gives an empirical rate of chance tracklets under the same
detection density and parameters, and it is reported alongside the real count. See
[INVESTIGATION.md](INVESTIGATION.md#chance-alignment-controls) for the results and their limits.

## 6a. Mask flags and validation

The warp mask beside each image (`mask_<image name>.fits`) is read when present. Any non-zero, finite value is
a flag (NaN means no flag). A tracklet member is flagged if any pixel within 3 px of its centroid is flagged.
A tracklet with at least one flagged member has validation status **diagnostic**. It is kept in every output,
but it is not counted as validated. The validated fit refits the unflagged members with at least three
exposures and is reported in `tracklets.csv` alongside the full fit. The flags do not remove pixels from
detection or linking.

## 7. Labelling

Tracklets are labelled after linking. If a reference ephemeris is supplied and its position at the
tracklet's mid-time lies within 5 arcsec of the tracklet, the tracklet is labelled **known-object
recovery**. Otherwise it is a **moving-object candidate**. Neither label is a confirmation.

## Limitations

- Detection is threshold-based. It is not designed for faint objects, crowded fields or extended sources.
- Warp weights and variance maps are not used. Masks are used only to label tracklets as diagnostic.
- The linker assumes straight-line motion over the span of the exposures, with a constant rate.
  It does not handle trailed sources, multi-night arcs or accelerating motion.
- Chance rates depend on the detection density. A field with many detections will produce more chance
  tracklets; the control runs show the rate for the data at hand.
- The example does not estimate completeness or astrometric accuracy beyond the fit residuals.
