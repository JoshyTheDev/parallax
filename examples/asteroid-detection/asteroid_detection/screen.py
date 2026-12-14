"""Removal of detections that cannot be moving-object candidates.

Two screens run before linking:

* **Bright-source halos.** Detections within a fixed pixel radius of a very
  bright source are removed. Halos and saturation residuals of bright stars
  produce many local maxima that move from exposure to exposure.
* **Static sources.** A detection that has a counterpart within a few
  arcseconds in another exposure is treated as a stationary source (a star or
  a fixed artefact). Moving objects in these exposures travel several
  arcseconds between consecutive frames, so they are not removed.
"""

from __future__ import annotations

import numpy as np


def bright_halo_mask(
    xs: list[np.ndarray],
    ys: list[np.ndarray],
    snrs: list[np.ndarray],
    bright_snr: float = 200.0,
    radius_px: float = 15.0,
) -> list[np.ndarray]:
    """Return one boolean array per exposure: True where the detection lies near a bright source."""
    masks = []
    bright_points = [
        np.column_stack([x[s >= bright_snr], y[s >= bright_snr]]) for x, y, s in zip(xs, ys, snrs)
    ]
    for x, y in zip(xs, ys):
        mask = np.zeros(len(x), dtype=bool)
        points = np.column_stack([x, y])
        for centres in bright_points:
            if len(centres) == 0 or len(points) == 0:
                continue
            dist = np.hypot(points[:, None, 0] - centres[None, :, 0], points[:, None, 1] - centres[None, :, 1])
            mask |= (dist < radius_px).any(axis=1)
        masks.append(mask)
    return masks


def static_mask(
    xi: list[np.ndarray],
    eta: list[np.ndarray],
    radius_arcsec: float = 0.5,
) -> list[np.ndarray]:
    """Return one boolean array per exposure: True where a detection repeats in another exposure."""
    masks = []
    for e, (x, y) in enumerate(zip(xi, eta)):
        mask = np.zeros(len(x), dtype=bool)
        points = np.column_stack([x, y])
        for f, (x2, y2) in enumerate(zip(xi, eta)):
            if f == e or len(x2) == 0 or len(points) == 0:
                continue
            other = np.column_stack([x2, y2])
            dist = np.hypot(points[:, None, 0] - other[None, :, 0], points[:, None, 1] - other[None, :, 1])
            mask |= (dist < radius_arcsec).any(axis=1)
        masks.append(mask)
    return masks
