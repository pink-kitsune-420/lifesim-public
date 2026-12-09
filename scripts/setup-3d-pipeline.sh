#!/usr/bin/env bash
# Portable setup helper for LifeSim's 100% MIT / CC0-1.0 3D Anime-Cel character pipeline.
#
# Normal runtime / contributors DO NOT need Blender installed:
#   ./scripts/setup-3d-pipeline.sh
#
# Developers who also want headless Blender to rebuild bundled CC0 base meshes:
#   ./scripts/setup-3d-pipeline.sh --with-blender
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
CACHE_DIR="${ROOT_DIR}/.cache/3d-assets"
WITH_BLENDER=0

for arg in "$@"; do
  case "${arg}" in
    --with-blender) WITH_BLENDER=1 ;;
    -h|--help)
      sed -n '2,9p' "$0"
      exit 0
      ;;
    *)
      echo "Unknown option: ${arg}" >&2
      exit 1
      ;;
  esac
done

echo "==> [1/3] Checking Node.js (>=22.12) & npm workspace dependencies..."
node -e '
  const [maj, min] = process.versions.node.split(".").map(Number);
  if (maj < 22 || (maj === 22 && min < 12)) {
    console.error("Node >=22.12 required, found", process.versions.node);
    process.exit(1);
  }
'
(cd "${ROOT_DIR}" && npm install)

echo "==> [2/3] Verifying MIT / CC0 dependency licenses..."
(cd "${ROOT_DIR}" && npm run licenses)

if [[ "${WITH_BLENDER}" -eq 0 ]]; then
  echo "==> [3/3] Runtime 3D WebGL dependencies ready (Blender skipped; pass --with-blender to install developer asset tools)."
  echo "Run: npm run dev   or   npm run build:html"
  exit 0
fi

echo "==> [3/3] Installing Blender & preparing CC0 asset workspace (${CACHE_DIR})..."
mkdir -p "${CACHE_DIR}" "${ROOT_DIR}/apps/web/public/models"

if ! command -v blender >/dev/null 2>&1; then
  OS="$(uname -s)"
  if [[ "${OS}" == "Linux" ]]; then
    if command -v apt-get >/dev/null 2>&1; then
      echo "Installing Blender via apt-get (requires sudo)..."
      sudo apt-get update && sudo apt-get install -y blender unzip curl
    elif command -v pacman >/dev/null 2>&1; then
      sudo pacman -Sy --noconfirm blender unzip curl
    elif command -v dnf >/dev/null 2>&1; then
      sudo dnf install -y blender unzip curl
    elif command -v flatpak >/dev/null 2>&1; then
      flatpak install -y flathub org.blender.Blender
    else
      echo "Please install Blender 4.x+ from https://www.blender.org/download/ and re-run." >&2
      exit 1
    fi
  elif [[ "${OS}" == "Darwin" ]]; then
    if command -v brew >/dev/null 2>&1; then
      brew install --cask blender
    else
      echo "Install Homebrew or Blender 4.x+ from https://www.blender.org/download/" >&2
      exit 1
    fi
  else
    echo "Unsupported OS for auto-install; download Blender 4.x+ from https://www.blender.org/download/" >&2
    exit 1
  fi
fi

echo "Blender version: $(blender --version | head -n 1)"
cat <<'EOF'

CC0 Base Mesh Instructions (Blender Studio Human Base Meshes Bundle — CC0 1.0 Public Domain):
  1. Download the official CC0 Human Base Meshes Bundle ZIP from:
       https://www.blender.org/download/demo-files/
  2. Extract `human_base_meshes_bundle.blend` into:
       .cache/3d-assets/human_base_meshes_bundle.blend
  3. Run headless asset baker (MIT script, produces CC0/MIT .glb files in apps/web/public/models/):
       blender --background --python scripts/build-character-assets.py

EOF
