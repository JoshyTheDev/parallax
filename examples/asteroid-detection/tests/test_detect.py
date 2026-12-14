import numpy as np

from asteroid_detection.detect import DetectionParams, detect_sources
from asteroid_detection.exposures import Exposure
from astropy.wcs import WCS


def _exposure(data):
    w = WCS(naxis=2)
    w.wcs.ctype = ["RA---TAN", "DEC--TAN"]
    w.wcs.crval = [0.0, 0.0]
    w.wcs.crpix = [data.shape[1] / 2, data.shape[0] / 2]
    w.wcs.cdelt = [-0.25 / 3600, 0.25 / 3600]
    return Exposure("test", None, data, w, 55000.0, 40.0, "r")


def _star(img, cx, cy, flux, sigma=1.6):
    yy, xx = np.mgrid[0 : img.shape[0], 0 : img.shape[1]]
    img += flux / (2 * np.pi * sigma**2) * np.exp(-((xx - cx) ** 2 + (yy - cy) ** 2) / (2 * sigma**2))


def test_recovers_sub_pixel_centroids():
    rng = np.random.default_rng(0)
    img = 100 + rng.normal(0, 5, (128, 128))
    truth = [(40.3, 60.7), (90.1, 30.45), (70.8, 100.2)]
    for cx, cy in truth:
        _star(img, cx, cy, 800.0)
    dets = detect_sources(_exposure(img), DetectionParams())
    found = np.column_stack([dets["x"], dets["y"]])
    for cx, cy in truth:
        assert np.min(np.hypot(found[:, 0] - cx, found[:, 1] - cy)) < 0.4  # noise-limited; unbiased on average


def test_pure_noise_gives_no_detections():
    rng = np.random.default_rng(1)
    img = 100 + rng.normal(0, 5, (128, 128))
    assert len(detect_sources(_exposure(img), DetectionParams())) == 0


def test_invalid_pixels_are_never_reported():
    rng = np.random.default_rng(2)
    img = 100 + rng.normal(0, 5, (128, 128))
    img[:40, :] = np.nan
    _star(img, 60.0, 90.0, 800.0)
    dets = detect_sources(_exposure(img), DetectionParams())
    assert len(dets) >= 1
    assert np.all(dets["y"] > 40)
