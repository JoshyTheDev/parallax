import numpy as np

from asteroid_detection.screen import bright_halo_mask, static_mask


def test_static_mask_flags_repeating_sources_only():
    xi = [np.array([0.0, 10.0]), np.array([0.0, 25.0])]
    eta = [np.array([0.0, 10.0]), np.array([0.0, 40.0])]
    m = static_mask(xi, eta, radius_arcsec=0.5)
    assert m[0].tolist() == [True, False]  # the star at the origin repeats; the mover does not
    assert m[1].tolist() == [True, False]


def test_bright_halo_mask_removes_nearby_detections_only():
    xs = [np.array([100.0, 105.0, 200.0]), np.array([100.5, 300.0])]
    ys = [np.array([100.0, 100.0, 200.0]), np.array([100.0, 300.0])]
    snr = [np.array([500.0, 5.0, 5.0]), np.array([400.0, 5.0])]
    m = bright_halo_mask(xs, ys, snr, bright_snr=200, radius_px=15)
    assert m[0].tolist() == [True, True, False]
    assert m[1].tolist() == [True, False]
