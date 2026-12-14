"""End-to-end run: detect, register, screen, link, control and validate."""

from __future__ import annotations

from dataclasses import dataclass, field, replace

import numpy as np

from .align import field_centre, gnomonic, inverse_gnomonic, refine_offsets
from .detect import DetectionParams, detect_sources
from .exposures import Exposure
from .link import LinkParams, Tracklet, _fit_tracklet, link_detections
from .screen import bright_halo_mask, static_mask
from .validate import Ephemeris

KNOWN_RECOVERY = "known-object recovery"
CANDIDATE = "moving-object candidate"
VALIDATED = "validated"
DIAGNOSTIC = "diagnostic"


@dataclass(frozen=True)
class RunConfig:
    detection: DetectionParams = field(default_factory=DetectionParams)
    link: LinkParams = field(default_factory=LinkParams)
    bright_snr: float = 200.0
    halo_radius_px: float = 15.0
    static_radius_arcsec: float = 0.5
    known_match_arcsec: float = 5.0
    controls: int = 1000
    control_min_shift_arcsec: float = 20.0
    control_max_shift_arcsec: float = 60.0
    seed: int = 0


@dataclass
class ExposureResult:
    exposure: Exposure
    detections: np.ndarray  # all detections, pixel coordinates
    xi: np.ndarray  # registered tangent-plane positions (arcsec), all detections
    eta: np.ndarray
    screened: np.ndarray  # reason code per detection: "", "bright_halo", "static"


@dataclass
class TrackletResult:
    tracklet_id: str
    tracklet: Tracklet
    members: list[tuple[int, int]]  # (exposure index, index into ExposureResult.detections)
    ra_deg: float
    dec_deg: float
    mjd_utc_mid: float
    known_name: str
    known_separation_arcsec: float
    classification: str
    min_edge_distance_px: float = float('nan')
    flagged_exposures: tuple[str, ...] = ()  # exposures whose warp mask flags a member
    validation_status: str = VALIDATED  # "diagnostic" if any member is flagged
    validated_fit: Tracklet | None = None  # straight-line fit to unflagged members only


@dataclass
class RunResult:
    config: RunConfig
    centre_ra_deg: float
    centre_dec_deg: float
    offsets_arcsec: np.ndarray
    exposures: list[ExposureResult]
    tracklets: list[TrackletResult]
    control_counts: list[int]
    known_name: str | None
    synthetic: bool


def _register(exposures: list[Exposure], config: RunConfig, centre: tuple[float, float]):
    ra0, dec0 = centre
    detections = [detect_sources(e, config.detection) for e in exposures]
    xi, eta, snr = [], [], []
    for exp, det in zip(exposures, detections):
        ra, dec = exp.wcs.all_pix2world(det["x"], det["y"], 0)
        x, y = gnomonic(ra, dec, ra0, dec0)
        xi.append(np.asarray(x, dtype=float))
        eta.append(np.asarray(y, dtype=float))
        snr.append(det["snr"])
    offsets = refine_offsets(xi, eta, snr)
    xi = [x + o[0] for x, o in zip(xi, offsets)]
    eta = [y + o[1] for y, o in zip(eta, offsets)]
    return detections, xi, eta, snr, offsets


