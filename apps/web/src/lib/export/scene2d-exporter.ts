// Clean-room 2D Scene exporters:
// - Layered PSD (.psd) for Krita, Live2D, Clip Studio, Photopea, Photoshop
// - 2D Cutout Rig Scene Bundle (.zip) with open JSON rig skeletons (Godot / DragonBones / Spine compatible)
// - Blender 2D / 2.5D Scene Bundle (.zip + setup_scene_2d_in_blender.py, zero warnings in Blender 5.2+)
// - Direct WebM Video (.webm) via native browser MediaRecorder
import { BUILTIN_POSES, resolveArtStyle } from '@lifesim/bundled';
import type { Game } from '@lifesim/engine';
import { packSetting } from '@lifesim/images';
import { createZipBlob, type ZipInputFile } from '../rig3d/zip-store';
import { illustrationForFlatStyle } from '../rig2d/illustration';
import { at, type Layer, type Project } from '../scene2d/project';
import { png } from '../scene2d/export';
import { canvas, decode, height, scenePalette, width, type SceneRenderer } from '../scene2d/renderer';
import { prepareWorld2DFrame } from '../scene2d/world-stage-2d';
import { buildExportLicenseNotice } from './blender-script';
import { writePsd, type PsdLayer } from './psd-writer';
import { puppetCutout } from './puppet-2d-exporter';
import { zipEntries } from '@lifesim/bundled';
import { slugifyExportName } from './scene-exporter';

export interface Scene2DTimelineManifest {
  format: 'lifesim-scene2d-rig-bundle';
  version: 1;
  sceneName: string;
  width: number;
  height: number;
  fps: number;
  frames: number;
  locationLabel: string;
  cameraKeys: Project['camera'];
  actors: {
    id: number;
    name: string;
    folder: string;
    yaw: number;
    species: string;
    keys: Layer['keys'];
  }[];
}

function buildActorInput(l: Layer, p: Project, frameIndex: number) {
  const k = at(l.keys, frameIndex);
  const style = resolveArtStyle(p.pack ? packSetting(p.pack) : p.style);
  const pal = scenePalette(l);
  const illustration = l.mode === 'model' ? illustrationForFlatStyle('auto', style.render) : l.mode;
  return {
    style,
    input: {
      palette: pal,
      illustration,
      shape: p.pack?.shape,
      parts: l.parts,
      pose: BUILTIN_POSES['studio-stand']!,
      actorAge: 30,
      yawDeg: l.yaw,
      animationState: { bodyLoop: k.action },
      expressionOverride: k.face,
    },
  };
}

