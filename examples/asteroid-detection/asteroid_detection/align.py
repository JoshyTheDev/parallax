"""Registration of detections from several exposures onto one tangent plane.

Each exposure's WCS maps its pixels to sky coordinates. Those coordinates are
projected onto a gnomonic (tangent) plane centred on the field, so that a
straight-line motion appears as a straight line in arcseconds. Small residual
offsets between exposures are then removed using the static stars: most
sources are stars, and the median displacement of nearest neighbours is a
robust estimate of the frame-to-frame shift. A moving object is not used,
because its displacement between exposures exceeds the matching radius.
"""

from __future__ import annotations

import numpy as np

from .exposures import Exposure

ARCSEC_PER_DEG = 3600.0


def gnomonic(ra_deg, dec_deg, ra0_deg: float, dec0_deg: float) -> tuple[np.ndarray, np.ndarray]:
    """Project sky positions onto a tangent plane. Returns (xi, eta) in arcseconds."""
    ra = np.radians(np.asarray(ra_deg, dtype=float))
    dec = np.radians(np.asarray(dec_deg, dtype=float))
    ra0 = np.radians(ra0_deg)
    dec0 = np.radians(dec0_deg)
    dra = ra - ra0
    cos_c = np.sin(dec0) * np.sin(dec) + np.cos(dec0) * np.cos(dec) * np.cos(dra)
    xi = np.cos(dec) * np.sin(dra) / cos_c
    eta = (np.cos(dec0) * np.sin(dec) - np.sin(dec0) * np.cos(dec) * np.cos(dra)) / cos_c
    return np.degrees(xi) * ARCSEC_PER_DEG, np.degrees(eta) * ARCSEC_PER_DEG


def inverse_gnomonic(xi_arcsec, eta_arcsec, ra0_deg: float, dec0_deg: float) -> tuple[np.ndarray, np.ndarray]:
    """Convert tangent-plane offsets (arcsec) back to (ra, dec) in degrees."""
    xi = np.radians(np.asarray(xi_arcsec, dtype=float) / ARCSEC_PER_DEG)
    eta = np.radians(np.asarray(eta_arcsec, dtype=float) / ARCSEC_PER_DEG)
    ra0 = np.radians(ra0_deg)
    dec0 = np.radians(dec0_deg)
    rho = np.hypot(xi, eta)
    c = np.arctan(rho)
    with np.errstate(invalid="ignore", divide="ignore"):
        dec = np.arcsin(np.cos(c) * np.sin(dec0) + np.where(rho > 0, eta * np.sin(c) * np.cos(dec0) / rho, 0.0))
    ra = ra0 + np.arctan2(
        xi * np.sin(c),
        rho * np.cos(dec0) * np.cos(c) - eta * np.sin(dec0) * np.sin(c),
    )
    return np.degrees(ra) % 360.0, np.degrees(dec)


def field_centre(exposures: list[Exposure]) -> tuple[float, float]:
    """Sky position of the centre of the first exposure, used as the tangent point."""
    first = exposures[0]
    ny, nx = first.data.shape
    ra, dec = first.wcs.all_pix2world((nx - 1) / 2.0, (ny - 1) / 2.0, 0)
    return float(ra), float(dec)


def refine_offsets(
    xi: list[np.ndarray],
    eta: list[np.ndarray],
    snr: list[np.ndarray],
    reference: int = 0,
    bright_count: int = 80,
    match_radius_arcsec: float = 1.0,
    iterations: int = 3,
) -> np.ndarray:
    """Estimate a per-exposure (dxi, deta) shift that aligns static stars to the reference.

    Only the ``bright_count`` strongest detections of each exposure are used, and
    a pair counts only if it lies within ``match_radius_arcsec`` after the
    current shift. Returns an array of shape (n_exposures, 2).
    """
    n = len(xi)
    offsets = np.zeros((n, 2))
    ref_xy = np.column_stack([xi[reference], eta[reference]])
    for k in range(n):
        if k == reference or ref_xy.size == 0:
            continue
        order = np.argsort(snr[k])[::-1][:bright_count]
        pts = np.column_stack([xi[k][order], eta[k][order]])
        shift = np.zeros(2)
        for _ in range(iterations):
            moved = pts + shift
            if moved.size == 0:
                break
            dist = np.hypot(moved[:, None, 0] - ref_xy[None, :, 0], moved[:, None, 1] - ref_xy[None, :, 1])
            nearest = dist.argmin(axis=1)
            matched = dist[np.arange(len(moved)), nearest] < match_radius_arcsec
            if matched.sum() < 5:
                break
            resid = ref_xy[nearest[matched]] - moved[matched]
            shift = shift + np.median(resid, axis=0)
        offsets[k] = shift
    return offsets
