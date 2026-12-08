# Releasing LifeSim Base Edition (GitHub)

## Automated CI Workflows

- **[.github/workflows/ci.yml](../.github/workflows/ci.yml)**: Runs `public:check`, `typecheck`, `format:check`, unit tests, build, 7-day sim, and Playwright E2E on every push & PR.
- **[.github/workflows/pages.yml](../.github/workflows/pages.yml)**: Deploys `apps/web/dist` automatically to **GitHub Pages** on pushes to `main`.
- **[.github/workflows/release.yml](../.github/workflows/release.yml)**: On any `v*` tag push (or manual dispatch), builds and attaches `lifesim-<version>-web.zip`, `lifesim-<version>-standalone.html`, and `SHA256SUMS.txt` to a GitHub Release.

## Release Checklist

1. Bump the unified version across Base manifests and the sibling Uncensored add-on repo, and move notes under a release heading in `CHANGELOG.md`:
   ```bash
   npm run version:bump -- 0.10.0-alpha.5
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
   git commit -m "release: v0.10.0-alpha.5"
   git push lifesim-public HEAD:main
   git tag -a v0.10.0-alpha.5 -m "LifeSim v0.10.0-alpha.5"
   git push lifesim-public v0.10.0-alpha.5
   ```
   Wait for GitHub Pages and the **Release (Base Edition)** workflow to finish before running any downstream add-on release tag that pulls from the Base GitHub tag.
