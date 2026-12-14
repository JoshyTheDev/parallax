"""Comparison of linked tracklets with a reference ephemeris.

A reference ephemeris is used only after linking, to label tracklets as known
objects and to report how far they lie from the predicted position. Detection
and linking never use it.
"""

from __future__ import annotations

from pathlib import Path

import numpy as np
from astropy.time import Time


class Ephemeris:
    """Time-ordered (RA, Dec) positions read from a CSV with columns utc_iso, ra_deg, dec_deg."""

    def __init__(self, mjd_utc: np.ndarray, ra_deg: np.ndarray, dec_deg: np.ndarray, source: str) -> None:
        order = np.argsort(mjd_utc)
        self.mjd_utc = np.asarray(mjd_utc, dtype=float)[order]
        self.ra_deg = np.unwrap(np.radians(np.asarray(ra_deg, dtype=float)[order]))
        self.dec_deg = np.asarray(dec_deg, dtype=float)[order]
        self.source = source

    @classmethod
    def from_csv(cls, path: str | Path) -> "Ephemeris":
        path = Path(path)
        rows = [
            line.strip().split(",")
            for line in path.read_text(encoding="utf-8").splitlines()
            if line.strip() and not line.startswith("#") and not line.startswith("utc_iso")
        ]
        if not rows:
            raise ValueError(f"{path}: no ephemeris rows")
        iso = [r[0] for r in rows]
        mjd = Time(iso, format="isot", scale="utc").mjd
        ra = np.array([float(r[1]) for r in rows])
        dec = np.array([float(r[2]) for r in rows])
        return cls(np.asarray(mjd), ra, dec, source=path.name)

    def position_at_mjd(self, mjd_utc: float) -> tuple[float, float]:
        """Linear interpolation of the ephemeris. Raises if the time lies outside its span."""
        if not (self.mjd_utc[0] <= mjd_utc <= self.mjd_utc[-1]):
            raise ValueError(
                f"time {mjd_utc:.5f} lies outside the ephemeris span "
                f"{self.mjd_utc[0]:.5f}-{self.mjd_utc[-1]:.5f} ({self.source})"
            )
        ra = float(np.interp(mjd_utc, self.mjd_utc, self.ra_deg)) % (2 * np.pi)
        dec = float(np.interp(mjd_utc, self.mjd_utc, self.dec_deg))
        return float(np.degrees(ra)), dec

    def covers(self, mjd_utc: float) -> bool:
        return bool(self.mjd_utc[0] <= mjd_utc <= self.mjd_utc[-1])
