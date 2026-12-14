"""Linking detections into straight-line tracklets across exposures.

Every pair of detections from two different exposures defines a candidate
constant velocity on the tangent plane. The candidate is accepted when the
implied position in the other exposures is matched by a detection within a
positional tolerance. Candidates are ranked by number of matched exposures and
then by signal-to-noise, and each detection may belong to only one tracklet.

Stars have zero velocity after alignment and are removed by the minimum-rate
requirement. The method uses no catalogue or ephemeris.
"""

from __future__ import annotations

from dataclasses import dataclass, field

import numpy as np


@dataclass(frozen=True)
class LinkParams:
    min_rate_arcsec_per_hour: float = 2.0
    max_rate_arcsec_per_hour: float = 3600.0
    match_tolerance_arcsec: float = 0.6
    fit_tolerance_arcsec: float = 0.8
    min_exposures: int = 4


@dataclass
class Tracklet:
    members: dict[int, int]  # exposure index -> detection row (within that exposure)
    xi0: float  # fitted position at t_ref, arcsec
    eta0: float
    vxi: float  # fitted velocity, arcsec per second
    veta: float
    t_ref: float  # seconds (relative to the first exposure)
    rms_arcsec: float
    mean_snr: float
    rate_arcsec_per_hour: float = field(init=False)
    position_angle_deg: float = field(init=False)

    def __post_init__(self) -> None:
        speed = float(np.hypot(self.vxi, self.veta))
        self.rate_arcsec_per_hour = speed * 3600.0
        # Position angle measured from north (+eta) through east (+xi).
        self.position_angle_deg = float(np.degrees(np.arctan2(self.vxi, self.veta)) % 360.0)

    @property
    def n_exposures(self) -> int:
        return len(self.members)

    def position_at(self, t: float) -> tuple[float, float]:
        return self.xi0 + self.vxi * (t - self.t_ref), self.eta0 + self.veta * (t - self.t_ref)


def _nearest_within(points: np.ndarray, targets: np.ndarray, tol: float) -> tuple[np.ndarray, np.ndarray]:
    """For each target point, index of the nearest point and whether it is within tol."""
    if len(points) == 0 or len(targets) == 0:
        return np.full(len(targets), -1), np.zeros(len(targets), dtype=bool)
    best = np.full(len(targets), -1)
    matched = np.zeros(len(targets), dtype=bool)
    chunk = 20000
    for start in range(0, len(targets), chunk):
        sl = slice(start, start + chunk)
        dx = targets[sl, None, 0] - points[None, :, 0]
        dy = targets[sl, None, 1] - points[None, :, 1]
        dist = np.hypot(dx, dy)
        idx = dist.argmin(axis=1)
        best[sl] = idx
        matched[sl] = dist[np.arange(dist.shape[0]), idx] <= tol
    return best, matched


