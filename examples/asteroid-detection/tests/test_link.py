import numpy as np

from asteroid_detection.link import LinkParams, link_detections


def _scene(seed=0, n_noise=25):
    """Static stars, one moving track through four exposures, and random false detections."""
    rng = np.random.default_rng(seed)
    times = np.array([0.0, 900.0, 1800.0, 2700.0])
    stars = rng.uniform(-60, 60, size=(30, 2))
    v = np.array([6.0, -4.0]) / 3600.0  # arcsec per second, about 18 arcsec/h
    track_start = np.array([-20.0, 10.0])
    xi, eta, snr = [], [], []
    for t in times:
        pts = [stars]
        track = track_start + v * t
        pts.append(track[None, :])
        pts.append(rng.uniform(-60, 60, size=(n_noise, 2)))
        allp = np.vstack(pts)
        xi.append(allp[:, 0])
        eta.append(allp[:, 1])
        snr.append(np.r_[np.full(len(stars), 20.0), 12.0, np.full(n_noise, 6.0)])
    return xi, eta, times, snr, v, track_start


def test_recovers_moving_track_and_ignores_stars():
    xi, eta, times, snr, v, start = _scene()
    tracklets = link_detections(xi, eta, times, snr, LinkParams(min_exposures=4))
    assert len(tracklets) == 1
    tr = tracklets[0]
    assert tr.n_exposures == 4
    assert np.allclose([tr.vxi, tr.veta], v, rtol=1e-3, atol=1e-7)
    assert tr.rms_arcsec < 1e-6
    assert abs(tr.rate_arcsec_per_hour - np.hypot(*v) * 3600) < 1e-3


def test_no_motion_no_tracklets():
    rng = np.random.default_rng(5)
    stars = rng.uniform(-60, 60, size=(40, 2))
    times = np.array([0.0, 900.0, 1800.0, 2700.0])
    xi = [stars[:, 0] for _ in times]
    eta = [stars[:, 1] for _ in times]
    snr = [np.full(len(stars), 20.0) for _ in times]
    assert link_detections(xi, eta, times, snr, LinkParams()) == []


def test_each_detection_used_once():
    xi, eta, times, snr, _, _ = _scene(seed=2, n_noise=0)
    tracklets = link_detections(xi, eta, times, snr, LinkParams(min_exposures=3))
    seen = set()
    for tr in tracklets:
        for e, i in tr.members.items():
            assert (e, i) not in seen
            seen.add((e, i))