/** Generate a clean-room Blender 3.6+ / 4.x / 5.2+ 2.5D card stage setup script (zero deprecation warnings). */
export function generateBlender2DSceneScript(manifest: Scene2DTimelineManifest): string {
  const manifestJson = JSON.stringify(manifest);
  return `"""
LifeSim 2D / 2.5D Scene Setup Script for Blender 3.6 LTS / 4.x / 5.2+
Scene: ${manifest.sceneName.replace(/"""/g, "'''")}
Usage:
  Unzip this bundle and run inside Blender (Scripting workspace or headless):
    blender -b --factory-startup --python-exit-code 1 --python setup_scene_2d_in_blender.py
"""

import json
import math
import os
import sys

try:
    import bpy
except ImportError:
    print("Run this script inside Blender.")
    sys.exit(1)

MANIFEST = json.loads(${JSON.stringify(manifestJson)})
BASE_DIR = os.path.dirname(os.path.abspath(__file__)) if "__file__" in globals() else os.getcwd()
STAGE_W = 6.4
STAGE_H = STAGE_W * (MANIFEST["height"] / max(1.0, MANIFEST["width"]))


def get_col(name, parent):
    col = bpy.data.collections.get(name)
    if col is None:
        col = bpy.data.collections.new(name)
        parent.children.link(col)
    return col


def make_image_material(name, img_path, alpha=True):
    mat = bpy.data.materials.new(name=name)
    if bpy.app.version < (5, 0, 0):
        mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    tex = nt.nodes.new("ShaderNodeTexImage")
    img = bpy.data.images.load(img_path, check_existing=True)
    tex.image = img
    if alpha:
        em = nt.nodes.new("ShaderNodeEmission")
        tr = nt.nodes.new("ShaderNodeBsdfTransparent")
        mix = nt.nodes.new("ShaderNodeMixShader")
        nt.links.new(tex.outputs["Color"], em.inputs["Color"])
        nt.links.new(tex.outputs["Alpha"], mix.inputs["Fac"])
        nt.links.new(tr.outputs["BSDF"], mix.inputs[1])
        nt.links.new(em.outputs["Emission"], mix.inputs[2])
        nt.links.new(mix.outputs["Shader"], out.inputs["Surface"])
    else:
        em = nt.nodes.new("ShaderNodeEmission")
        nt.links.new(tex.outputs["Color"], em.inputs["Color"])
        nt.links.new(em.outputs["Emission"], out.inputs["Surface"])
    return mat


def make_card(name, w, h, loc, img_path, col, alpha=True):
    mesh = bpy.data.meshes.new(name + "_Mesh")
    hw, hh = w * 0.5, h * 0.5
    verts = [(-hw, 0.0, 0.0), (hw, 0.0, 0.0), (hw, 0.0, h), (-hw, 0.0, h)]
    mesh.from_pydata(verts, [], [(0, 1, 2, 3)])
    uv = mesh.uv_layers.new(name="UVMap")
    for i, coord in enumerate(((0.0, 0.0), (1.0, 0.0), (1.0, 1.0), (0.0, 1.0))):
        uv.data[i].uv = coord
    obj = bpy.data.objects.new(name, mesh)
    obj.location = loc
    mat = make_image_material(name + "_Mat", img_path, alpha=alpha)
    mesh.materials.append(mat)
    col.objects.link(obj)
    return obj


def main():
    for nm in ("Cube", "Light", "Camera"):
        o = bpy.data.objects.get(nm)
        if o is not None:
            bpy.data.objects.remove(o, do_unlink=True)

    scene = bpy.context.scene
    scene.render.fps = int(max(1, min(120, MANIFEST.get("fps", 24))))
    scene.frame_start = 1
    scene.frame_end = int(max(2, MANIFEST.get("frames", 120)))
    scene.render.resolution_x = int(MANIFEST.get("width", 1280))
    scene.render.resolution_y = int(MANIFEST.get("height", 720))

    root_col = scene.collection
    bg_col = get_col("01_Backdrop", root_col)
    fg_col = get_col("02_Furniture", root_col)
    act_col = get_col("03_Actors_2D", root_col)
    cam_col = get_col("04_Camera", root_col)

    bg_path = os.path.join(BASE_DIR, "backdrop.png")
    if os.path.exists(bg_path):
        make_card("Backdrop_Plane", STAGE_W, STAGE_H, (0.0, 1.2, 0.0), bg_path, bg_col, alpha=False)

    furn_path = os.path.join(BASE_DIR, "furniture.png")
    if os.path.exists(furn_path):
        make_card("Furniture_Plane", STAGE_W, STAGE_H, (0.0, 0.65, 0.0), furn_path, fg_col, alpha=True)

    for idx, actor in enumerate(MANIFEST.get("actors", [])):
        atlas_path = os.path.join(BASE_DIR, actor["folder"], "atlas.png")
        preview_path = os.path.join(BASE_DIR, actor["folder"], "preview.png")
        img_path = preview_path if os.path.exists(preview_path) else atlas_path
        if not os.path.exists(img_path):
            continue
        card = make_card(f"Actor_{actor['name']}", 1.65, 2.2, (0.0, 0.25 - idx * 0.08, 0.0), img_path, act_col, alpha=True)
        for k in actor.get("keys", []):
            f = int(k.get("frame", 0)) + 1
            x = (float(k.get("x", 50.0)) / 100.0 - 0.5) * STAGE_W
            z = (1.0 - float(k.get("y", 86.0)) / 100.0) * STAGE_H
            sc = max(0.1, float(k.get("scale", 100.0)) / 100.0)
            card.location = (x, 0.25 - idx * 0.08, z)
            card.scale = (sc, sc, sc)
            card.rotation_euler = (0.0, math.radians(-float(k.get("angle", 0.0))), 0.0)
            card.keyframe_insert(data_path="location", frame=f)
            card.keyframe_insert(data_path="scale", frame=f)
            card.keyframe_insert(data_path="rotation_euler", frame=f)

    cam_data = bpy.data.cameras.new("Scene2D_Camera")
    cam_data.type = "ORTHO"
    cam_data.ortho_scale = STAGE_W
    cam_obj = bpy.data.objects.new("Scene2D_Camera", cam_data)
    cam_obj.location = (0.0, -5.0, STAGE_H * 0.5)
    cam_obj.rotation_euler = (math.radians(90.0), 0.0, 0.0)
    cam_col.objects.link(cam_obj)
    scene.camera = cam_obj

    for ck in MANIFEST.get("cameraKeys", []):
        f = int(ck.get("frame", 0)) + 1
        cx = (float(ck.get("x", 50.0)) / 100.0 - 0.5) * STAGE_W
        cz = (1.0 - float(ck.get("y", 50.0)) / 100.0) * STAGE_H
        zoom = max(0.25, float(ck.get("scale", 100.0)) / 100.0)
        cam_obj.location = (cx, -5.0, cz)
        cam_data.ortho_scale = STAGE_W / zoom
        cam_obj.keyframe_insert(data_path="location", frame=f)
        cam_data.keyframe_insert(data_path="ortho_scale", frame=f)

    print(f"[LifeSim] Built 2.5D scene with {len(MANIFEST.get('actors', []))} actor(s) at {scene.render.fps} fps.")


if __name__ == "__main__":
    main()
`;
}

