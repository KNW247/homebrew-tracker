# Contributing to Homebrew Competition Tracker

Thanks for helping. Report bugs and ideas in the [issue tracker](https://github.com/nicatempleton/homebrew-tracker/issues). Pull requests go to `main`.

To work on the code, clone the repository:

```bash
git clone https://github.com/nicatempleton/homebrew-tracker.git
cd homebrew-tracker
```

## Running the tests

```bash
pip install -r requirements.txt httpx
python -m unittest discover -s tests
```

GitHub Actions runs the same tests on every pull request to `main`, then builds the Docker image for amd64 and arm64 without publishing it ([`.github/workflows/docker-image.yml`](.github/workflows/docker-image.yml)).

## Building the image

Build the Docker image from the code with `docker build -t homebrew-tracker .`.


## Releasing

Every change merged to `main` gets a new version: a patch (`1.6.1`) for fixes and docs, a minor version (`1.7.0`) for features.

1. In the pull request, set `__version__` in [`app/__init__.py`](app/__init__.py) and add a section for it at the top of [CHANGELOG.md](CHANGELOG.md).
2. Merge it once the **Docker image** check is green.
3. Create the release, which also creates its tag:
   ```bash
   gh release create v1.6.1 --target main --title v1.6.1 --notes "..."
   ```
4. The tag runs the workflow again. It checks that the tag matches `app/__init__.py`, then publishes `ghcr.io/nicatempleton/homebrew-tracker` as `1.6.1`, `1.6`, `1` and `latest`, with OCI labels for the version, commit and build date. If a publish fails, fix it and run the workflow by hand on the tag from the **Actions** tab.
