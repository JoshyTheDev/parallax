# Contributing

Parallax is a personal experimental research project. The application source is private. Feedback on public documentation, reproducibility, scientific methods and the demo is welcome through [issues](https://github.com/JoshyTheDev/parallax/issues) and [Discussions](https://github.com/JoshyTheDev/parallax/discussions).

Include relevant evidence, reproduction steps and expected behaviour. Do not report unconfirmed candidates as discoveries or submit observations on behalf of Parallax. Do not include credentials or private information.

## Improving the standalone example

The code in [examples/asteroid-detection](examples/asteroid-detection/README.md) is open to pull requests. Before opening one:

```bash
cd examples/asteroid-detection
pip install -r requirements-dev.txt
python -m pyflakes asteroid_detection tests scripts
python -m pytest -rs
```

The full list of checks, including the synthetic run, is in the [example README](examples/asteroid-detection/README.md#tests-and-checks). Pull requests to `main` run the same checks automatically; they need no secrets and no network access to survey archives. Keep the output labels honest: anything simulated must say so, and a moving-object candidate must not be described as a discovery.

## Reporting a scientific inaccuracy

Use this for an error in a scientific claim, number, figure caption, citation or method description.

1. Open an issue with the **Feedback or scientific review** template, or start a thread in [Discussions](https://github.com/JoshyTheDev/parallax/discussions).
2. Quote the sentence or caption, give its location (file and section, or the page), and state what is wrong.
3. Give evidence: a reference, a calculation, a data file, or a reproduction command. For the example, attach the command you ran and the relevant lines of its output.
4. Say whether the problem changes a conclusion, or only the wording.

Corrections to the historical Pan-STARRS1 results are tracked in [docs/validation.md](docs/validation.md) and the [development log](CHANGELOG.md). Please check those first, since some issues are already being revalidated.
