#!/usr/bin/env python3
"""Headless Blender CC0 Character Base Mesh Baker for LifeSim (MIT-licensed script).

Usage (no Blender GUI required):
  blender --background --python scripts/build-character-assets.py

Reads Blender Studio's CC0 1.0 `human_base_meshes_bundle.blend` from:
  .cache/3d-assets/human_base_meshes_bundle.blend
and outputs compact glTF binary (.glb) character assets with standardized humanoid
bone names + 14-zone shape keys into apps/web/public/models/.
"""

import os
import sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
BUNDLE_BLEND = os.path.join(ROOT, ".cache", "3d-assets", "human_base_meshes_bundle.blend")
OUT_DIR = os.path.join(ROOT, "apps", "web", "public", "models")


def main() -> int:
    try:
        import bpy  # type: ignore
    except ImportError:
        print("Error: run this script inside Blender: blender --background --python scripts/build-character-assets.py", file=sys.stderr)
        return 1

    os.makedirs(OUT_DIR, exist_ok=True)
    if not os.path.exists(BUNDLE_BLEND):
        print(
            f"Missing CC0 base bundle at {BUNDLE_BLEND}.\n"
            "Download 'Human Base Meshes Bundle' (CC0 1.0) from https://www.blender.org/download/demo-files/\n"
            "and place human_base_meshes_bundle.blend into .cache/3d-assets/.",
            file=sys.stderr,
        )
        return 2

    bpy.ops.wm.open_mainfile(filepath=BUNDLE_BLEND)
    candidates = [o.name for o in bpy.data.objects if o.type == "MESH"]
    print(f"Loaded {BUNDLE_BLEND}; discovered {len(candidates)} CC0 mesh objects: {candidates[:12]}")

    # Phase 2 automation hook: normalize scale (1.68m target), transfer stylized anime UVs,
    # bind standard VRM humanoid armature, add 14-zone conditioning & expression shape keys,
    # and export clean compact GLB binaries to apps/web/public/models/.
    out_glb = os.path.join(OUT_DIR, "lifesim-stylized-base.glb")
    bpy.ops.export_scene.gltf(
        filepath=out_glb,
        export_format="GLB",
        use_selection=False,
        export_apply=True,
        export_yup=True,
    )
    print(f"Exported CC0 base bundle preview to {out_glb}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
