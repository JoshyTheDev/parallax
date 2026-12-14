# Releasing parallax-asteroids

This describes how the example is published to PyPI. Publishing uses **trusted publishing**: GitHub
Actions authenticates to PyPI with a short-lived OpenID Connect token, so no PyPI API token is stored
in the repository or in GitHub secrets.

## One-time setup (owner, manual)

These steps need the owner's PyPI and GitHub accounts. They have not been done yet.

1. **PyPI account.** Create or sign in to an account at pypi.org, with two-factor authentication enabled.
2. **Trusted publisher.** On PyPI, open *Publishing* and add a *pending publisher* for a new project:
   - PyPI project name: `parallax-asteroids`
   - Owner: `JoshyTheDev`
   - Repository: `parallax`
   - Workflow filename: `publish-pypi.yml`
   - Environment name: `pypi`

   A pending publisher reserves the project name on the first successful publish. It does not create
   a token.
3. **GitHub environment.** In the repository settings, create an environment named `pypi`. Optionally
   add a deployment protection rule, such as requiring the owner's approval, before a publish runs.

Until these steps are done, the publish workflow fails at the trusted-publishing step and nothing is
uploaded.

## Release checklist

1. The `main` branch is green in CI: the routine checks, the packaging jobs, and the real-data reproduction
   run on the release commit.
2. Update the version in `pyproject.toml` and `asteroid_detection/__init__.py` (they must match), and add a
   changelog entry.
3. Build and inspect locally if you wish: `python -m build` then `python scripts/inspect_package.py dist`.
4. Create a GitHub release with a tag `vX.Y.Z` that matches the version. Mark it as a prerelease while the
   project is experimental.
5. The `publish-pypi.yml` workflow runs. It refuses to publish if the tag does not match the version,
   rebuilds the distributions, inspects them, and uploads them to PyPI.
6. Verify the published package in a fresh environment:

   ```bash
   pipx install parallax-asteroids==X.Y.Z
   parallax --version
   parallax run synthetic
   ```

PyPI does not allow a version number to be reused. If a release is wrong, yank it on PyPI and publish a
new version.
