import numpy as np

from asteroid_detection.align import gnomonic, inverse_gnomonic, refine_offsets


def test_gnomonic_round_trip():
    ra = np.array([10.0, 10.02, 9.98])
    dec = np.array([-5.0, -4.99, -5.02])
    xi, eta = gnomonic(ra, dec, 10.0, -5.0)
    ra2, dec2 = inverse_gnomonic(xi, eta, 10.0, -5.0)
    assert np.allclose(ra2, ra, atol=1e-9)
    assert np.allclose(dec2, dec, atol=1e-9)


def test_gnomonic_scale_is_arcseconds():
    # 1 arcsec of declination near the tangent point.
    _, eta = gnomonic(20.0, 30.0 + 1.0 / 3600.0, 20.0, 30.0)
    assert abs(float(eta) - 1.0) < 1e-6


def test_refine_offsets_recovers_a_static_shift():
    rng = np.random.default_rng(3)
    stars_xi = rng.uniform(-60, 60, 60)
    stars_eta = rng.uniform(-60, 60, 60)
    snr = rng.uniform(10, 100, 60)
    shift = np.array([0.31, -0.22])
    xi = [stars_xi, stars_xi + shift[0]]
    eta = [stars_eta, stars_eta + shift[1]]
    offsets = refine_offsets(xi, eta, [snr, snr])
    assert np.allclose(offsets[0], 0.0)
    assert np.allclose(offsets[1], -shift, atol=1e-6)
