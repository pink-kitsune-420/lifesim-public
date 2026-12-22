"""Build release downloads from the bundled public assets. Run via npm run release:package."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
from zipfile import ZIP_DEFLATED, ZipFile

ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT / "apps/web"
NATIVE = ROOT / "apps/desktop/src-tauri"
VERSION = json.loads((ROOT / "package.json").read_text())["version"]


def run(args, **kwargs):
    return subprocess.run(args, cwd=ROOT, check=True, **kwargs)


def native_notices(target):
    host = next(line.split(": ")[1] for line in subprocess.check_output(["rustc", "-vV"], text=True).splitlines() if line.startswith("host: "))
    metadata = json.loads(run(["cargo", "metadata", "--locked", "--format-version", "1", "--filter-platform", host,
                               "--manifest-path", str(NATIVE / "Cargo.toml")], capture_output=True).stdout)
    resolved = {node["id"] for node in metadata["resolve"]["nodes"]}
    with target.open("w", encoding="utf-8") as out:
        for crate in sorted(metadata["packages"], key=lambda p: p["id"]):
            if not crate["source"] or crate["id"] not in resolved:
                continue
            name, version = crate["name"], crate["version"]
            print(f"\n{name} {version} — {crate['license'] or 'See license file'}\nhttps://crates.io/crates/{name}/{version}", file=out)
            root = Path(crate["manifest_path"]).parent
            files = {p for p in root.iterdir() if p.is_file() and p.name.upper().startswith(("LICENSE", "LICENCE", "COPYING", "COPYRIGHT", "NOTICE"))}
            if crate["license_file"]:
                files.add(root / crate["license_file"])
            for p in sorted(files):
                print(p.read_text(encoding="utf-8", errors="replace"), file=out)


def package(work, linux):
    public = work / "public"
    public.mkdir()
    # Local world art and relay settings belong to the host. Only these public inputs ship.
    (public / "icons").mkdir()
    manifest = WEB / "public/manifest.webmanifest"
    shutil.copy2(manifest, public)
    for icon in json.loads(manifest.read_text())["icons"] + [{"src": "icons/apple-touch-icon.png"}]:
        shutil.copy2(WEB / "public" / icon["src"], public / icon["src"])
    site = work / "site"
    run(["npm", "run", "build", "-w", "@lifesim/web", "--", "--outDir", str(site)],
        env={**os.environ, "LIFESIM_PUBLIC_DIR": str(public)})
    guide = site / "docs"
    guide.mkdir()
    for filename in ["ALPHA.md", "MODDING.md"]:
        shutil.copy2(ROOT / "docs" / filename, guide)
    for filename in ["LICENSE", "NOTICE", "THIRD_PARTY_NOTICES.md"]:
        shutil.copy2(ROOT / filename, site)
    zip_path = work / f"lifesim-{VERSION}-web.zip"
    with ZipFile(zip_path, "w", ZIP_DEFLATED) as archive:
        for p in sorted(site.rglob("*")):
            if p.is_file():
                archive.write(p, p.relative_to(site))
    files = [zip_path]
    if linux:
        notices = work / "rust-notices.txt"
        native_notices(notices)
        docs = {"/usr/share/doc/lifesim/" + name: str(path) for name, path in {
            "copyright": site / "LICENSE", "NOTICE": site / "NOTICE", "THIRD_PARTY_NOTICES.md": site / "THIRD_PARTY_NOTICES.md",
            "web-notices.md": site / "licenses/dependencies.md", "rust-notices.txt": notices,
            "ALPHA.md": guide / "ALPHA.md", "MODDING.md": guide / "MODDING.md"}.items()}
        config = {"build": {"beforeBuildCommand": "", "frontendDist": os.path.relpath(site, NATIVE)}, "bundle": {"linux": {"deb": {"files": docs}}}}
        env = {**os.environ, "RUSTFLAGS": (os.environ.get("RUSTFLAGS", "") + f" --remap-path-prefix={Path.home()}=/build").strip()}
        run(["npm", "run", "tauri", "-w", "@lifesim/desktop", "--", "build", "--bundles", "deb", "--config", json.dumps(config)], env=env)
        arch = subprocess.check_output(["dpkg", "--print-architecture"], text=True).strip()
        target = Path(os.environ.get("CARGO_TARGET_DIR", NATIVE / "target"))
        candidates = list((target / "release/bundle/deb").glob(f"*_{VERSION}_{arch}.deb"))
        if len(candidates) != 1:
            raise RuntimeError(f"Expected one Debian package for {VERSION} ({arch}), found {candidates}")
        # Debian sorts '~alpha' before the later stable version.
        unpacked = work / "deb"
        run(["dpkg-deb", "-R", str(candidates[0]), str(unpacked)])
        executable = unpacked / "usr/bin/lifesim-desktop"
        if os.fsencode(str(Path.home()) + os.sep) in executable.read_bytes():
            raise ValueError("The native executable contains a local build path")
        control = unpacked / "DEBIAN/control"
        deb_version = VERSION.replace("-", "~", 1)
        lines = control.read_text().splitlines()
        if f"Version: {VERSION}" not in lines:
            raise ValueError("Debian package version differs from package.json")
        control.write_text("\n".join(f"Version: {deb_version}" if line.startswith("Version: ") else line for line in lines) + "\n")
        deb = work / f"lifesim-{VERSION}-{arch}.deb"
        run(["dpkg-deb", "--root-owner-group", "--build", str(unpacked), str(deb)])
        files.append(deb)
    checks = work / "SHA256SUMS"
    checks.write_text("".join(hashlib.sha256(p.read_bytes()).hexdigest() + "  " + p.name + "\n" for p in files))
    return [*files, checks]


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--linux", action="store_true", help="also build the native Linux Debian package")
    args = parser.parse_args()
    output = ROOT / "dist/release" / VERSION / ("web-linux" if args.linux else "web")
    output.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=output) as temp:
        for file in package(Path(temp), args.linux):
            file.replace(output / file.name)
            print(output / file.name)
