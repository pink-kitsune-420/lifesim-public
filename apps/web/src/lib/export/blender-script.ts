// Generates a portable, zero-dependency Blender 3.6+ / 4.0+ setup script (`setup_in_blender.py`)
// and license notice (`LICENSE-EXPORT.txt`) bundled alongside exported LifeSim `.glb` scenes.

export interface BlenderSceneTimeline {
  fps: number;
  frames: number;
  cameraKeys: readonly {
    frame: number;
    pos: readonly [number, number, number];
    target: readonly [number, number, number];
    fov: number;
    transition: string;
  }[];
  actorTracks: readonly {
    name: string;
    keys: readonly {
      frame: number;
      x: number;
      y: number;
      z: number;
      yawDeg: number;
      easing?: string;
    }[];
  }[];
}

export interface BlenderScriptOptions {
  glbFilename: string;
  sceneTitle: string;
  worldName?: string;
  placeName?: string;
  roomName?: string | null;
  useToonShading?: boolean;
  setupLimbIK?: boolean;
  skyColorHex?: string;
  sunColorHex?: string;
  sunDirection?: readonly [number, number, number];
  sunIntensity?: number;
  artStyleId?: string;
  sceneTimeline?: BlenderSceneTimeline;
}

function pyStr(value: string): string {
  return JSON.stringify(value);
}