async function renderWorldPlates(p: Project, frameIndex: number, activeGame?: Game | null) {
  const bg = canvas(width, height);
  const bgCtx = bg.getContext('2d')!;
  const furn = canvas(width, height);
  const furnCtx = furn.getContext('2d')!;
  let hasFurniture = false;

  if (p.backdrop === 'world' && p.worldScene) {
    const wf = prepareWorld2DFrame(p.worldScene, width, height, p.style, p.pack, frameIndex / Math.max(1, p.fps), activeGame ?? null);
    if (wf) {
      wf.drawBackground(bgCtx);
      if (wf.drawables.length > 0) {
        hasFurniture = true;
        for (const d of [...wf.drawables].sort((a, b) => a.z - b.z)) d.draw(furnCtx);
      }
      wf.drawOverlay(bgCtx);
    }
  } else if (p.backdrop && p.backdrop !== 'none') {
    const img = await decode(p.backdrop);
    const scale = Math.max(width / img.width, height / img.height);
    const dw = img.width * scale;
    const dh = img.height * scale;
    bgCtx.drawImage(img, (width - dw) / 2, (height - dh) / 2, dw, dh);
  }

  return { bg, furn, hasFurniture };
}

/** Export a multi-layer `.psd` containing Background, Furniture, and Character layers (Krita / Live2D / Clip Studio / Photoshop). */
export async function exportScene2DPsd(p: Project, frameIndex: number, activeGame?: Game | null) {
  const { bg, furn, hasFurniture } = await renderWorldPlates(p, frameIndex, activeGame);
  const comp = canvas(width, height);
  const compCtx = comp.getContext('2d')!;
  compCtx.drawImage(bg, 0, 0);
  if (hasFurniture) compCtx.drawImage(furn, 0, 0);

  const layers: PsdLayer[] = [{ name: 'Background', left: 0, top: 0, image: bg.getContext('2d')!.getImageData(0, 0, width, height) }];
  if (hasFurniture) {
    layers.push({ name: 'Furniture_Props', left: 0, top: 0, image: furn.getContext('2d')!.getImageData(0, 0, width, height) });
  }

  const rigLayers = p.layers.filter((l) => l.type === 'rig' && !l.hidden);
  for (const l of rigLayers) {
    const actor = buildActorInput(l, p, frameIndex);
    const previewC = canvas(width, height);
    const pCtx = previewC.getContext('2d')!;
    const k = at(l.keys, frameIndex);
    const cutoutBlob = await puppetCutout(actor.input, actor.style, frameIndex / Math.max(1, p.fps), { scale: 1 });
    const entries = zipEntries(new Uint8Array(await cutoutBlob.arrayBuffer()));
    const parts: PsdLayer[] = [];
    for (const entry of entries) {
      if (!entry.name.startsWith('parts/') || !entry.name.endsWith('.png')) continue;
      const partBytes = await entry.read();
      const url = URL.createObjectURL(new Blob([partBytes as BlobPart], { type: 'image/png' }));
      try {
        const img = await decode(url);
        const pc = canvas(img.width, img.height);
        pc.getContext('2d')!.drawImage(img, 0, 0);
        const left = Math.round((k.x * width) / 100 - img.width * 0.5);
        const top = Math.round((k.y * height) / 100 - img.height);
        const clampedLeft = Math.max(0, Math.min(width - 1, left));
        const clampedTop = Math.max(0, Math.min(height - 1, top));
        pCtx.drawImage(pc, clampedLeft, clampedTop);
        parts.push({
          name: entry.name.replace(/^parts\/|\.png$/g, ''),
          left: clampedLeft,
          top: clampedTop,
          image: pc.getContext('2d')!.getImageData(0, 0, pc.width, pc.height),
        });
      } finally {
        URL.revokeObjectURL(url);
      }
    }
    compCtx.drawImage(previewC, 0, 0);
    if (parts.length > 0) layers.push({ name: `Character_${l.name}`, children: parts });
  }

  const psdBytes = writePsd(compCtx.getImageData(0, 0, width, height), layers);
  const blob = new Blob([psdBytes.buffer], { type: 'image/vnd.adobe.photoshop' });
  return { blob, filename: `${slugifyExportName(p.name)}.psd`, byteLength: blob.size };
}