def run_pipeline(
    exposures: list[Exposure],
    config: RunConfig = RunConfig(),
    ephemeris: Ephemeris | None = None,
    known_name: str | None = None,
    synthetic: bool = False,
) -> RunResult:
    """Run the full analysis. The ephemeris is used only to label results after linking."""
    centre_ra, centre_dec = field_centre(exposures)
    detections, xi, eta, snr, offsets = _register(exposures, config, (centre_ra, centre_dec))

    halo = bright_halo_mask(
        [d["x"] for d in detections],
        [d["y"] for d in detections],
        snr,
        bright_snr=config.bright_snr,
        radius_px=config.halo_radius_px,
    )
    static = static_mask(xi, eta, radius_arcsec=config.static_radius_arcsec)
    reasons = []
    keep = []
    for h, s in zip(halo, static):
        reason = np.where(h, "bright_halo", np.where(s, "static", ""))
        reasons.append(reason)
        keep.append(~(h | s))

    kept_index = [np.nonzero(k)[0] for k in keep]
    t0 = exposures[0].mjd_utc
    times = np.array([(e.mjd_utc - t0) * 86400.0 for e in exposures])
    xi_k = [x[k] for x, k in zip(xi, keep)]
    eta_k = [y[k] for y, k in zip(eta, keep)]
    snr_k = [s[k] for s, k in zip(snr, keep)]

    raw = link_detections(xi_k, eta_k, times, snr_k, config.link)
    pos_k = [np.column_stack([x, y]) for x, y in zip(xi_k, eta_k)]
    tracklets = [
        _to_result(
            tr, i, kept_index, detections, exposures, centre_ra, centre_dec, t0, ephemeris, config, known_name,
            pos_k, snr_k, times,
        )
        for i, tr in enumerate(raw, start=1)
    ]

    rng = np.random.default_rng(config.seed)
    control_counts = []
    for _ in range(config.controls):
        shifted_xi, shifted_eta = [], []
        for x, y in zip(xi_k, eta_k):
            radius = rng.uniform(config.control_min_shift_arcsec, config.control_max_shift_arcsec)
            angle = rng.uniform(0.0, 2.0 * np.pi)
            shifted_xi.append(x + radius * np.cos(angle))
            shifted_eta.append(y + radius * np.sin(angle))
        control_counts.append(len(link_detections(shifted_xi, shifted_eta, times, snr_k, config.link)))

    exposure_results = [
        ExposureResult(exposure=e, detections=d, xi=x, eta=y, screened=r)
        for e, d, x, y, r in zip(exposures, detections, xi, eta, reasons)
    ]
    return RunResult(
        config=config,
        centre_ra_deg=centre_ra,
        centre_dec_deg=centre_dec,
        offsets_arcsec=offsets,
        exposures=exposure_results,
        tracklets=tracklets,
        control_counts=control_counts,
        known_name=known_name,
        synthetic=synthetic,
    )


def _to_result(
    tr: Tracklet,
    index: int,
    kept_index: list[np.ndarray],
    detections: list[np.ndarray],
    exposures: list[Exposure],
    centre_ra: float,
    centre_dec: float,
    t0: float,
    ephemeris: Ephemeris | None,
    config: RunConfig,
    known_name: str | None,
    pos_k: list[np.ndarray],
    snr_k: list[np.ndarray],
    times: np.ndarray,
) -> TrackletResult:
    members = [(e, int(kept_index[e][i])) for e, i in sorted(tr.members.items())]
    flagged = [
        exposures[e].name
        for e, idx in members
        if exposures[e].flagged_near(detections[e][idx]["x"], detections[e][idx]["y"])
    ]
    # Members of the linked tracklet that are not flagged by the warp mask (kept-row indices).
    clean: dict[int, int] = {}
    for e, row in tr.members.items():
        det = detections[e][int(kept_index[e][row])]
        if not exposures[e].flagged_near(det["x"], det["y"]):
            clean[e] = row
    validated_fit = (
        _fit_tracklet(clean, pos_k, times, snr_k, replace(config.link, min_exposures=3))
        if len(clean) >= 3 else None
    )
    ra, dec = inverse_gnomonic(tr.xi0, tr.eta0, centre_ra, centre_dec)
    mjd_mid = t0 + tr.t_ref / 86400.0
    separation = float("nan")
    classification = CANDIDATE
    name = ""
    if ephemeris is not None and ephemeris.covers(mjd_mid):
        eph_ra, eph_dec = ephemeris.position_at_mjd(mjd_mid)
        ex, ey = gnomonic(eph_ra, eph_dec, centre_ra, centre_dec)
        separation = float(np.hypot(tr.xi0 - float(ex), tr.eta0 - float(ey)))
        if separation <= config.known_match_arcsec:
            classification = KNOWN_RECOVERY
            name = known_name or ""
    edge = _min_edge(members, detections, exposures)
    return TrackletResult(
        tracklet_id=f"T{index:03d}",
        tracklet=tr,
        members=members,
        ra_deg=float(ra),
        dec_deg=float(dec),
        mjd_utc_mid=float(mjd_mid),
        known_name=name,
        known_separation_arcsec=separation,
        classification=classification,
        min_edge_distance_px=edge,
        flagged_exposures=tuple(flagged),
        validation_status=DIAGNOSTIC if flagged else VALIDATED,
        validated_fit=validated_fit,
    )




def _min_edge(members: list[tuple[int, int]], detections: list[np.ndarray], exposures: list[Exposure]) -> float:
    """Smallest distance in pixels from any member detection to its frame boundary."""
    best = float("inf")
    for e, idx in members:
        ny, nx = exposures[e].data.shape
        det = detections[e][idx]
        best = min(best, float(det["x"]), float(det["y"]), nx - 1 - float(det["x"]), ny - 1 - float(det["y"]))
    return best
