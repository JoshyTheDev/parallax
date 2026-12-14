"""Machine-readable tables, a JSON summary, annotated images and an animation."""

from __future__ import annotations

import csv
import json
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

from .pipeline import RunResult

CSV_DETECTIONS = [
    "exposure", "filter", "mjd_utc", "x_px", "y_px", "ra_deg", "dec_deg",
    "snr", "flux", "elongation", "screened",
]
CSV_TRACKLETS = [
    "tracklet_id", "classification", "known_name", "known_separation_arcsec", "n_exposures",
    "exposures", "mjd_utc_mid", "ra_deg", "dec_deg", "rate_arcsec_per_hour",
    "position_angle_deg", "fit_rms_arcsec", "mean_snr", "min_edge_distance_px",
    "validation_status", "flagged_exposures", "validated_n_exposures",
    "validated_rate_arcsec_per_hour", "validated_fit_rms_arcsec",
]
CSV_MEMBERS = [
    "tracklet_id", "exposure", "filter", "mjd_utc", "x_px", "y_px", "ra_deg", "dec_deg",
    "snr", "flux", "elongation",
]


def _fmt(value: float, digits: int = 6) -> str:
    if value is None or (isinstance(value, float) and not np.isfinite(value)):
        return ""
    return f"{value:.{digits}f}"


def write_tables(result: RunResult, out: Path) -> None:
    out.mkdir(parents=True, exist_ok=True)
    with (out / "detections.csv").open("w", newline="", encoding="utf-8") as fh:
        writer = csv.writer(fh)
        writer.writerow(CSV_DETECTIONS)
        for er in result.exposures:
            exp = er.exposure
            ra, dec = exp.wcs.all_pix2world(er.detections["x"], er.detections["y"], 0)
            for i, det in enumerate(er.detections):
                writer.writerow([
                    exp.name, exp.filter_name, _fmt(exp.mjd_utc, 6),
                    _fmt(det["x"], 3), _fmt(det["y"], 3), _fmt(float(ra[i]), 7), _fmt(float(dec[i]), 7),
                    _fmt(det["snr"], 2), _fmt(det["flux"], 2), _fmt(det["elongation"], 3),
                    er.screened[i],
                ])

    with (out / "tracklets.csv").open("w", newline="", encoding="utf-8") as fh:
        writer = csv.writer(fh)
        writer.writerow(CSV_TRACKLETS)
        for tr in result.tracklets:
            exps = [result.exposures[e].exposure.name for e, _ in tr.members]
            writer.writerow([
                tr.tracklet_id, tr.classification, tr.known_name, _fmt(tr.known_separation_arcsec, 3),
                tr.tracklet.n_exposures, ";".join(exps), _fmt(tr.mjd_utc_mid, 6),
                _fmt(tr.ra_deg, 7), _fmt(tr.dec_deg, 7), _fmt(tr.tracklet.rate_arcsec_per_hour, 3),
                _fmt(tr.tracklet.position_angle_deg, 2), _fmt(tr.tracklet.rms_arcsec, 4),
                _fmt(tr.tracklet.mean_snr, 2), _fmt(tr.min_edge_distance_px, 1),
                tr.validation_status, ";".join(tr.flagged_exposures),
                tr.validated_fit.n_exposures if tr.validated_fit else 0,
                _fmt(tr.validated_fit.rate_arcsec_per_hour, 3) if tr.validated_fit else "",
                _fmt(tr.validated_fit.rms_arcsec, 4) if tr.validated_fit else "",
            ])

    with (out / "tracklet_members.csv").open("w", newline="", encoding="utf-8") as fh:
        writer = csv.writer(fh)
        writer.writerow(CSV_MEMBERS)
        for tr in result.tracklets:
            for e, idx in tr.members:
                er = result.exposures[e]
                det = er.detections[idx]
                ra, dec = er.exposure.wcs.all_pix2world(det["x"], det["y"], 0)
                writer.writerow([
                    tr.tracklet_id, er.exposure.name, er.exposure.filter_name, _fmt(er.exposure.mjd_utc, 6),
                    _fmt(det["x"], 3), _fmt(det["y"], 3), _fmt(float(ra), 7), _fmt(float(dec), 7),
                    _fmt(det["snr"], 2), _fmt(det["flux"], 2), _fmt(det["elongation"], 3),
                ])