/** Build the shared 2D Scene rig bundle files for both Rig Bundle ZIP and Blender 2D Scene Bundle ZIP. */
async function buildScene2DRigFiles(p: Project, frameIndex: number, activeGame?: Game | null) {
  const { bg, furn, hasFurniture } = await renderWorldPlates(p, frameIndex, activeGame);
  const files: ZipInputFile[] = [];
  files.push({ name: 'backdrop.png', data: new Uint8Array(await (await png(bg)).arrayBuffer()) });
  if (hasFurniture) files.push({ name: 'furniture.png', data: new Uint8Array(await (await png(furn)).arrayBuffer()) });

  const actorsMeta: Scene2DTimelineManifest['actors'] = [];
  const rigLayers = p.layers.filter((l) => l.type === 'rig' && !l.hidden);
  for (const [idx, l] of rigLayers.entries()) {
    const folder = `actors/${String(idx + 1).padStart(2, '0')}-${slugifyExportName(l.name)}`;
    const actor = buildActorInput(l, p, frameIndex);
    const cutoutBlob = await puppetCutout(actor.input, actor.style, frameIndex / Math.max(1, p.fps), { scale: 1 });
    const entries = zipEntries(new Uint8Array(await cutoutBlob.arrayBuffer()));
    for (const entry of entries) {
      files.push({ name: `${folder}/${entry.name}`, data: await entry.read() });
    }
    actorsMeta.push({ id: l.id, name: l.name, folder, yaw: l.yaw, species: l.species, keys: l.keys });
  }

  const manifest: Scene2DTimelineManifest = {
    format: 'lifesim-scene2d-rig-bundle',
    version: 1,
    sceneName: p.name,
    width,
    height,
    fps: p.fps,
    frames: p.frames,
    locationLabel: p.worldScene?.label ?? p.backdrop,
    cameraKeys: p.camera,
    actors: actorsMeta,
  };
  files.push({ name: 'scene-timeline.json', data: JSON.stringify(manifest, null, 2) });
  files.push({ name: 'LICENSE-EXPORT.txt', data: buildExportLicenseNotice({ placeName: manifest.locationLabel }) });
  return { files, manifest };
}

