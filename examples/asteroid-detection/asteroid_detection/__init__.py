"""Standalone moving-object detection for archival FITS exposures with WCS solutions.

The package detects point sources independently in each exposure, registers them
on a common tangent plane, links straight-line tracklets across exposures and
reports chance-coincidence controls. See README.md for scope and limitations.
"""

__version__ = "0.1.1"
