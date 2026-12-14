"""Loading single-exposure FITS images with World Coordinate System (WCS) solutions."""

from __future__ import annotations

import warnings
from dataclasses import dataclass
from pathlib import Path

import numpy as np
from astropy.io import fits
from astropy.wcs import WCS

# TAI - UTC was 34 s between 1 January 2009 and 30 June 2012, which covers the
# Pan-STARRS1 example epoch (13 September 2010). Headers in this example store
# MJD-OBS on the TAI scale, so 34 s is subtracted to obtain UTC.
DEFAULT_TAI_MINUS_UTC_S = 34.0


@dataclass
class Exposure:
    """One calibrated image with its metadata and sky solution."""

    name: str
    path: Path
    data: np.ndarray  # float64, NaN where there is no valid data
    wcs: WCS
    mjd_utc: float
    exptime_s: float
    filter_name: str
    object_name: str = ""
    flags: np.ndarray | None = None  # True where the archive warp mask sets any bit

    @property
    def valid(self) -> np.ndarray:
        return np.isfinite(self.data)

    def flagged_near(self, x: float, y: float, radius: int = 3) -> bool:
        """True if any pixel within ``radius`` of (x, y) carries a warp-mask flag."""
        if self.flags is None:
            return False
        ny, nx = self.flags.shape
        ix, iy = int(round(float(x))), int(round(float(y)))
        window = self.flags[max(0, iy - radius):min(ny, iy + radius + 1),
                            max(0, ix - radius):min(nx, ix + radius + 1)]
        return bool(window.any())


def load_exposure(path: str | Path, tai_minus_utc_s: float = DEFAULT_TAI_MINUS_UTC_S) -> Exposure:
    """Read a single-exposure image, its WCS and its mid-exposure time.

    The image must contain a 2D array in the primary HDU. ``MJD-OBS`` is
    interpreted on the TAI scale and converted to UTC with ``tai_minus_utc_s``.
    Pixels that the archive left blank (NaN) are treated as invalid.
    """
    path = Path(path)
    with fits.open(path, memmap=False) as hdul:
        header = hdul[0].header
        data = np.array(hdul[0].data, dtype=np.float64)
    if data.ndim != 2:
        raise ValueError(f"{path.name}: expected a 2D image, found shape {data.shape}")
    with warnings.catch_warnings():
        # Archive WCS headers use deprecated PCi_j keywords; the solution itself is valid.
        warnings.simplefilter("ignore")
        wcs = WCS(header)
    if "MJD-OBS" not in header:
        raise ValueError(f"{path.name}: missing MJD-OBS keyword")
    mjd_utc = float(header["MJD-OBS"]) - tai_minus_utc_s / 86400.0
    exptime = float(header.get("EXPTIME", np.nan))
    filter_name = str(header.get("FILTER", "")).strip() or _filter_from_name(path.name)
    flags = _load_flags(path, data.shape)
    return Exposure(
        flags=flags,
        name=path.stem,
        path=path,
        data=data,
        wcs=wcs,
        mjd_utc=mjd_utc,
        exptime_s=exptime,
        filter_name=filter_name,
        object_name=str(header.get("OBJECT", "")).strip(),
    )


def _load_flags(path: Path, shape: tuple[int, int]) -> np.ndarray | None:
    """Read the warp mask stored next to the image as ``mask_<image name>``, if present.

    In the archive masks, NaN means no flag and any finite non-zero value is a bit
    field that marks a pixel as affected (for example masked, bad or saturated).
    """
    mask_path = path.with_name("mask_" + path.name)
    if not mask_path.exists():
        return None
    with fits.open(mask_path, memmap=False) as hdul:
        mask = np.array(hdul[0].data, dtype=np.float64)
    if mask.shape != shape:
        raise ValueError(f"{mask_path.name}: mask shape does not match the image")
    return np.isfinite(mask) & (mask != 0)


def _filter_from_name(name: str) -> str:
    """Infer a filter letter from names such as ``...wrp.r.55452_48303.fits``."""
    parts = name.split(".")
    for token in parts:
        if token in {"g", "r", "i", "z", "y"}:
            return token
    return "unknown"


def load_exposures(paths: list[str | Path], tai_minus_utc_s: float = DEFAULT_TAI_MINUS_UTC_S) -> list[Exposure]:
    """Load several exposures and sort them by mid-exposure time."""
    exposures = [load_exposure(p, tai_minus_utc_s) for p in paths]
    if len(exposures) < 2:
        raise ValueError("at least two exposures are required to detect motion")
    return sorted(exposures, key=lambda e: e.mjd_utc)