def write_summary(result: RunResult, out: Path, versions: dict[str, str], inputs: list[str]) -> dict:
    cfg = result.config
    controls = result.control_counts
    real_counts = {
        str(k): int(sum(1 for t in result.tracklets if t.tracklet.n_exposures >= k))
        for k in range(cfg.link.min_exposures, len(result.exposures) + 1)
    }
    summary = {
        "label": (
            "SYNTHETIC TEST DATA - NOT AN ASTRONOMICAL OBSERVATION"
            if result.synthetic
            else "Pan-STARRS1 DR2 warp cutouts (see asteroid_detection/resources/ps1_764647/manifest.json for attribution)"
        ),
        "classification_note": (
            "Tracklets are candidates from independent detection and linking. A tracklet labelled "
            "'known-object recovery' matches the supplied reference ephemeris only. Nothing in this run "
            "is a confirmed discovery, and no result has been submitted to the Minor Planet Center."
        ),
        "inputs": inputs,
        "versions": versions,
        "centre_ra_deg": result.centre_ra_deg,
        "centre_dec_deg": result.centre_dec_deg,
        "registration_offsets_arcsec": [[float(a), float(b)] for a, b in result.offsets_arcsec],
        "parameters": {
            "detection": cfg.detection.__dict__,
            "link": cfg.link.__dict__,
            "bright_snr": cfg.bright_snr,
            "halo_radius_px": cfg.halo_radius_px,
            "static_radius_arcsec": cfg.static_radius_arcsec,
            "known_match_arcsec": cfg.known_match_arcsec,
            "controls": cfg.controls,
            "control_shift_arcsec": [cfg.control_min_shift_arcsec, cfg.control_max_shift_arcsec],
            "seed": cfg.seed,
        },
        "exposures": [
            {
                "name": er.exposure.name,
                "filter": er.exposure.filter_name,
                "mjd_utc": er.exposure.mjd_utc,
                "detections": int(len(er.detections)),
                "screened_bright_halo": int(np.sum(er.screened == "bright_halo")),
                "screened_static": int(np.sum(er.screened == "static")),
            }
            for er in result.exposures
        ],
        "tracklets": {
            "total": len(result.tracklets),
            "by_classification": {
                label: sum(1 for t in result.tracklets if t.classification == label)
                for label in sorted({t.classification for t in result.tracklets})
            },
            "by_exposure_count": real_counts,
            "by_validation_status": {
                status: sum(1 for t in result.tracklets if t.validation_status == status)
                for status in ("validated", "diagnostic")
            },
        },
        "control_runs": {
            "description": (
                "Each exposure was shifted by an independent random offset of "
                f"{cfg.control_min_shift_arcsec:g}-{cfg.control_max_shift_arcsec:g} arcsec after screening, "
                "which breaks real motion. The same linker then counted the chance tracklets."
            ),
            "runs": len(controls),
            "tracklets_per_run": controls,
            "mean_tracklets": float(np.mean(controls)) if controls else None,
            "max_tracklets": int(max(controls)) if controls else None,
            "runs_with_at_least_one_tracklet": int(sum(1 for c in controls if c > 0)),
            "fraction_runs_with_tracklet": (float(np.mean(np.array(controls) > 0)) if controls else None),
            "rule_of_three_95pct_upper_bound": (3.0 / len(controls) if controls and not any(controls) else None),
        },
    }
    (out / "summary.json").write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    return summary


def _stretch(data: np.ndarray) -> np.ndarray:
    valid = data[np.isfinite(data)]
    lo, hi = np.percentile(valid, [5.0, 99.7])
    scaled = np.clip((np.nan_to_num(data, nan=lo) - lo) / max(hi - lo, 1e-9), 0.0, 1.0)
    return (scaled * 255).astype(np.uint8)


def _crop_box(result: RunResult, margin: int = 48) -> tuple[int, int, int, int]:
    xs, ys = [], []
    for tr in result.tracklets:
        for e, idx in tr.members:
            det = result.exposures[e].detections[idx]
            xs.append(det["x"])
            ys.append(det["y"])
    ny, nx = result.exposures[0].exposure.data.shape
    if not xs:
        return 0, 0, nx, ny
    x0 = max(0, int(min(xs)) - margin)
    x1 = min(nx, int(max(xs)) + margin)
    y0 = max(0, int(min(ys)) - margin)
    y1 = min(ny, int(max(ys)) + margin)
    return x0, y0, x1, y1


def _frame(result: RunResult, e_index: int, box: tuple[int, int, int, int], scale: int, font) -> Image.Image:
    er = result.exposures[e_index]
    x0, y0, x1, y1 = box
    cropped = er.exposure.data[y0:y1, x0:x1]
    image = Image.fromarray(_stretch(cropped[::-1, :]), mode="L").convert("RGB")
    image = image.resize((image.width * scale, image.height * scale), Image.NEAREST)
    draw = ImageDraw.Draw(image)
    height = cropped.shape[0]
    for tr in result.tracklets:
        for e, idx in tr.members:
            if e != e_index:
                continue
            det = er.detections[idx]
            cx = (det["x"] - x0 + 0.5) * scale
            cy = (height - (det["y"] - y0) - 0.5) * scale
            r = 9 * scale / 2
            colour = (255, 196, 64) if tr.classification == "known-object recovery" else (120, 200, 255)
            draw.ellipse([cx - r, cy - r, cx + r, cy + r], outline=colour, width=2)
            tag = tr.tracklet_id + (" (diagnostic: mask flag)" if tr.validation_status == "diagnostic" else "")
            draw.text((cx + r + 3, cy - r), tag, fill=colour, font=font)
    label = f"{er.exposure.name}  {er.exposure.mjd_utc:.5f} MJD (UTC)  {er.exposure.filter_name}"
    draw.rectangle([0, 0, image.width, 14], fill=(0, 0, 0))
    draw.text((4, 2), label, fill=(230, 230, 230), font=font)
    return image


def write_images(result: RunResult, out: Path, gif: bool = True) -> None:
    out.mkdir(parents=True, exist_ok=True)
    font = ImageFont.load_default()
    box = _crop_box(result)
    frames = []
    for e in range(len(result.exposures)):
        frame = _frame(result, e, box, scale=2, font=font)
        if result.synthetic:
            draw = ImageDraw.Draw(frame)
            draw.text((4, frame.height - 14), "SYNTHETIC TEST DATA - NOT AN OBSERVATION", fill=(255, 120, 120), font=font)
        frame.save(out / f"{result.exposures[e].exposure.name}.png")
        frames.append(frame)
    if gif and frames:
        frames[0].save(
            out / "animation.gif",
            save_all=True,
            append_images=frames[1:],
            duration=900,
            loop=0,
            optimize=True,
        )
