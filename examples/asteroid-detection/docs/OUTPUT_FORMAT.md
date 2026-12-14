# Output format

All tables are UTF-8 CSV with a header row, comma-separated, with empty fields for missing values.
Angles are in degrees unless the column name says otherwise. Times are UTC, as Modified Julian Date
(`mjd_utc`). Pixel coordinates are zero-based (`x_px` is the column, `y_px` is the row), following the
NumPy and Astropy convention with `origin=0`.

## `detections.csv`: one row per detection before screening

| Column | Meaning |
|---|---|
| `exposure` | Exposure name (FITS file stem). |
| `filter` | Filter from the `FILTER` keyword, or from the file name. |
| `mjd_utc` | Mid-exposure time, UTC. |
| `x_px`, `y_px` | Centroid in pixels. |
| `ra_deg`, `dec_deg` | Sky position from the exposure's WCS (ICRS-like, as given by the archive WCS). |
| `snr` | Peak signal-to-noise of the matched-filter image. |
| `flux` | Background-subtracted flux inside a circular aperture of radius 3 px (native image units). |
| `elongation` | Ratio of principal axes from second moments (1 = round). |
| `screened` | Empty if the detection was kept; `bright_halo` or `static` if it was removed before linking. |

## `tracklets.csv`: one row per tracklet

| Column | Meaning |
|---|---|
| `tracklet_id` | `T001`, `T002`, … in order of ranking. |
| `classification` | `known-object recovery` (matches the supplied reference ephemeris) or `moving-object candidate`. Neither is a confirmation. |
| `known_name` | Name supplied with `--known-name` for a known-object recovery. |
| `known_separation_arcsec` | Separation between the fitted tracklet position at its mid-time and the reference position at that time. Empty if no reference was supplied. |
| `n_exposures` | Number of exposures in which the tracklet has a detection. |
| `exposures` | Names of those exposures, separated by `;`. |
| `mjd_utc_mid` | Reference time of the fit (mean member time), UTC. |
| `ra_deg`, `dec_deg` | Fitted position at `mjd_utc_mid`. |
| `rate_arcsec_per_hour` | Speed of the straight-line fit. |
| `position_angle_deg` | Direction of motion, from north through east, in degrees. |
| `fit_rms_arcsec` | Root-mean-square residual of the members about the fitted line. |
| `mean_snr` | Mean peak signal-to-noise of the members. |
| `min_edge_distance_px` | Smallest distance from any member to its frame edge. Small values suggest edge effects. |
| `validation_status` | `validated` if no member is flagged by its warp mask; `diagnostic` if any member is flagged. Diagnostic tracklets are kept for inspection but are not validated measurements. |
| `flagged_exposures` | Names of the exposures in which a member lies within 3 px of a flagged mask pixel, separated by `;`. Empty if none. |
| `validated_n_exposures` | Number of unflagged members used for the validated fit (0 if fewer than three). |
| `validated_rate_arcsec_per_hour` | Rate of the fit to unflagged members only. Empty if the validated fit is not available. |
| `validated_fit_rms_arcsec` | RMS residual of the validated fit. Empty if the validated fit is not available. |

## `tracklet_members.csv`: one row per tracklet member measurement

Columns: `tracklet_id`, `exposure`, `filter`, `mjd_utc`, `x_px`, `y_px`, `ra_deg`, `dec_deg`, `snr`,
`flux`, `elongation`. The definitions match `detections.csv`.

## `summary.json`

| Key | Meaning |
|---|---|
| `label` | Data label. Starts with `SYNTHETIC` for simulated data. |
| `classification_note` | The statement that accompanies every run. |
| `inputs`, `versions` | File names and the Python and package versions used. |
| `centre_ra_deg`, `centre_dec_deg` | Tangent point of the projection. |
| `registration_offsets_arcsec` | Shift applied to each exposure, `[dxi, deta]`, in arcseconds. |
| `parameters` | Every detection, linking and screening parameter used. |
| `exposures` | Per-exposure counts: detections, screened by halo and by static source. |
| `tracklets` | Totals by classification, by number of exposures and by validation status (`validated`, `diagnostic`). |
| `control_runs` | Description, per-run tracklet counts, mean and maximum of the controls; `runs_with_at_least_one_tracklet`, `fraction_runs_with_tracklet` and, when no run produced a tracklet, `rule_of_three_95pct_upper_bound` (3 / runs). |