/** Export 2D Cutout Rig Scene Bundle `.zip` (open JSON compatible with Godot / DragonBones / Spine / Blender). */
export async function exportScene2DRigBundleZip(p: Project, frameIndex: number, activeGame?: Game | null) {
  const { files } = await buildScene2DRigFiles(p, frameIndex, activeGame);
  const blob = createZipBlob(files);
  return { blob, filename: `${slugifyExportName(p.name)}-2d-rig-bundle.zip`, byteLength: blob.size };
}

/** Export Blender 2D / 2.5D Scene Bundle `.zip` with zero-warning Blender 5.2+ `setup_scene_2d_in_blender.py`. */
export async function exportScene2DBlenderZip(p: Project, frameIndex: number, activeGame?: Game | null) {
  const { files, manifest } = await buildScene2DRigFiles(p, frameIndex, activeGame);
  files.push({ name: 'setup_scene_2d_in_blender.py', data: generateBlender2DSceneScript(manifest) });
  const blob = createZipBlob(files);
  return { blob, filename: `${slugifyExportName(p.name)}-blender-2d.zip`, byteLength: blob.size };
}

/** Record live 2D Stage directly to WebM video via native MediaRecorder. */
export async function exportScene2DWebm(
  stageCanvas: HTMLCanvasElement,
  p: Project,
  renderer: SceneRenderer,
  signal: AbortSignal,
  progress: (done: number) => void,
  activeGame?: Game | null,
): Promise<{ blob: Blob; filename: string; byteLength: number }> {
  const mimeType = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].find((t) => MediaRecorder.isTypeSupported(t));
  if (!mimeType) throw new Error('This browser cannot record WebM.');
  const manual = typeof CanvasCaptureMediaStreamTrack !== 'undefined' && 'requestFrame' in CanvasCaptureMediaStreamTrack.prototype;
  const stream = stageCanvas.captureStream(manual ? 0 : p.fps);
  const track = stream.getVideoTracks()[0] as CanvasCaptureMediaStreamTrack;
  const ctx = stageCanvas.getContext('2d')!;
  const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 5_000_000 });
  const chunks: Blob[] = [];
  const done = new Promise<Blob>((resolve, reject) => {
    recorder.ondataavailable = (e) => {
      if (e.data.size) chunks.push(e.data);
    };
    recorder.onstop = () => (chunks.length ? resolve(new Blob(chunks, { type: 'video/webm' })) : reject(new Error('No video frames captured.')));
    recorder.onerror = () => reject(new Error('WebM recording failed.'));
  });

  try {
    recorder.start(250);
    const start = performance.now();
    const count = Math.min(p.frames, 120);
    for (let i = 0; i < count; i++) {
      if (signal.aborted || recorder.state === 'inactive') break;
      renderer.draw(ctx, p, i, 0, false, activeGame);
      if (manual) track.requestFrame();
      progress(i + 1);
      await new Promise((r) => setTimeout(r, Math.max(0, start + ((i + 1) * 1000) / p.fps - performance.now())));
    }
    if (recorder.state !== 'inactive') recorder.stop();
    const blob = await done;
    signal.throwIfAborted();
    return { blob, filename: `${slugifyExportName(p.name)}-2d.webm`, byteLength: blob.size };
  } finally {
    if (recorder.state !== 'inactive') recorder.stop();
    stream.getTracks().forEach((t) => t.stop());
  }
}