def link_detections(
    xi: list[np.ndarray],
    eta: list[np.ndarray],
    times: np.ndarray,
    snr: list[np.ndarray],
    params: LinkParams = LinkParams(),
) -> list[Tracklet]:
    """Link aligned detections into tracklets.

    ``xi``, ``eta`` and ``snr`` hold one array per exposure. ``times`` gives the
    mid-exposure time of each exposure in seconds, in the same order.
    """
    n_exp = len(xi)
    pos = [np.column_stack([xi[e], eta[e]]) for e in range(n_exp)]
    counts = [len(p) for p in pos]
    if sum(counts) == 0:
        return []

    min_speed = params.min_rate_arcsec_per_hour / 3600.0
    max_speed = params.max_rate_arcsec_per_hour / 3600.0

    # Hypotheses from pairs of detections in different exposures (earlier -> later).
    blocks: list[np.ndarray] = []
    for a in range(n_exp):
        for b in range(a + 1, n_exp):
            if counts[a] == 0 or counts[b] == 0:
                continue
            ia, ib = np.meshgrid(np.arange(counts[a]), np.arange(counts[b]), indexing="ij")
            ia = ia.ravel()
            ib = ib.ravel()
            dt = times[b] - times[a]
            v = (pos[b][ib] - pos[a][ia]) / dt
            speed = np.hypot(v[:, 0], v[:, 1])
            keep = (speed >= min_speed) & (speed <= max_speed)
            block = np.column_stack([
                np.full(keep.sum(), a),
                ia[keep],
                np.full(keep.sum(), b),
                ib[keep],
                v[keep, 0],
                v[keep, 1],
            ])
            blocks.append(block)
    if not blocks:
        return []
    hyp = np.vstack(blocks).astype(float)
    n_hyp = len(hyp)

    # membership[h, e] = detection index in exposure e for hypothesis h, or -1.
    membership = np.full((n_hyp, n_exp), -1, dtype=np.int64)
    membership[np.arange(n_hyp), hyp[:, 0].astype(int)] = hyp[:, 1].astype(int)
    membership[np.arange(n_hyp), hyp[:, 2].astype(int)] = hyp[:, 3].astype(int)

    # Anchor position and velocity for each hypothesis (from its first detection).
    anchor_exp = hyp[:, 0].astype(int)
    anchor_idx = hyp[:, 1].astype(int)
    anchor = np.array([pos[e][i] for e, i in zip(anchor_exp, anchor_idx)])
    velocity = hyp[:, 4:6]
    anchor_t = times[anchor_exp]

    for e in range(n_exp):
        others = membership[:, e] < 0
        if not others.any() or counts[e] == 0:
            continue
        sel = np.nonzero(others)[0]
        predicted = anchor[sel] + velocity[sel] * (times[e] - anchor_t[sel])[:, None]
        best, ok = _nearest_within(pos[e], predicted, params.match_tolerance_arcsec)
        membership[sel[ok], e] = best[ok]

    n_matched = (membership >= 0).sum(axis=1)
    usable = np.nonzero(n_matched >= params.min_exposures)[0]
    if usable.size == 0:
        return []

    snr_sum = np.array([
        sum(snr[e][membership[h, e]] for e in range(n_exp) if membership[h, e] >= 0) for h in usable
    ])
    order = usable[np.lexsort((-snr_sum, -n_matched[usable]))]

    used = [np.zeros(counts[e], dtype=bool) for e in range(n_exp)]
    tracklets: list[Tracklet] = []
    for h in order:
        members = {e: int(membership[h, e]) for e in range(n_exp) if membership[h, e] >= 0}
        if any(used[e][i] for e, i in members.items()):
            continue
        fitted = _fit_tracklet(members, pos, times, snr, params)
        if fitted is None:
            continue
        for e, i in fitted.members.items():
            used[e][i] = True
        tracklets.append(fitted)
    return tracklets


def _fit_tracklet(
    members: dict[int, int],
    pos: list[np.ndarray],
    times: np.ndarray,
    snr: list[np.ndarray],
    params: LinkParams,
) -> Tracklet | None:
    """Least-squares straight-line fit; drops members that deviate beyond the fit tolerance."""
    current = dict(members)
    for _ in range(3):
        exps = sorted(current)
        t = np.array([times[e] for e in exps])
        p = np.array([pos[e][current[e]] for e in exps])
        t_ref = float(t.mean())
        design = np.column_stack([np.ones_like(t), t - t_ref])
        coef, *_ = np.linalg.lstsq(design, p, rcond=None)
        resid = p - design @ coef
        dist = np.hypot(resid[:, 0], resid[:, 1])
        if dist.max() <= params.fit_tolerance_arcsec:
            rms = float(np.sqrt(np.mean(dist**2)))
            mean_snr = float(np.mean([snr[e][current[e]] for e in exps]))
            if len(exps) < params.min_exposures:
                return None
            return Tracklet(
                members=current,
                xi0=float(coef[0, 0]),
                eta0=float(coef[0, 1]),
                vxi=float(coef[1, 0]),
                veta=float(coef[1, 1]),
                t_ref=t_ref,
                rms_arcsec=rms,
                mean_snr=mean_snr,
            )
        worst = exps[int(np.argmax(dist))]
        del current[worst]
        if len(current) < params.min_exposures:
            return None
    return None
