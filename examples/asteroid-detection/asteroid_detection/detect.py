"""Point-source detection in a single exposure.

The detector is deliberately simple and transparent:

1. estimate a smooth background from block medians of the valid pixels;
2. estimate the noise from the robust scatter of the background-subtracted image;
3. smooth with a Gaussian matched to the point-spread function;
4. keep local maxima above a signal-to-noise threshold, away from invalid pixels;
5. measure a sub-pixel centroid, flux and elongation for each peak.

No catalogue, ephemeris or known object is used at this stage.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np

from .exposures import Exposure

DETECTION_DTYPE = np.dtype(
    [
        ("x", np.float64),  # 0-based pixel column of the centroid
        ("y", np.float64),  # 0-based pixel row of the centroid
        ("snr", np.float64),  # matched-filter peak signal-to-noise
        ("flux", np.float64),  # background-subtracted flux in a small aperture
        ("elongation", np.float64),  # ratio of principal axes from second moments
    ]
)


@dataclass(frozen=True)
class DetectionParams:
    psf_sigma_px: float = 1.6  # Gaussian sigma of the point-spread function
    snr_threshold: float = 5.0
    background_box_px: int = 64
    edge_margin_px: int = 6  # ignore peaks closer than this to invalid pixels
    centroid_half_width_px: int = 3  # 7 x 7 window for centroid and flux
    max_elongation: float = 2.5  # rejects trails and cosmic-ray-like shapes


def estimate_background(data: np.ndarray, valid: np.ndarray, box: int) -> np.ndarray:
    """Smooth background map from block medians, interpolated bilinearly."""
    ny, nx = data.shape
    gy = int(np.ceil(ny / box))
    gx = int(np.ceil(nx / box))
    global_median = float(np.median(data[valid])) if valid.any() else 0.0
    block_median = np.full((gy, gx), np.nan)
    for j in range(gy):
        for i in range(gx):
            sl = (slice(j * box, (j + 1) * box), slice(i * box, (i + 1) * box))
            values = data[sl][valid[sl]]
            if values.size >= 0.25 * box * box:
                block_median[j, i] = np.median(values)
    block_median = np.where(np.isfinite(block_median), block_median, global_median)
    centres_x = (np.arange(gx) + 0.5) * box - 0.5
    centres_y = (np.arange(gy) + 0.5) * box - 0.5
    xs = np.arange(nx)
    ys = np.arange(ny)
    along_x = np.array([np.interp(xs, centres_x, row) for row in block_median])
    return np.array([np.interp(ys, centres_y, along_x[:, col]) for col in range(nx)]).T


def _gaussian_kernel(sigma: float) -> np.ndarray:
    radius = max(1, int(np.ceil(3.0 * sigma)))
    x = np.arange(-radius, radius + 1)
    kernel = np.exp(-0.5 * (x / sigma) ** 2)
    return kernel / kernel.sum()


def _separable_smooth(image: np.ndarray, kernel: np.ndarray) -> np.ndarray:
    rows = np.apply_along_axis(lambda r: np.convolve(r, kernel, mode="same"), 1, image)
    return np.apply_along_axis(lambda c: np.convolve(c, kernel, mode="same"), 0, rows)


def _erode(mask: np.ndarray, iterations: int) -> np.ndarray:
    out = mask.copy()
    for _ in range(iterations):
        padded = np.pad(out, 1, constant_values=False)
        out = (
            padded[1:-1, 1:-1]
            & padded[:-2, 1:-1]
            & padded[2:, 1:-1]
            & padded[1:-1, :-2]
            & padded[1:-1, 2:]
        )
    return out


def _measure(resid: np.ndarray, valid: np.ndarray, py: int, px: int, half: int):
    """Iteratively re-centred intensity-weighted centroid, elongation and aperture flux.

    Re-centring the window on the running centroid reduces the pull toward the
    integer peak pixel that a single fixed window produces for a Gaussian PSF.
    Returns None when the window touches invalid pixels or the image edge.
    """
    ny, nx = resid.shape
    cx, cy = float(px), float(py)
    for _ in range(4):
        ix, iy = int(round(cx)), int(round(cy))
        y0, y1, x0, x1 = iy - half, iy + half + 1, ix - half, ix + half + 1
        if y0 < 0 or x0 < 0 or y1 > ny or x1 > nx or not valid[y0:y1, x0:x1].all():
            return None
        window = resid[y0:y1, x0:x1]
        total = window.sum()
        if total <= 0:
            return None
        yy, xx = np.mgrid[y0:y1, x0:x1]
        cx = float((window * xx).sum() / total)
        cy = float((window * yy).sum() / total)
    ix, iy = int(round(cx)), int(round(cy))
    y0, y1, x0, x1 = iy - half, iy + half + 1, ix - half, ix + half + 1
    if y0 < 0 or x0 < 0 or y1 > ny or x1 > nx or not valid[y0:y1, x0:x1].all():
        return None
    cutout = resid[y0:y1, x0:x1]
    total = cutout.sum()
    if total <= 0:
        return None
    yy, xx = np.mgrid[y0:y1, x0:x1]
    sxx = float((cutout * (xx - cx) ** 2).sum() / total)
    syy = float((cutout * (yy - cy) ** 2).sum() / total)
    sxy = float((cutout * (xx - cx) * (yy - cy)).sum() / total)
    eigen = np.linalg.eigvalsh(np.array([[sxx, sxy], [sxy, syy]]))
    elongation = float(np.sqrt(max(eigen[1], 1e-12) / max(eigen[0], 1e-12)))
    aperture = ((yy - cy) ** 2 + (xx - cx) ** 2) <= half * half
    flux = float(cutout[aperture].sum())
    return cx, cy, elongation, flux


def detect_sources(exposure: Exposure, params: DetectionParams = DetectionParams()) -> np.ndarray:
    """Return a structured array of point sources in pixel coordinates."""
    data = exposure.data
    valid = exposure.valid
    if not valid.any():
        return np.zeros(0, dtype=DETECTION_DTYPE)

    background = estimate_background(np.where(valid, data, 0.0), valid, params.background_box_px)
    resid = np.where(valid, data - background, 0.0)
    noise = 1.4826 * float(np.median(np.abs(resid[valid])))
    if not np.isfinite(noise) or noise <= 0:
        raise ValueError(f"{exposure.name}: could not estimate noise")

    kernel = _gaussian_kernel(params.psf_sigma_px)
    weight = _separable_smooth(valid.astype(float), kernel)
    smoothed = _separable_smooth(resid, kernel) / np.maximum(weight, 1e-12)
    core = _erode(valid, params.edge_margin_px)

    # Noise of the smoothed image, measured from its robust scatter over valid pixels.
    smooth_noise = 1.4826 * float(np.median(np.abs(smoothed[core] - np.median(smoothed[core]))))
    if smooth_noise <= 0:
        raise ValueError(f"{exposure.name}: smoothed noise is zero")
    threshold = params.snr_threshold * smooth_noise

    work = np.where(core, smoothed, -np.inf)
    neighbourhood = np.full(work.shape, -np.inf)
    padded = np.pad(work, 1, constant_values=-np.inf)
    for dy in (0, 1, 2):
        for dx in (0, 1, 2):
            neighbourhood = np.maximum(neighbourhood, padded[dy : dy + work.shape[0], dx : dx + work.shape[1]])
    is_peak = (work >= neighbourhood) & (work > threshold)
    peaks_y, peaks_x = np.nonzero(is_peak)

    half = params.centroid_half_width_px
    rows: list[tuple[float, float, float, float, float]] = []
    for py, px in zip(peaks_y, peaks_x):
        measured = _measure(resid, valid, int(py), int(px), half)
        if measured is None:
            continue
        cx, cy, elongation, flux = measured
        if elongation > params.max_elongation:
            continue
        rows.append((cx, cy, float(smoothed[py, px] / smooth_noise), flux, elongation))

    out = np.zeros(len(rows), dtype=DETECTION_DTYPE)
    if rows:
        out[:] = np.array(rows, dtype=DETECTION_DTYPE)
    return out
