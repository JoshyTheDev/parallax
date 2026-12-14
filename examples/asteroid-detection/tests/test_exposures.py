import numpy as np
import pytest
from astropy.io import fits

from asteroid_detection.exposures import load_exposure, load_exposures


def _write(path, mjd_tai, obj="TEST"):
    hdu = fits.PrimaryHDU(np.ones((8, 8), dtype=np.float32))
    hdu.header["MJD-OBS"] = mjd_tai
    hdu.header["EXPTIME"] = 40.0
    hdu.header["FILTER"] = "r"
    hdu.header["OBJECT"] = obj
    hdu.header["CTYPE1"] = "RA---TAN"
    hdu.header["CTYPE2"] = "DEC--TAN"
    hdu.header["CRVAL1"] = 0.0
    hdu.header["CRVAL2"] = 0.0
    hdu.header["CRPIX1"] = 4.5
    hdu.header["CRPIX2"] = 4.5
    hdu.header["CDELT1"] = -0.25 / 3600
    hdu.header["CDELT2"] = 0.25 / 3600
    hdu.writeto(path)


def test_tai_is_converted_to_utc(tmp_path):
    p = tmp_path / "a.fits"
    _write(p, 55452.5)
    exp = load_exposure(p)
    assert exp.mjd_utc == pytest.approx(55452.5 - 34.0 / 86400.0, abs=1e-12)


def test_exposures_sorted_by_time(tmp_path):
    a, b = tmp_path / "a.fits", tmp_path / "b.fits"
    _write(a, 55452.6)
    _write(b, 55452.5)
    exps = load_exposures([a, b])
    assert [e.name for e in exps] == ["b", "a"]


def test_single_exposure_rejected(tmp_path):
    a = tmp_path / "a.fits"
    _write(a, 55452.5)
    with pytest.raises(ValueError):
        load_exposures([a])
