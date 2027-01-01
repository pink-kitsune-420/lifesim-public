# Releasing LifeSim Base Edition (GitHub)

## Automated CI Workflows

- **[.github/workflows/ci.yml](../.github/workflows/ci.yml)**: Runs three parallel jobs (`checks`, `unit` with isolated timing tests, and 8-shard Playwright `e2e`) on every push, PR, and manual dispatch.
  Tests and the page only run in a public repository, where GitHub doesn't charge for them; a private copy skips them. Every job has a time limit.
- **[.github/workflows/pages.yml](../.github/workflows/pages.yml)**: Deploys `apps/web/dist` automatically to **GitHub Pages** at **[pink-kitsune-420.github.io/lifesim-public](https://pink-kitsune-420.github.io/lifesim-public/)** on pushes to `main`.
- **[.github/workflows/release.yml](../.github/workflows/release.yml)**: On any `v*` tag push (or manual dispatch), builds and attaches `lifesim-<version>-web.zip`, `lifesim-<version>-standalone.html`, and `SHA256SUMS.txt` to a GitHub Release.

## Release Checklist

Replace `<version>` with the next semver tag (for example, `0.10.0-alpha.7`):

1. Bump the unified version across Base manifests and the sibling Uncensored add-on repo, and move notes under a release heading in `CHANGELOG.md`:
   ```bash
   npm run version:bump -- <version>
   ```
2. Build & package locally:
   ```bash
   npm run release:base
   ```
   Inspect outputs in `release-out/base/`.
3. Verify tracked public files & boundaries before committing:
   ```bash
   npm run public:check && npm run boundary:check && npm run format:check
   ```
4. Commit and push to the public GitHub remote (`lifesim-public`), then tag & push:
   ```bash
   git add -A
   git commit -m "release: v<version>"
   git push lifesim-public HEAD:main
   git tag -a v<version> -m "LifeSim v<version>"
   git push lifesim-public v<version>
   ```
   Wait for GitHub Pages and the **Release (Base Edition)** workflow to finish before running any downstream add-on release tag that pulls from the Base GitHub tag.
