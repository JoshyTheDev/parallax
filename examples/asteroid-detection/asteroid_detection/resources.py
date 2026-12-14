"""Access to the reference files shipped inside the package.

The manifest and the JPL Horizons reference ephemerides are installed with the package, so
they are found the same way from a source checkout and from an installed wheel.
"""

from __future__ import annotations

from importlib import resources
from pathlib import Path


def resource_path(*parts: str) -> Path:
    """Return the path of a packaged resource, for example ``resource_path("ps1_764647", "manifest.json")``."""
    return Path(str(resources.files("asteroid_detection") / "resources" / Path(*parts)))


PS1_MANIFEST = resource_path("ps1_764647", "manifest.json")
REFERENCE_TOPOCENTRIC = resource_path("reference", "horizons_764647_pan-starrs1_F51.csv")
REFERENCE_GEOCENTRIC = resource_path("reference", "horizons_764647_geocentric.csv")