function hexToLinearRgbTuple(hex: string | undefined, fallback: readonly [number, number, number]): [number, number, number] {
  if (!hex || !/^#?[0-9a-fA-F]{6}$/.test(hex.trim())) return [fallback[0], fallback[1], fallback[2]];
  const clean = hex.trim().replace(/^#/, '');
  const toLin = (c: number) => {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  const r = Number.parseInt(clean.slice(0, 2), 16);
  const g = Number.parseInt(clean.slice(2, 4), 16);
  const b = Number.parseInt(clean.slice(4, 6), 16);
  return [Number(toLin(r).toFixed(4)), Number(toLin(g).toFixed(4)), Number(toLin(b).toFixed(4))];
}

/** Generate a clean, self-contained Blender 3.6+ / 4.0+ Python setup script for an exported `.glb` bundle. */
export function generateBlenderSetupScript(opts: BlenderScriptOptions): string {
  const sky = hexToLinearRgbTuple(opts.skyColorHex, [0.42, 0.56, 0.78]);
  const sun = hexToLinearRgbTuple(opts.sunColorHex, [1.0, 0.96, 0.88]);
  const sunDir = opts.sunDirection ?? [0.45, 0.78, 0.42];
  const sunEnergy = Math.max(0.2, Math.min(12, opts.sunIntensity ?? 3.0));
  const label = [opts.sceneTitle, opts.placeName, opts.roomName].filter(Boolean).join(' — ') || 'LifeSim Scene';

  return `"""
LifeSim Scene Setup Script for Blender 3.6 LTS / 4.0+
Scene: ${label.replace(/"""/g, "'''")}
Usage:
  1. Unzip this bundle into a folder.
  2. Open Blender -> Scripting workspace -> Open this file -> Run Script.
     (Or run headless: blender --python setup_in_blender.py)
"""

import json
import math
import os
import sys

try:
    import bpy
    from mathutils import Vector
except ImportError:
    print("This script must be run inside Blender (Scripting workspace or blender --python).")
    sys.exit(1)

# --- Creator Settings (toggle before running) ---
GLB_FILENAME = ${pyStr(opts.glbFilename)}
USE_TOON_SHADING = ${opts.useToonShading ? 'True' : 'False'}
SETUP_LIMB_IK = ${opts.setupLimbIK === false ? 'False' : 'True'}
SETUP_WORLD_SKY = True
FRAME_IMPORTED_CAMERA = True
CLEAR_DEFAULT_CUBE = True

SKY_COLOR_LINEAR = (${sky[0]}, ${sky[1]}, ${sky[2]}, 1.0)
SUN_COLOR_LINEAR = (${sun[0]}, ${sun[1]}, ${sun[2]})
SUN_DIRECTION = (${Number(sunDir[0].toFixed(4))}, ${Number(sunDir[1].toFixed(4))}, ${Number(sunDir[2].toFixed(4))})
SCENE_TIMELINE_JSON = ${pyStr(opts.sceneTimeline ? JSON.stringify(opts.sceneTimeline) : '')}
SUN_ENERGY = ${Number(sunEnergy.toFixed(2))}

COLLECTION_NAMES = [
    "01_Characters",
    "02_Furniture_Props",
    "03_Architecture",
    "04_Vehicles",
    "05_Cameras_Lights",
]


def resolve_glb_path():
    base_dir = None
    if "__file__" in globals():
        base_dir = os.path.dirname(os.path.abspath(__file__))
    if (not base_dir or not os.path.exists(os.path.join(base_dir, GLB_FILENAME))) and bpy.data.filepath:
        base_dir = os.path.dirname(bpy.data.filepath)
    if not base_dir:
        base_dir = os.getcwd()
    return os.path.join(base_dir, GLB_FILENAME)


def get_or_create_collection(name, parent):
    col = bpy.data.collections.get(name)
    if col is None:
        col = bpy.data.collections.new(name)
        parent.children.link(col)
    elif col.name not in parent.children:
        parent.children.link(col)
    return col


def move_tree_to_collection(obj, target_col, visited=None):
    if visited is None:
        visited = set()
    if obj.name in visited:
        return
    visited.add(obj.name)
    for col in list(obj.users_collection):
        col.objects.unlink(obj)
    target_col.objects.link(obj)
    for child in obj.children:
        move_tree_to_collection(child, target_col, visited)


def clear_default_scene_objects():
    for name in ("Cube", "Light", "Camera"):
        obj = bpy.data.objects.get(name)
        if obj is not None:
            bpy.data.objects.remove(obj, do_unlink=True)


def organize_collections(imported_objs):
    scene_col = bpy.context.scene.collection
    col_map = {name: get_or_create_collection(name, scene_col) for name in COLLECTION_NAMES}
    for obj in imported_objs:
        if obj.parent is not None:
            continue
        matched = None
        for cname in COLLECTION_NAMES:
            if obj.name == cname or obj.name.startswith(cname):
                matched = col_map[cname]
                break
        if matched is not None:
            for child in list(obj.children):
                move_tree_to_collection(child, matched)
            move_tree_to_collection(obj, matched)


def setup_world_and_lighting(imported_objs):
    scene = bpy.context.scene
    if SETUP_WORLD_SKY:
        if scene.world is None:
            scene.world = bpy.data.worlds.new("LifeSim_World")
        if bpy.app.version < (5, 0, 0):
            scene.world.use_nodes = True
        nt = scene.world.node_tree
        bg = next((n for n in nt.nodes if n.type == "BACKGROUND"), None)
        if bg is None:
            bg = nt.nodes.new("ShaderNodeBackground")
        bg.inputs[0].default_value = SKY_COLOR_LINEAR
        bg.inputs[1].default_value = 0.7

    lights = [o for o in imported_objs if o.type == "LIGHT"]
    if not lights:
        sun_data = bpy.data.lights.new(name="LifeSim_Sun", type="SUN")
        sun_data.color = SUN_COLOR_LINEAR
        sun_data.energy = SUN_ENERGY
        sun_obj = bpy.data.objects.new(name="LifeSim_Sun", object_data=sun_data)
        target_col = get_or_create_collection("05_Cameras_Lights", scene.collection)
        target_col.objects.link(sun_obj)
        # Convert Three.js Y-up vector into Blender Z-up roughly
        vec = Vector((SUN_DIRECTION[0], -SUN_DIRECTION[2], SUN_DIRECTION[1]))
        if vec.length > 0.001:
            sun_obj.rotation_euler = vec.to_track_quat("Z", "Y").to_euler()
        else:
            sun_obj.rotation_euler = (math.radians(48), 0.0, math.radians(32))

    if FRAME_IMPORTED_CAMERA:
        cams = [o for o in imported_objs if o.type == "CAMERA"]
        if cams:
            scene.camera = cams[0]


def configure_render_engine():
    scene = bpy.context.scene
    engine_ids = [item.identifier for item in bpy.types.RenderSettings.bl_rna.properties["engine"].enum_items]
    if "BLENDER_EEVEE_NEXT" in engine_ids:
        scene.render.engine = "BLENDER_EEVEE_NEXT"
    elif "BLENDER_EEVEE" in engine_ids:
        scene.render.engine = "BLENDER_EEVEE"


def apply_toon_shader(mat):
    if (bpy.app.version < (5, 0, 0) and not mat.use_nodes) or not mat.node_tree:
        return
    nt = mat.node_tree
    bsdf = next((n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"), None)
    out_node = next((n for n in nt.nodes if n.type == "OUTPUT_MATERIAL"), None)
    if bsdf is None or out_node is None:
        return

    # Lamps and glass stay what they are.
    through = bsdf.inputs.get("Transmission Weight") or bsdf.inputs.get("Transmission")
    if through and (through.is_linked or through.default_value > 0.01):
        return
    shine = bsdf.inputs.get("Emission Color") or bsdf.inputs.get("Emission")
    strength = bsdf.inputs.get("Emission Strength")
    if shine and (shine.is_linked or max(tuple(shine.default_value)[:3]) > 0.01) and (strength is None or strength.default_value > 0.01):
        return

    base_input = bsdf.inputs.get("Base Color")
    base_color = tuple(base_input.default_value) if base_input else (0.8, 0.8, 0.8, 1.0)
    tex_link = base_input.links[0].from_socket if (base_input and base_input.is_linked) else None

    diffuse = nt.nodes.new("ShaderNodeBsdfDiffuse")
    diffuse.inputs[0].default_value = (1.0, 1.0, 1.0, 1.0)
    diffuse.location = (bsdf.location.x - 420, bsdf.location.y + 180)

    s2rgb = nt.nodes.new("ShaderNodeShaderToRGB")
    s2rgb.location = (bsdf.location.x - 220, bsdf.location.y + 180)
    nt.links.new(diffuse.outputs[0], s2rgb.inputs[0])
    relief = bsdf.inputs.get("Normal")
    if relief and relief.is_linked:
        nt.links.new(relief.links[0].from_socket, diffuse.inputs["Normal"])

    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.location = (bsdf.location.x - 20, bsdf.location.y + 180)
    ramp.color_ramp.interpolation = "CONSTANT"
    ramp.color_ramp.elements[0].position = 0.0
    ramp.color_ramp.elements[0].color = (0.58, 0.56, 0.64, 1.0)
    ramp.color_ramp.elements[1].position = 0.36
    ramp.color_ramp.elements[1].color = (1.0, 1.0, 1.0, 1.0)
    nt.links.new(s2rgb.outputs[0], ramp.inputs[0])

    mix_node = None
    try:
        mix_node = nt.nodes.new("ShaderNodeMix")
        mix_node.data_type = "RGBA"
        mix_node.blend_type = "MULTIPLY"
        mix_node.inputs[0].default_value = 1.0
        mix_node.inputs[6].default_value = base_color
        if tex_link is not None:
            nt.links.new(tex_link, mix_node.inputs[6])
        nt.links.new(ramp.outputs[0], mix_node.inputs[7])
        color_out = mix_node.outputs[2]
    except Exception:
        mix_node = nt.nodes.new("ShaderNodeMixRGB")
        mix_node.blend_type = "MULTIPLY"
        mix_node.inputs[0].default_value = 1.0
        mix_node.inputs[1].default_value = base_color
        if tex_link is not None:
            nt.links.new(tex_link, mix_node.inputs[1])
        nt.links.new(ramp.outputs[0], mix_node.inputs[2])
        color_out = mix_node.outputs[0]

    mix_node.location = (bsdf.location.x + 220, bsdf.location.y + 180)

    # Leaves and other cut-outs keep their holes.
    alpha = bsdf.inputs.get("Alpha")
    if alpha and (alpha.is_linked or alpha.default_value < 0.999):
        clear = nt.nodes.new("ShaderNodeBsdfTransparent")
        cut = nt.nodes.new("ShaderNodeMixShader")
        cut.location = (bsdf.location.x + 420, bsdf.location.y + 180)
        cut.inputs[0].default_value = alpha.default_value
        if alpha.is_linked:
            nt.links.new(alpha.links[0].from_socket, cut.inputs[0])
        nt.links.new(clear.outputs[0], cut.inputs[1])
        nt.links.new(color_out, cut.inputs[2])
        color_out = cut.outputs[0]
    nt.links.new(color_out, out_node.inputs[0])


GROUPS = {"01_Main_Body": "THEME04", "02_Face_Eyes": "THEME03",
          "03_SoftBody_Physics": "THEME02", "04_Attachments": "THEME01"}


def configure_armature(arm, springs):
    modern = hasattr(arm.data, "collections")
    owner = arm.data.collections if modern else arm.pose.bone_groups
    groups = {key: owner.get(key) or owner.new(name=key) for key in GROUPS}
    for pb in arm.pose.bones:
        name = pb.name
        region = pb.bone.get("blenderBoneGroup") or pb.get("blenderBoneGroup")
        if region not in groups:
            region = ("03_SoftBody_Physics" if name.startswith("soft_") else
                      "02_Face_Eyes" if any(s in name.lower() for s in ("head", "eye", "jaw", "face")) else
                      "01_Main_Body")
        if modern:
            groups[region].assign(pb.bone)
            pb.bone.color.palette = GROUPS[region]
        else:
            groups[region].color_set = GROUPS[region]
            pb.bone_group = groups[region]
        if name not in springs:
            continue
        spring = springs[name]
        for key, value in spring.items():
            if value is not None:
                pb["lifesim_spring_" + key] = json.dumps(value) if isinstance(value, list) else value
        pb["wiggle_enable"] = True
        pb["wiggle_mass"] = spring["massKg"]
        for key in ("stiffness", "damping"):
            value = spring[key]
            pb["wiggle_" + key] = sum(value.values()) / len(value) if isinstance(value, dict) else value

    if not SETUP_LIMB_IK:
        return
    for side in ("l", "r"):
        for joint, end, direction in (("Shin", "Foot", -1), ("Forearm", "Hand", 1)):
            limb = arm.pose.bones.get(side + joint)
            tip = arm.pose.bones.get(side + end)
            if not limb or not tip or not limb.parent:
                continue
            axis = (tip.head - limb.parent.head).normalized()
            elbow = limb.head - limb.parent.head
            bend = elbow - axis * elbow.dot(axis)
            if bend.length < 0.001:
                bend = Vector((0, direction, 0))
            pole = limb.head + bend.normalized() * 0.45
            targets = []
            for role, point in (("IK", tip.head), ("Pole", pole)):
                target = bpy.data.objects.new(side + end + "_" + role, None)
                arm.users_collection[0].objects.link(target)
                target.parent = arm
                target.location = point.copy()
                target.empty_display_type = 'SPHERE'
                target.empty_display_size = 0.06
                targets.append(target)
            constraint = limb.constraints.new("IK")
            constraint.name = "LifeSim FK / IK"
            constraint.target, constraint.pole_target = targets
            constraint.chain_count = 2
            # Influence zero leaves all imported FK actions and NLA strips untouched.
            constraint.influence = 0.0


def configure_rigs(objects, folder):
    path = os.path.join(folder, "spring_bones.json")
    rows = []
    if os.path.isfile(path):
        with open(path, encoding="utf8") as stream:
            rows = json.load(stream)["bones"]
    for obj in objects:
        if obj.type == "ARMATURE":
            lineage = set()
            node = obj
            while node:
                lineage.add(node.name.split(".")[0])
                node = node.parent
            selected = [r for r in rows if r["character"] in lineage]
            configure_armature(obj, {r["boneName"]: r for r in selected or rows})
        elif obj.type == "MESH" and obj.get("isInternalAnatomy"):
            col = get_or_create_collection("01b_Internal_Anatomy", bpy.context.scene.collection)
            for old in list(obj.users_collection):
                old.objects.unlink(obj)
            col.objects.link(obj)
            col.hide_viewport = True


def apply_scene_timeline(imported_objs):
    if not SCENE_TIMELINE_JSON:
        return
    tl = json.loads(SCENE_TIMELINE_JSON)
    scene = bpy.context.scene
    fps = int(max(1, min(120, tl.get("fps", 30))))
    frames = int(max(2, tl.get("frames", 120)))
    scene.render.fps = fps
    scene.frame_start = 1
    scene.frame_end = frames

    cam_keys = tl.get("cameraKeys") or []
    if cam_keys:
        cam_obj = scene.camera
        if cam_obj is None:
            cam_data = bpy.data.cameras.new(name="LifeSim_DirectorCam")
            cam_obj = bpy.data.objects.new(name="LifeSim_DirectorCam", object_data=cam_data)
            get_or_create_collection("05_Cameras_Lights", scene.collection).objects.link(cam_obj)
            scene.camera = cam_obj
        cam_obj.data.sensor_fit = "VERTICAL"
        cam_obj.data.sensor_height = 24.0
        for ck in cam_keys:
            f = int(ck.get("frame", 0)) + 1
            px, py, pz = ck.get("pos", [0.0, 1.5, 4.0])
            tx, ty, tz = ck.get("target", [0.0, 1.0, 0.0])
            loc = Vector((px, -pz, py))
            tgt = Vector((tx, -tz, ty))
            cam_obj.location = loc
            direction = tgt - loc
            if direction.length > 0.001:
                cam_obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
            fov_deg = max(15.0, min(95.0, float(ck.get("fov", 42.0))))
            cam_obj.data.lens = 12.0 / math.tan(math.radians(fov_deg) / 2.0)
            cam_obj.keyframe_insert(data_path="location", frame=f)
            cam_obj.keyframe_insert(data_path="rotation_euler", frame=f)
            cam_obj.data.keyframe_insert(data_path="lens", frame=f)
        if cam_obj.animation_data and cam_obj.animation_data.action and hasattr(cam_obj.animation_data.action, "fcurves"):
            interp_map = {"cut": "CONSTANT", "linear": "LINEAR", "smooth": "BEZIER"}
            for fc in cam_obj.animation_data.action.fcurves:
                for kp in fc.keyframe_points:
                    frame_idx = int(round(kp.co.x)) - 1
                    match = next((ck for ck in cam_keys if int(ck.get("frame", 0)) == frame_idx), None)
                    if match:
                        kp.interpolation = interp_map.get(match.get("transition", "smooth"), "BEZIER")

    for track in tl.get("actorTracks") or []:
        tname = str(track.get("name", ""))
        keys = track.get("keys") or []
        if not tname or not keys:
            continue
        target_obj = next((o for o in imported_objs if o.name == tname or o.name.startswith(tname + ".")), None)
        if target_obj is None:
            continue
        for k in keys:
            f = int(k.get("frame", 0)) + 1
            x, y, z = float(k.get("x", 0.0)), float(k.get("y", 0.0)), float(k.get("z", 0.0))
            yaw_deg = float(k.get("yawDeg", 0.0))
            target_obj.location = (x, -z, y)
            target_obj.rotation_euler = (0.0, 0.0, math.radians(yaw_deg))
            target_obj.keyframe_insert(data_path="location", frame=f)
            target_obj.keyframe_insert(data_path="rotation_euler", frame=f)


def main():
    glb_path = resolve_glb_path()
    if not os.path.exists(glb_path):
        raise FileNotFoundError(f"Could not find {GLB_FILENAME} at {glb_path}")

    if CLEAR_DEFAULT_CUBE:
        clear_default_scene_objects()

    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=glb_path)
    imported = [o for o in bpy.data.objects if o not in before]

    organize_collections(imported)
    configure_rigs(imported, os.path.dirname(glb_path))
    setup_world_and_lighting(imported)
    apply_scene_timeline(imported)
    configure_render_engine()

    if USE_TOON_SHADING:
        seen_mats = set()
        for obj in imported:
            if obj.type != "MESH" or not obj.data or not getattr(obj.data, "materials", None):
                continue
            for mat in obj.data.materials:
                if mat and mat.name not in seen_mats:
                    seen_mats.add(mat.name)
                    apply_toon_shader(mat)

    print(f"[LifeSim] Imported {len(imported)} object(s) from {GLB_FILENAME} into organized collections.")


if __name__ == "__main__":
    main()
`;
}

/** Generate the portable Apache-2.0 / creator-rights notice included inside exported bundles. */
export function buildExportLicenseNotice(meta: { appVersion?: string; worldName?: string; placeName?: string } = {}): string {
  const version = meta.appVersion ? ` (${meta.appVersion})` : '';
  const where = [meta.worldName, meta.placeName].filter(Boolean).join(' / ');
  return [
    `LifeSim Base Edition Scene Export${version}`,
    where ? `Source Scene: ${where}` : '',
    '',
    '1. LifeSim Base Edition engine code and built-in procedural assets are',
    '   licensed under the Apache License, Version 2.0 (Apache-2.0).',
    '   See THIRD_PARTY_NOTICES.md in the LifeSim repository for attribution.',
    '',
    '2. Characters, rooms, layouts, stories, and custom edits you create',
    '   belong to you. You are free to render, remix, rig, print, or import',
    '   them into Blender, Godot, Unity, Unreal, or other 3D tools.',
    '',
    '3. Keep exported scenes compliant with applicable laws and platform',
    '   rules when sharing publicly.',
  ]
    .filter((line, idx, arr) => !(line === '' && arr[idx - 1] === ''))
    .join('\n');
}
