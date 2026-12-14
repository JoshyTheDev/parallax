"""Generate a SYNTHETIC test dataset with known truth.

The output is not an astronomical observation. Stars, noise, a masked gap and a
moving point source are simulated so the pipeline can be tested offline with a
known answer. Every file written here carries ``OBJECT = 'SYNTHETIC ...'`` in
its header, and the truth is written to ``truth.json``.
"""

from __future__ import annotations

import json
from pathlib import Path

import numpy as np
from astropy.io import fits
from astropy.time import Time
from astropy.wcs import WCS

from .align import inverse_gnomonic

PIXEL_SCALE_ARCSEC = 0.25
DEFAULT_TAI_MINUS_UTC_S = 34.0
SYNTHETIC_LABEL = "SYNTHETIC TEST DATA - NOT AN ASTRONOMICAL OBSERVATION"


def _make_wcs(ny: int, nx: int, ra0: float, dec0: float) -> WCS:
    w = WCS(naxis=2)
    w.wcs.ctype = ["RA---TAN", "DEC--TAN"]
    w.wcs.crval = [ra0, dec0]
    w.wcs.crpix = [(nx + 1) / 2.0, (ny + 1) / 2.0]
    w.wcs.cdelt = [-PIXEL_SCALE_ARCSEC / 3600.0, PIXEL_SCALE_ARCSEC / 3600.0]
    return w


def generate_synthetic_dataset(
    out_dir: str | Path,
    seed: int = 1,
    n_exposures: int = 4,
    size: int = 256,
    n_stars: int = 250,
    background: float = 100.0,
    noise_sigma: float = 5.0,
    psf_sigma_px: float = 1.6,
    object_flux: float = 400.0,
    rate_arcsec_per_hour: float = 25.0,
    position_angle_deg: float = 230.0,
    cadence_minutes: float = 15.0,
    start_utc_mjd: float = 55452.4,
) -> dict:
    """Write ``n_exposures`` FITS files, ``truth.json`` and ``truth_ephemeris.csv``."""
    out = Path(out_dir)
    out.mkdir(parents=True, exist_ok=True)
    rng = np.random.default_rng(seed)
    ra0, dec0 = 180.0, 0.0
    wcs = _make_wcs(size, size, ra0, dec0)

    # Static stars: positions in pixels, power-law fluxes.
    sx = rng.uniform(0, size, n_stars)
    sy = rng.uniform(0, size, n_stars)
    sflux = 60.0 * (1.0 - rng.uniform(0, 1, n_stars)) ** (-1.0 / 1.5)
    yy, xx = np.mgrid[0:size, 0:size].astype(float)

    def psf(cx: float, cy: float, flux: float) -> np.ndarray:
        s2 = psf_sigma_px**2
        return flux / (2 * np.pi * s2) * np.exp(-((xx - cx) ** 2 + (yy - cy) ** 2) / (2 * s2))

    static = np.zeros((size, size))
    for x0, y0, f in zip(sx, sy, sflux):
        if x0 < -20 or x0 > size + 20 or y0 < -20 or y0 > size + 20:
            continue
        static += psf(x0, y0, f)

    # Track of the moving source: constant tangent-plane velocity.
    speed = rate_arcsec_per_hour / 3600.0
    pa = np.radians(position_angle_deg)
    vxi, veta = speed * np.sin(pa), speed * np.cos(pa)  # arcsec per second
    centre_xi, centre_eta = 0.0, 0.0
    cadence_s = cadence_minutes * 60.0
    times = np.arange(n_exposures) * cadence_s
    t_mid = times.mean()
    xi_track = centre_xi + vxi * (times - t_mid)
    eta_track = centre_eta + veta * (times - t_mid)

    truth_rows = []
    gap = np.zeros((size, size), dtype=bool)
    gap[: size // 3, :] = True  # emulate an unobserved band
    files = []
    for k in range(n_exposures):
        img = background + static + rng.normal(0.0, noise_sigma, (size, size))
        # The WCS has a negative RA step, so pixel x increases toward decreasing xi.
        centre_px = (size - 1) / 2.0
        px_x = centre_px - xi_track[k] / PIXEL_SCALE_ARCSEC
        px_y = centre_px + eta_track[k] / PIXEL_SCALE_ARCSEC
        img += psf(px_x, px_y, object_flux)
        img[gap] = np.nan
        mjd_utc = start_utc_mjd + times[k] / 86400.0
        hdu = fits.PrimaryHDU(img.astype(np.float32))
        hdr = hdu.header
        for key, value in wcs.to_header().items():
            hdr[key] = value
        hdr["OBJECT"] = "SYNTHETIC"
        hdr["COMMENT"] = SYNTHETIC_LABEL
        hdr["FILTER"] = "r"
        hdr["EXPTIME"] = 40.0
        # Store the TAI time, as the archive does, so the UTC conversion is exercised.
        hdr["MJD-OBS"] = mjd_utc + DEFAULT_TAI_MINUS_UTC_S / 86400.0
        name = f"synthetic_{k + 1:02d}.fits"
        hdu.writeto(out / name, overwrite=True)
        files.append(name)
        ra_k, dec_k = inverse_gnomonic(xi_track[k], eta_track[k], ra0, dec0)
        truth_rows.append({"file": name, "mjd_utc": mjd_utc, "ra_deg": float(ra_k), "dec_deg": float(dec_k)})

    truth = {
        "label": SYNTHETIC_LABEL,
        "seed": seed,
        "moving_source": {
            "rate_arcsec_per_hour": rate_arcsec_per_hour,
            "position_angle_deg": position_angle_deg,
            "exposures": truth_rows,
        },
        "pixel_scale_arcsec": PIXEL_SCALE_ARCSEC,
        "tai_minus_utc_s": DEFAULT_TAI_MINUS_UTC_S,
    }
    (out / "truth.json").write_text(json.dumps(truth, indent=2) + "\n", encoding="utf-8")
    with (out / "truth_ephemeris.csv").open("w", encoding="utf-8") as fh:
        fh.write("# SYNTHETIC ephemeris of the simulated source. Not an observation of a real object.\n")
        fh.write("utc_iso,ra_deg,dec_deg\n")
        for row in truth_rows:
            fh.write(_csv_utc_row(row["mjd_utc"], row["ra_deg"], row["dec_deg"]))
    return truth


def _csv_utc_row(mjd_utc: float, ra: float, dec: float) -> str:
    iso = Time(mjd_utc, format="mjd", scale="utc").isot
    return f"{iso},{ra:.8f},{dec:.8f}\n"
