"""Bake the unified MakeHuman CC0 human asset + skeleton + weights + morphs (Python 3 stdlib only).

Usage:
  python3 scripts/bake-universal-human.py \
    --mh-data .cache/makehuman-cc0/data \
    --out apps/web/src/lib/rig3d/universal-human.json

Source: github.com/makehumancommunity/makehuman, commit a8bc2d54ff0ac92e78ff71431b1023eda42bf482 (CC0 1.0).
"""

import argparse
import base64
import hashlib
import json
import math
import struct
from collections import defaultdict
from pathlib import Path

SOURCE_HASH = "8e761e6624b8f54536409135d1636da63b32486a90d4897f84e121d144f6fb4c"
SCALE_M = 0.1  # MakeHuman base.obj units are decimeters -> meters
POS_QUANT = 10000.0  # 0.1 mm resolution in Int16

BODY_VERT_COUNT = 13380

BONE_NAMES = [
    "hips",       # 0
    "spine",      # 1
    "chest",      # 2
    "neck",       # 3
    "head",       # 4
    "lShoulder",  # 5
    "lUpperArm",  # 6
    "lForearm",   # 7
    "lHand",      # 8
    "rShoulder",  # 9
    "rUpperArm",  # 10
    "rForearm",   # 11
    "rHand",      # 12
    "lThigh",     # 13
    "lShin",      # 14
    "lFoot",      # 15
    "rThigh",     # 16
    "rShin",      # 17
    "rFoot",      # 18
    "lThumb1",    # 19
    "lThumb2",    # 20
    "lIndex1",    # 21
    "lIndex2",    # 22
    "lMiddle1",   # 23
    "lMiddle2",   # 24
    "lRing1",     # 25
    "lRing2",     # 26
    "lPinky1",    # 27
    "lPinky2",    # 28
    "rThumb1",    # 29
    "rThumb2",    # 30
    "rIndex1",    # 31
    "rIndex2",    # 32
    "rMiddle1",   # 33
    "rMiddle2",   # 34
    "rRing1",     # 35
    "rRing2",     # 36
    "rPinky1",    # 37
    "rPinky2",    # 38
    "lToe",       # 39
    "rToe",       # 40
]

BONE_PARENTS = [
    -1,  # 0 hips
    0,   # 1 spine
    1,   # 2 chest
    2,   # 3 neck
    3,   # 4 head
    2,   # 5 lShoulder
    5,   # 6 lUpperArm
    6,   # 7 lForearm
    7,   # 8 lHand
    2,   # 9 rShoulder
    9,   # 10 rUpperArm
    10,  # 11 rForearm
    11,  # 12 rHand
    0,   # 13 lThigh
    13,  # 14 lShin
    14,  # 15 lFoot
    0,   # 16 rThigh
    16,  # 17 rShin
    17,  # 18 rFoot
    8,   # 19 lThumb1
    19,  # 20 lThumb2
    8,   # 21 lIndex1
    21,  # 22 lIndex2
    8,   # 23 lMiddle1
    23,  # 24 lMiddle2
    8,   # 25 lRing1
    25,  # 26 lRing2
    8,   # 27 lPinky1
    27,  # 28 lPinky2
    12,  # 29 rThumb1
    29,  # 30 rThumb2
    12,  # 31 rIndex1
    31,  # 32 rIndex2
    12,  # 33 rMiddle1
    33,  # 34 rMiddle2
    12,  # 35 rRing1
    35,  # 36 rRing2
    12,  # 37 rPinky1
    37,  # 38 rPinky2
    15,  # 39 lToe
    18,  # 40 rToe
]

BONE_INDEX = {name: i for i, name in enumerate(BONE_NAMES)}

# Joint anchor groups in MakeHuman base.obj for each of our 19 canonical bones
BONE_ANCHOR_GROUPS = [
    ["joint-pelvis", "joint-spine-4", "pelvis.L____head"],  # 0 hips (special handling below)
    ["joint-spine-2", "joint-spine-3"],                     # 1 spine
    ["joint-spine-1"],                                      # 2 chest
    ["joint-neck-1", "neck01____head"],                     # 3 neck
    ["joint-head"],                                         # 4 head
    ["joint-l-clavicle"],                                   # 5 lShoulder
    ["joint-l-shoulder"],                                   # 6 lUpperArm
    ["joint-l-elbow"],                                      # 7 lForearm
    ["joint-l-hand"],                                       # 8 lHand
    ["joint-r-clavicle"],                                   # 9 rShoulder
    ["joint-r-shoulder"],                                   # 10 rUpperArm
    ["joint-r-elbow"],                                      # 11 rForearm
    ["joint-r-hand"],                                       # 12 rHand
    ["joint-l-upper-leg"],                                  # 13 lThigh
    ["joint-l-knee"],                                       # 14 lShin
    ["joint-l-ankle"],                                      # 15 lFoot
    ["joint-r-upper-leg"],                                  # 16 rThigh
    ["joint-r-knee"],                                       # 17 rShin
    ["joint-r-ankle"],                                      # 18 rFoot
]

NECK_SPLIT_Y_M = 0.550  # Mid-neck quad loop split between head_skin and torso_skin


def map_mhw_bone(mhw_name: str) -> int:
    if mhw_name in ("root", "pelvis.L", "pelvis.R", "spine05", "spine04"):
        return BONE_INDEX["hips"]
    if mhw_name in ("spine03", "spine02"):
        return BONE_INDEX["spine"]
    if mhw_name in ("spine01", "breast.L", "breast.R"):
        return BONE_INDEX["chest"]
    if mhw_name.startswith("neck"):
        return BONE_INDEX["neck"]
    if mhw_name in ("clavicle.L", "shoulder01.L"):
        return BONE_INDEX["lShoulder"]
    if mhw_name in ("upperarm01.L", "upperarm02.L"):
        return BONE_INDEX["lUpperArm"]
    if mhw_name in ("lowerarm01.L", "lowerarm02.L"):
        return BONE_INDEX["lForearm"]
    if mhw_name == "wrist.L" or (mhw_name.startswith("metacarpal") and mhw_name.endswith(".L")):
        return BONE_INDEX["lHand"]
    for fidx, fname in ((1, "Thumb"), (2, "Index"), (3, "Middle"), (4, "Ring"), (5, "Pinky")):
        if mhw_name == f"finger{fidx}-1.L":
            return BONE_INDEX[f"l{fname}1"]
        if mhw_name in (f"finger{fidx}-2.L", f"finger{fidx}-3.L"):
            return BONE_INDEX[f"l{fname}2"]
    if mhw_name in ("clavicle.R", "shoulder01.R"):
        return BONE_INDEX["rShoulder"]
    if mhw_name in ("upperarm01.R", "upperarm02.R"):
        return BONE_INDEX["rUpperArm"]
    if mhw_name in ("lowerarm01.R", "lowerarm02.R"):
        return BONE_INDEX["rForearm"]
    if mhw_name == "wrist.R" or (mhw_name.startswith("metacarpal") and mhw_name.endswith(".R")):
        return BONE_INDEX["rHand"]
    for fidx, fname in ((1, "Thumb"), (2, "Index"), (3, "Middle"), (4, "Ring"), (5, "Pinky")):
        if mhw_name == f"finger{fidx}-1.R":
            return BONE_INDEX[f"r{fname}1"]
        if mhw_name in (f"finger{fidx}-2.R", f"finger{fidx}-3.R"):
            return BONE_INDEX[f"r{fname}2"]
    if mhw_name in ("upperleg01.L", "upperleg02.L"):
        return BONE_INDEX["lThigh"]
    if mhw_name in ("lowerleg01.L", "lowerleg02.L"):
        return BONE_INDEX["lShin"]
    if mhw_name == "foot.L":
        return BONE_INDEX["lFoot"]
    if mhw_name.startswith("toe") and mhw_name.endswith(".L"):
        return BONE_INDEX["lToe"]
    if mhw_name in ("upperleg01.R", "upperleg02.R"):
        return BONE_INDEX["rThigh"]
    if mhw_name in ("lowerleg01.R", "lowerleg02.R"):
        return BONE_INDEX["rShin"]
    if mhw_name == "foot.R":
        return BONE_INDEX["rFoot"]
    if mhw_name.startswith("toe") and mhw_name.endswith(".R"):
        return BONE_INDEX["rToe"]
    # head, jaw, facial muscles, tongue, eyes, special* -> head
    return BONE_INDEX["head"]


def b64_pack(fmt: str, values) -> str:
    return base64.b64encode(struct.pack(f"<{len(values)}{fmt}", *values)).decode("ascii")


def parse_obj(path: Path):
    verts = []
    vts = []
    groups = defaultdict(list)
    group_verts = defaultdict(set)
    cur = ""
    for line in path.read_text().splitlines():
        parts = line.split()
        if not parts:
            continue
        if parts[0] == "v":
            verts.append([float(parts[1]) * SCALE_M, float(parts[2]) * SCALE_M, float(parts[3]) * SCALE_M])
        elif parts[0] == "vt":
            vts.append((float(parts[1]), float(parts[2])))
        elif parts[0] == "g":
            cur = parts[1]
        elif parts[0] == "f":
            poly = []
            for tok in parts[1:]:
                vi = int(tok.split("/")[0]) - 1
                poly.append(vi)
                group_verts[cur].add(vi)
            groups[cur].append(poly)
    return verts, vts, groups, group_verts


def parse_target(path: Path):
    out = {}
    if not path.exists():
        raise FileNotFoundError(f"Missing MakeHuman target: {path}")
    for line in path.read_text().splitlines():
        s = line.strip()
        if not s or s.startswith("#"):
            continue
        parts = s.split()
        vi = int(parts[0])
        dx = float(parts[1]) * SCALE_M
        dy = float(parts[2]) * SCALE_M
        dz = float(parts[3]) * SCALE_M
        if abs(dx) + abs(dy) + abs(dz) > 1e-6:
            out[vi] = [dx, dy, dz]
    return out


def combine_targets(targets_dir: Path, weighted_specs):
    """Combine multiple weighted .target files: [(relpath, weight), ...]."""
    acc = {}
    for rel, w in weighted_specs:
        d = parse_target(targets_dir / rel)
        for vi, (dx, dy, dz) in d.items():
            prev = acc.get(vi)
            if prev is None:
                acc[vi] = [dx * w, dy * w, dz * w]
            else:
                prev[0] += dx * w
                prev[1] += dy * w
                prev[2] += dz * w
    return acc


def triangulate(faces):
    tris = []
    for poly in faces:
        if len(poly) == 3:
            tris.append((poly[0], poly[1], poly[2]))
        elif len(poly) >= 4:
            for k in range(1, len(poly) - 1):
                tris.append((poly[0], poly[k], poly[k + 1]))
    return tris


def head_uv(pos):
    x, y, z = pos
    # Front-focused cylindrical-planar wrap around head core (0, *, 0.072)
    dx = x
    dz = z - 0.072
    angle = math.atan2(dx, dz)  # -pi..pi, 0 at +Z front
    # Stretch front hemisphere gently so face gets ~68% of U width
    u = 0.5 + 0.5 * (angle / math.pi)
    v = 0.505 + 0.485 * max(0.0, min(1.0, (y - NECK_SPLIT_Y_M) / (0.855 - NECK_SPLIT_Y_M)))
    return (max(0.0, min(1.0, u)), max(0.50, min(1.0, v)))


def torso_uv(pos, is_front: bool):
    x, y, _z = pos
    u_center = 0.25 if is_front else 0.75
    # Fit full arm span [-0.50, +0.50] into [0.02..0.48] or [0.52..0.98]
    u = u_center + max(-0.22, min(0.22, x * 0.42))
    v = 0.015 + 0.475 * max(0.0, min(1.0, (y - (-0.822)) / (NECK_SPLIT_Y_M - (-0.822))))
    return (u, v)


def mouth_topology(quads):
    """Trace concentric lip loops on the pinned MakeHuman quad mesh, from the midline toward +X."""
    adjacent = defaultdict(set)
    corners = defaultdict(set)
    for face in quads:
        for i, vertex in enumerate(face):
            a, b = face[i - 1], face[(i + 1) % len(face)]
            adjacent[vertex].update((a, b))
            corners[vertex, a].add(b)
            corners[vertex, b].add(a)

    def trace(center, first):
        ring = [center]
        vertex = first
        while vertex != center:
            if vertex in ring:
                raise ValueError("Invalid lip loop on source mesh")
            prev = ring[-1]
            ring.append(vertex)
            vertex, = adjacent[vertex] - {prev} - corners[vertex, prev]
        return ring

    # Contact edge first, followed by concentric loops on the outer and inner surfaces.
    seeds = [(520, 7267), (474, 7229), (468, 7224), (509, 7257), (467, 7223),
             (466, 7222), (455, 7214), (362, 7118), (5342, 11945),
             (537, 7282), (554, 7297), (571, 7312), (588, 7327)]
    rings = [trace(*seed) for seed in seeds]
    if any(len(row) != 38 for row in rings):
        raise ValueError("Unexpected lip topology")
    lining = set(rings[0])
    pending = [537]  # immediately inside the contact edge
    while pending:
        vertex = pending.pop()
        if vertex not in lining:
            lining.add(vertex)
            pending.extend(adjacent[vertex] - lining)
    return rings, lining


def split_submesh_with_seam_dups(tris, verts, uv_fn, is_head: bool, mouth_bag_set=None):
    """Build local submesh vertex table & triangles, duplicating triangles/vertices cleanly at UV seams."""
    local_src = []
    local_uvs = []
    local_map = {}  # (src_vi, uq, vq) -> local_idx
    local_tris = []

    def add_vert(src_vi, u, v):
        uq = int(round(max(0.0, min(1.0, u)) * 65535))
        vq = int(round(max(0.0, min(1.0, v)) * 65535))
        key = (src_vi, uq, vq)
        idx = local_map.get(key)
        if idx is None:
            idx = len(local_src)
            local_map[key] = idx
            local_src.append(src_vi)
            local_uvs.append((uq, vq))
        return idx

    for a, b, c in tris:
        if is_head:
            if all(v in mouth_bag_set for v in (a, b, c)):
                uvs_raw = [(0.08, 0.518), (0.08, 0.518), (0.08, 0.518)]
            else:
                uvs_raw = [uv_fn(verts[a], True), uv_fn(verts[b], True), uv_fn(verts[c], True)]
                # Handle wrap-around across back-of-head +/-pi seam (u near 0 and u near 1)
                us = [p[0] for p in uvs_raw]
                if max(us) - min(us) > 0.5:
                    uvs_raw = [(1.0 - 1e-4 if u < 0.5 else u, v) for (u, v) in uvs_raw]
        else:
            tri_front = ((verts[a][2] + verts[b][2] + verts[c][2]) / 3.0) >= 0.015
            uvs_raw = [uv_fn(verts[a], tri_front), uv_fn(verts[b], tri_front), uv_fn(verts[c], tri_front)]
        ia = add_vert(a, *uvs_raw[0])
        ib = add_vert(b, *uvs_raw[1])
        ic = add_vert(c, *uvs_raw[2])
        local_tris.extend((ia, ib, ic))

    uv_flat = []
    for uq, vq in local_uvs:
        uv_flat.extend((uq, vq))
    return local_src, uv_flat, local_tris



def compute_smooth_normals(verts, tris):
    norms = [[0.0, 0.0, 0.0] for _ in range(len(verts))]
    for a, b, c in tris:
        ax, ay, az = verts[a]
        bx, by, bz = verts[b]
        cx, cy, cz = verts[c]
        ux, uy, uz = bx - ax, by - ay, bz - az
        vx, vy, vz = cx - ax, cy - ay, cz - az
        nx = uy * vz - uz * vy
        ny = uz * vx - ux * vz
        nz = ux * vy - uy * vx
        for idx in (a, b, c):
            norms[idx][0] += nx
            norms[idx][1] += ny
            norms[idx][2] += nz
    for i, n in enumerate(norms):
        l = math.sqrt(n[0] * n[0] + n[1] * n[1] + n[2] * n[2]) or 1.0
        norms[i] = [n[0] / l, n[1] / l, n[2] / l]
    return norms


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--mh-data", type=Path, default=Path(".cache/makehuman-cc0/data"))
    parser.add_argument("--out", type=Path, default=Path("apps/web/src/lib/rig3d/universal-human.json"))
    args = parser.parse_args()

    mh = args.mh_data
    base_obj = mh / "3dobjs/base.obj"
    raw_bytes = base_obj.read_bytes()
    digest = hashlib.sha256(raw_bytes).hexdigest()
    if digest != SOURCE_HASH:
        raise ValueError(f"base.obj hash mismatch: {digest} != {SOURCE_HASH}")

    verts, _vts, groups, group_verts = parse_obj(base_obj)
    mhskel = json.loads((mh / "rigs/default.mhskel").read_text())
    mhw = json.loads((mh / "rigs/default_weights.mhw").read_text())["weights"]
    targets_dir = mh / "targets"

    # Compute young-adult neutral macro offset = 0.5 * (female_young_avg + male_young_avg)
    fem_avg = combine_targets(
        targets_dir,
        [
            ("macrodetails/caucasian-female-young.target", 1.0 / 3.0),
            ("macrodetails/african-female-young.target", 1.0 / 3.0),
            ("macrodetails/asian-female-young.target", 1.0 / 3.0),
        ],
    )
    mal_avg = combine_targets(
        targets_dir,
        [
            ("macrodetails/caucasian-male-young.target", 1.0 / 3.0),
            ("macrodetails/african-male-young.target", 1.0 / 3.0),
            ("macrodetails/asian-male-young.target", 1.0 / 3.0),
        ],
    )
    neutral_offset = {}
    for vi in set(fem_avg.keys()) | set(mal_avg.keys()):
        f = fem_avg.get(vi, (0.0, 0.0, 0.0))
        m = mal_avg.get(vi, (0.0, 0.0, 0.0))
        neutral_offset[vi] = [0.5 * (f[0] + m[0]), 0.5 * (f[1] + m[1]), 0.5 * (f[2] + m[2])]

    # Apply young-adult neutral offset to all base.obj verts (body + helpers + joint cubes!)
    neutral_verts = []
    for i, v in enumerate(verts):
        off = neutral_offset.get(i)
        if off:
            neutral_verts.append([v[0] + off[0], v[1] + off[1], v[2] + off[2]])
        else:
            neutral_verts.append([v[0], v[1], v[2]])

    # Shift floor cleanly so standing neutral feet rest near y = 0 (keep base offset tracked!)
    body_min_y = min(neutral_verts[i][1] for i in range(BODY_VERT_COUNT))
    for i in range(len(neutral_verts)):
        neutral_verts[i][1] -= body_min_y

    # Update NECK_SPLIT_Y_M relative to floor-grounded young neutral!
    # Check neutral midline front neck at v[815] (original y = 0.5637 - body_min_y_orig)
    neck_split_y = neutral_verts[815][1] - 0.012  # cleanly below v[815]

    # Joint vertex index lists from mhskel + base.obj groups
    skel_joints = mhskel["joints"]
    bone_joint_vidxs = [
        skel_joints["spine05____head"],         # 0 hips
        skel_joints["spine03____head"],         # 1 spine
        skel_joints["spine01____head"],         # 2 chest
        skel_joints["neck01____head"],          # 3 neck
        skel_joints["head____head"],            # 4 head
        skel_joints["clavicle.L____head"],      # 5 lShoulder
        skel_joints["shoulder01.L____tail"],    # 6 lUpperArm
        skel_joints["lowerarm01.L____head"],    # 7 lForearm
        skel_joints["wrist.L____head"],         # 8 lHand
        skel_joints["clavicle.R____head"],      # 9 rShoulder
        skel_joints["shoulder01.R____tail"],    # 10 rUpperArm
        skel_joints["lowerarm01.R____head"],    # 11 rForearm
        skel_joints["wrist.R____head"],         # 12 rHand
        skel_joints["upperleg01.L____head"],    # 13 lThigh
        skel_joints["lowerleg01.L____head"],    # 14 lShin
        skel_joints["foot.L____head"],          # 15 lFoot
        skel_joints["upperleg01.R____head"],    # 16 rThigh
        skel_joints["lowerleg01.R____head"],    # 17 rShin
        skel_joints["foot.R____head"],          # 18 rFoot
        skel_joints["finger1-1.L____head"],     # 19 lThumb1
        skel_joints["finger1-2.L____head"],     # 20 lThumb2
        skel_joints["finger2-1.L____head"],     # 21 lIndex1
        skel_joints["finger2-2.L____head"],     # 22 lIndex2
        skel_joints["finger3-1.L____head"],     # 23 lMiddle1
        skel_joints["finger3-2.L____head"],     # 24 lMiddle2
        skel_joints["finger4-1.L____head"],     # 25 lRing1
        skel_joints["finger4-2.L____head"],     # 26 lRing2
        skel_joints["finger5-1.L____head"],     # 27 lPinky1
        skel_joints["finger5-2.L____head"],     # 28 lPinky2
        skel_joints["finger1-1.R____head"],     # 29 rThumb1
        skel_joints["finger1-2.R____head"],     # 30 rThumb2
        skel_joints["finger2-1.R____head"],     # 31 rIndex1
        skel_joints["finger2-2.R____head"],     # 32 rIndex2
        skel_joints["finger3-1.R____head"],     # 33 rMiddle1
        skel_joints["finger3-2.R____head"],     # 34 rMiddle2
        skel_joints["finger4-1.R____head"],     # 35 rRing1
        skel_joints["finger4-2.R____head"],     # 36 rRing2
        skel_joints["finger5-1.R____head"],     # 37 rPinky1
        skel_joints["finger5-2.R____head"],     # 38 rPinky2
        skel_joints["toe1-1.L____head"] + skel_joints["toe2-1.L____head"],  # 39 lToe
        skel_joints["toe1-1.R____head"] + skel_joints["toe2-1.R____head"],  # 40 rToe
    ]

    def avg_vert_pos(v_list, verts_arr):
        n = len(v_list)
        return [
            sum(verts_arr[i][0] for i in v_list) / n,
            sum(verts_arr[i][1] for i in v_list) / n,
            sum(verts_arr[i][2] for i in v_list) / n,
        ]

    base_joints = []
    for vlist in bone_joint_vidxs:
        base_joints.extend(avg_vert_pos(vlist, neutral_verts))

    # Eye centers from helper-l-eye / helper-r-eye
    l_eye_vis = sorted(group_verts["helper-l-eye"])
    r_eye_vis = sorted(group_verts["helper-r-eye"])
    l_eye_center = avg_vert_pos(l_eye_vis, neutral_verts)
    r_eye_center = avg_vert_pos(r_eye_vis, neutral_verts)
    l_eye_radius = max(
        math.sqrt(
            (neutral_verts[i][0] - l_eye_center[0]) ** 2
            + (neutral_verts[i][1] - l_eye_center[1]) ** 2
            + (neutral_verts[i][2] - l_eye_center[2]) ** 2
        )
        for i in l_eye_vis
    )

    # Remap mhw weights to 19 bones for all vertices in base.obj
    vert_bone_weights = [defaultdict(float) for _ in range(len(verts))]
    for mhw_bone, entries in mhw.items():
        bi = map_mhw_bone(mhw_bone)
        for vi, w in entries:
            vert_bone_weights[vi][bi] += float(w)

    def pack_skin_for(vis_list):
        s_idx = []
        s_w = []
        for vi in vis_list:
            bw = vert_bone_weights[vi]
            if not bw:
                # fallback to chest or head by height
                bi = BONE_INDEX["head"] if neutral_verts[vi][1] >= neck_split_y else BONE_INDEX["chest"]
                s_idx.extend((bi, 0, 0, 0))
                s_w.extend((255, 0, 0, 0))
                continue
            top4 = sorted(bw.items(), key=lambda kv: -kv[1])[:4]
            total = sum(w for _, w in top4) or 1.0
            ints = [int(round(w / total * 255)) for _, w in top4]
            while len(ints) < 4:
                ints.append(0)
            bidxs = [b for b, _ in top4]
            while len(bidxs) < 4:
                bidxs.append(bidxs[0])
            # Adjust largest weight so sum == 255 strictly
            diff = 255 - sum(ints)
            ints[0] = max(0, min(255, ints[0] + diff))
            s_idx.extend(bidxs)
            s_w.extend(ints)
        return b64_pack("B", s_idx), b64_pack("B", s_w)

    body_skin_idx_b64, body_skin_w_b64 = pack_skin_for(range(BODY_VERT_COUNT))

    # Build body geometry + neck split + garment masks
    body_tris = triangulate(groups["body"])
    head_tris_src = []
    torso_tris_src = []
    for a, b, c in body_tris:
        cy = (neutral_verts[a][1] + neutral_verts[b][1] + neutral_verts[c][1]) / 3.0
        if cy >= neck_split_y:
            head_tris_src.append((a, b, c))
        else:
            torso_tris_src.append((a, b, c))

    max_head_y = max(neutral_verts[i][1] for i in range(BODY_VERT_COUNT))

    def head_uv_grounded(pos, _is_front=True):
        x, y, z = pos
        dx = x
        dz = z - 0.072
        angle = math.atan2(dx, dz)
        u = 0.5 + 0.5 * (angle / math.pi)
        # Start at v=0.542 so [0.502..0.534] below stays isolated for oral-cavity paint without touching neck
        v = 0.542 + 0.445 * max(0.0, min(1.0, (y - neck_split_y) / max(0.05, max_head_y - neck_split_y)))
        return (max(0.0, min(1.0, u)), max(0.54, min(1.0, v)))

    def torso_uv_grounded(pos, is_front=True):
        x, y, _z = pos
        u_center = 0.25 if is_front else 0.75
        u = u_center + max(-0.22, min(0.22, x * 0.42))
        v = 0.015 + 0.475 * max(0.0, min(1.0, y / max(0.1, neck_split_y)))
        return (u, v)

    # Classify garment masks PER ORIGINAL QUAD in groups["body"] so triangles stay cleanly paired (zero sawtooth diagonals)
    arm_bone_set = {
        BONE_INDEX[n]
        for n in (
            "lShoulder", "lUpperArm", "lForearm", "lHand",
            "lThumb1", "lThumb2", "lIndex1", "lIndex2", "lMiddle1", "lMiddle2", "lRing1", "lRing2", "lPinky1", "lPinky2",
            "rShoulder", "rUpperArm", "rForearm", "rHand",
            "rThumb1", "rThumb2", "rIndex1", "rIndex2", "rMiddle1", "rMiddle2", "rRing1", "rRing2", "rPinky1", "rPinky2",
        )
    }
    def poly_arm_weight(poly):
        w = 0.0
        for vi in poly:
            w += sum(val for bi, val in vert_bone_weights[vi].items() if bi in arm_bone_set)
        return w / len(poly)

    sh_l = avg_vert_pos(skel_joints["shoulder01.L____tail"], neutral_verts)
    wr_l = avg_vert_pos(skel_joints["wrist.L____head"], neutral_verts)
    sh_r = avg_vert_pos(skel_joints["shoulder01.R____tail"], neutral_verts)
    wr_r = avg_vert_pos(skel_joints["wrist.R____head"], neutral_verts)
    neck_pos = avg_vert_pos(skel_joints["neck01____head"], neutral_verts)

    def arm_t(pos):
        x, y, z = pos
        sh = sh_l if x >= 0 else sh_r
        wr = wr_l if x >= 0 else wr_r
        ax, ay, az = wr[0] - sh[0], wr[1] - sh[1], wr[2] - sh[2]
        denom = ax * ax + ay * ay + az * az or 1.0
        px, py, pz = x - sh[0], y - sh[1], z - sh[2]
        return (px * ax + py * ay + pz * az) / denom

    waist_y = base_joints[BONE_INDEX["spine"] * 3 + 1] - 0.03
    hip_y = base_joints[BONE_INDEX["lThigh"] * 3 + 1]
    ankle_y = base_joints[BONE_INDEX["lFoot"] * 3 + 1]

    # Map each quad index in groups["body"] to its uniform garment mask, then copy to torso triangles
    poly_masks = []
    torso_tris_src = []
    torso_poly_mask_map = []
    for poly in groups["body"]:
        pn = len(poly)
        cx = sum(neutral_verts[v][0] for v in poly) / pn
        cy = sum(neutral_verts[v][1] for v in poly) / pn
        cz = sum(neutral_verts[v][2] for v in poly) / pn
        arm_w = poly_arm_weight(poly)
        is_arm = arm_w > 0.18
        at = arm_t((cx, cy, cz)) if is_arm else -1.0
        neck_rad = math.hypot(cx, cz - neck_pos[2])

        mask = 0
        # Crewneck collar covers full trapezius/clavicle/shoulders up to neck base, scooping neatly only at front throat
        is_front_scoop = abs(cx) < 0.056 and cz > 0.052 and cy > (neck_split_y - 0.038)
        in_collar = cy <= (neck_split_y - 0.004) and not is_front_scoop
        if cy >= (hip_y + 0.01) and in_collar:
            if not is_arm and (hip_y + 0.14) <= cy <= (sh_l[1] - 0.01) and abs(cx) < 0.165:
                mask |= 1  # underwear_top
            if (not is_arm or at < 0.06) and cy <= (sh_l[1] + 0.025):
                mask |= 2  # tank
            if (not is_arm or at < 0.36):
                mask |= 4  # tee
            if (not is_arm or at < 0.92):
                mask |= 8  # longsleeve / hoodie / blazer
        if not is_arm:
            if (hip_y - 0.13) <= cy <= (waist_y - 0.04):
                mask |= 16  # underwear_bottom
            if (hip_y - 0.25) <= cy <= (waist_y + 0.01):
                mask |= 32  # shorts
            if (ankle_y + 0.015) <= cy <= (waist_y + 0.01):
                mask |= 64  # trousers / joggers / chinos
            if cy <= (ankle_y + 0.036):
                mask |= 128  # shoes

        if cy >= neck_split_y:
            # head tris handled separately below
            pass
        else:
            for k in range(1, pn - 1):
                torso_tris_src.append((poly[0], poly[k], poly[k + 1]))
                torso_poly_mask_map.append(mask)

    head_tris_src = []
    for poly in groups["body"]:
        pn = len(poly)
        cy = sum(neutral_verts[v][1] for v in poly) / pn
        if cy >= neck_split_y:
            for k in range(1, pn - 1):
                head_tris_src.append((poly[0], poly[k], poly[k + 1]))

    mouth_bag_set = {
        i for i in range(BODY_VERT_COUNT)
        if (abs(verts[i][0]) < 0.032 and 0.630 <= verts[i][1] <= 0.686 and 0.058 <= verts[i][2] <= 0.140)
        or (abs(verts[i][0]) < 0.030 and 0.686 < verts[i][1] <= 0.704 and 0.058 <= verts[i][2] <= 0.124)
    }
    lip_rings, lining = mouth_topology(groups["body"])
    h_src, h_uv, h_tris = split_submesh_with_seam_dups(head_tris_src, neutral_verts, head_uv_grounded, True, lining)
    t_src, t_uv, t_tris = split_submesh_with_seam_dups(torso_tris_src, neutral_verts, torso_uv_grounded, False)
    garment_masks = torso_poly_mask_map

    # Sternum drape blend weight per body vertex (0..255) for tops bridging cleavage naturally
    sternum_drape = []
    for i in range(BODY_VERT_COUNT):
        x, y, z = neutral_verts[i]
        # Only over front chest between nipple level and collarbone
        if 0.05 < z and (sh_l[1] - 0.22) <= y <= (sh_l[1] - 0.04) and abs(x) < 0.095:
            wx = max(0.0, 1.0 - abs(x) / 0.095)
            wy = math.sin(math.pi * (y - (sh_l[1] - 0.22)) / 0.18)
            sternum_drape.append(int(round(255 * wx * max(0.0, wy))))
        else:
            sternum_drape.append(0)

    # Compute exact UV landmarks directly from MakeHuman neutral_verts + target centroids!
    def landmark_uv_from_target(rel, side_filter=None, pick="mean"):
        vis = []
        d = parse_target(targets_dir / rel)
        for vi, vec in d.items():
            if vi >= BODY_VERT_COUNT:
                continue
            if abs(vec[0]) + abs(vec[1]) + abs(vec[2]) < 0.0005:
                continue
            x = neutral_verts[vi][0]
            if side_filter == "l" and x <= 0.002:
                continue
            if side_filter == "r" and x >= -0.002:
                continue
            vis.append(vi)
        if not vis:
            return [0.5, 0.75]
        if pick == "max_y":
            vi = max(vis, key=lambda i: neutral_verts[i][1])
            return list(head_uv_grounded(neutral_verts[vi]))
        if pick == "min_y":
            vi = min(vis, key=lambda i: neutral_verts[i][1])
            return list(head_uv_grounded(neutral_verts[vi]))
        if pick == "max_z":
            vi = max(vis, key=lambda i: neutral_verts[i][2])
            return list(head_uv_grounded(neutral_verts[vi]))
        if pick == "max_x":
            vi = max(vis, key=lambda i: neutral_verts[i][0])
            return list(head_uv_grounded(neutral_verts[vi]))
        if pick == "min_x":
            vi = min(vis, key=lambda i: neutral_verts[i][0])
            return list(head_uv_grounded(neutral_verts[vi]))
        avg = avg_vert_pos(vis, neutral_verts)
        return list(head_uv_grounded(avg))

    # Brow vertices lie just above the eye opening (y between eye top + 0.008 and +0.025)
    l_eye_ring_vis = [i for i in range(BODY_VERT_COUNT) if 0.015 <= neutral_verts[i][0] <= 0.048 and 0.70 <= neutral_verts[i][1] + body_min_y <= 0.745 and neutral_verts[i][2] > 0.12]
    landmarks = {
        "lEyeCenter": list(head_uv_grounded(l_eye_center)),
        "rEyeCenter": list(head_uv_grounded(r_eye_center)),
        "lEyeInner": list(head_uv_grounded([l_eye_center[0] - 0.013, l_eye_center[1] - 0.002, l_eye_center[2] + 0.020])),
        "lEyeOuter": list(head_uv_grounded([l_eye_center[0] + 0.014, l_eye_center[1] + 0.001, l_eye_center[2] + 0.016])),
        "lEyeTop": list(head_uv_grounded([l_eye_center[0], l_eye_center[1] + 0.007, l_eye_center[2] + 0.023])),
        "lEyeBot": list(head_uv_grounded([l_eye_center[0], l_eye_center[1] - 0.006, l_eye_center[2] + 0.022])),
        "rEyeInner": list(head_uv_grounded([r_eye_center[0] + 0.013, r_eye_center[1] - 0.002, r_eye_center[2] + 0.020])),
        "rEyeOuter": list(head_uv_grounded([r_eye_center[0] - 0.014, r_eye_center[1] + 0.001, r_eye_center[2] + 0.016])),
        "rEyeTop": list(head_uv_grounded([r_eye_center[0], r_eye_center[1] + 0.007, r_eye_center[2] + 0.023])),
        "rEyeBot": list(head_uv_grounded([r_eye_center[0], r_eye_center[1] - 0.006, r_eye_center[2] + 0.022])),
        "lBrowInner": list(head_uv_grounded([l_eye_center[0] - 0.015, l_eye_center[1] + 0.020, l_eye_center[2] + 0.024])),
        "lBrowArch": list(head_uv_grounded([l_eye_center[0] + 0.004, l_eye_center[1] + 0.026, l_eye_center[2] + 0.020])),
        "lBrowOuter": list(head_uv_grounded([l_eye_center[0] + 0.021, l_eye_center[1] + 0.021, l_eye_center[2] + 0.010])),
        "rBrowInner": list(head_uv_grounded([r_eye_center[0] + 0.015, r_eye_center[1] + 0.020, r_eye_center[2] + 0.024])),
        "rBrowArch": list(head_uv_grounded([r_eye_center[0] - 0.004, r_eye_center[1] + 0.026, r_eye_center[2] + 0.020])),
        "rBrowOuter": list(head_uv_grounded([r_eye_center[0] - 0.021, r_eye_center[1] + 0.021, r_eye_center[2] + 0.010])),
        "noseTip": landmark_uv_from_target("nose/nose-point-up.target", None, "max_z"),
        "noseBridge": list(head_uv_grounded([0.0, l_eye_center[1] - 0.002, l_eye_center[2] + 0.028])),
        "mouthLeft": landmark_uv_from_target("mouth/mouth-angles-up.target", "l", "max_x"),
        "mouthRight": landmark_uv_from_target("mouth/mouth-angles-up.target", "r", "min_x"),
        "upperLipTop": landmark_uv_from_target("mouth/mouth-upperlip-height-incr.target", None, "max_z"),
        "lowerLipBottom": landmark_uv_from_target("mouth/mouth-lowerlip-height-incr.target", None, "min_y"),
        "mouthCenter": landmark_uv_from_target("mouth/mouth-upperlip-volume-incr.target", None, "mean"),
        "lCheek": landmark_uv_from_target("cheek/l-cheek-bones-incr.target", "l", "mean"),
        "rCheek": landmark_uv_from_target("cheek/r-cheek-bones-incr.target", "r", "mean"),
        "chinTip": landmark_uv_from_target("chin/chin-height-incr.target", None, "max_z"),
        "foreheadCenter": list(head_uv_grounded([0.0, l_eye_center[1] + 0.050, l_eye_center[2] + 0.015])),
    }

    # Extrude Extras:
    # 1. Eyeballs from eyes/low-poly/low-poly.obj (48 verts per side, split x > 0 left, x < 0 right)
    eye_verts, _eye_vts, eye_groups, _ = parse_obj(mh / "eyes/low-poly/low-poly.obj")
    eye_tris_all = triangulate(eye_groups[""])
    eye_norm_all = compute_smooth_normals(eye_verts, eye_tris_all)

    def build_eye(is_left: bool, raw_evis):
        side_vis = [i for i, v in enumerate(eye_verts) if (v[0] > 0) == is_left]
        remap = {vi: k for k, vi in enumerate(side_vis)}
        # Use raw base.obj helper-l/r-eye center so front pole sits at z_local ~= +0.0146m flush with eyelids
        cx_orig, cy_orig, cz_orig = avg_vert_pos(raw_evis, verts)
        # Radius measured on X/Y equator
        rad = max(math.sqrt((eye_verts[i][0] - cx_orig) ** 2 + (eye_verts[i][1] - cy_orig) ** 2) for i in side_vis) or 0.0135
        pos_f, norm_f, uv_f = [], [], []
        for vi in side_vis:
            lx = eye_verts[vi][0] - cx_orig
            ly = eye_verts[vi][1] - cy_orig
            lz = eye_verts[vi][2] - cz_orig
            pos_f.extend((lx, ly, lz))
            norm_f.extend(eye_norm_all[vi])
            uv_f.extend((0.5 + lx / (2.0 * rad), 0.5 + ly / (2.0 * rad)))
        tris_local = []
        for a, b, c in eye_tris_all:
            if a in remap and b in remap and c in remap:
                tris_local.extend((remap[a], remap[b], remap[c]))
        return {
            "pos": b64_pack("f", pos_f),
            "norm": b64_pack("f", norm_f),
            "uv": b64_pack("f", uv_f),
            "tris": b64_pack("H", tris_local),
            "radius": round(rad, 5),
        }

    eye_l = build_eye(True, l_eye_vis)
    eye_r = build_eye(False, r_eye_vis)

    # 2. Eyelashes (helper-l-eyelashes-1 + helper-r-eyelashes-1)
    lash_tris_orig = triangulate(groups["helper-l-eyelashes-1"] + groups["helper-r-eyelashes-1"])
    lash_src = sorted(group_verts["helper-l-eyelashes-1"] | group_verts["helper-r-eyelashes-1"])
    lash_remap = {vi: k for k, vi in enumerate(lash_src)}
    lash_pos = []
    lash_uv = []
    lash_is_upper = []
    for vi in lash_src:
        lash_is_upper.append(1 if neutral_verts[vi][1] >= l_eye_center[1] - 0.0055 else 0)
        p = neutral_verts[vi]
        lash_pos.extend((int(round(p[0] * POS_QUANT)), int(round(p[1] * POS_QUANT)), int(round(p[2] * POS_QUANT))))
        # Estimate root (near eyelid z ~ l_eye_center[2] + 0.008) vs tip (forward z)
        tip = max(0.0, min(1.0, (p[2] - (l_eye_center[2] + 0.008)) / 0.010))
        u_local = max(0.0, min(1.0, (abs(p[0]) - 0.018) / 0.029))
        lash_uv.extend((u_local, tip))
    lash_tris = [lash_remap[x] for tri in lash_tris_orig for x in tri]
    lash_skin_idx, lash_skin_w = pack_skin_for(lash_src)

    # 3. Teeth (helper-upper-teeth + helper-lower-teeth with clean dental arch UVs)
    upper_teeth_set = group_verts["helper-upper-teeth"]
    lower_teeth_set = group_verts["helper-lower-teeth"]
    teeth_tris_orig = triangulate(groups["helper-upper-teeth"] + groups["helper-lower-teeth"])
    teeth_src = sorted(upper_teeth_set | lower_teeth_set)
    teeth_remap = {vi: k for k, vi in enumerate(teeth_src)}
    teeth_pos = []
    teeth_is_lower = []
    teeth_uv = []
    arch_cz = (min(neutral_verts[i][2] for i in teeth_src) + max(neutral_verts[i][2] for i in teeth_src)) * 0.5 - 0.01
    up_min_y = min(neutral_verts[i][1] for i in upper_teeth_set)
    up_max_y = max(neutral_verts[i][1] for i in upper_teeth_set)
    lo_min_y = min(neutral_verts[i][1] for i in lower_teeth_set)
    lo_max_y = max(neutral_verts[i][1] for i in lower_teeth_set)
    for vi in teeth_src:
        p = neutral_verts[vi]
        is_lo = 1 if vi in lower_teeth_set else 0
        teeth_pos.extend((int(round(p[0] * POS_QUANT)), int(round(p[1] * POS_QUANT)), int(round(p[2] * POS_QUANT))))
        teeth_is_lower.append(is_lo)
        ang = math.atan2(p[0], p[2] - arch_cz)
        u = max(0.03, min(0.97, 0.5 + ang / (0.88 * math.pi)))
        if is_lo == 0:
            v = 0.54 + 0.42 * (p[1] - up_min_y) / max(0.008, up_max_y - up_min_y)
        else:
            v = 0.04 + 0.42 * (p[1] - lo_min_y) / max(0.008, lo_max_y - lo_min_y)
        teeth_uv.extend((u, v))
    teeth_tris = [teeth_remap[x] for tri in teeth_tris_orig for x in tri]

    # 3b. Tongue (helper-tongue)
    tongue_tris_orig = triangulate(groups["helper-tongue"])
    tongue_src = sorted(group_verts["helper-tongue"])
    tongue_remap = {vi: k for k, vi in enumerate(tongue_src)}
    tongue_pos = []
    tongue_uv = []
    tg_min_z = min(neutral_verts[i][2] for i in tongue_src)
    tg_max_z = max(neutral_verts[i][2] for i in tongue_src)
    for vi in tongue_src:
        p = neutral_verts[vi]
        tongue_pos.extend((int(round(p[0] * POS_QUANT)), int(round(p[1] * POS_QUANT)), int(round(p[2] * POS_QUANT))))
        u = max(0.05, min(0.95, 0.5 + p[0] / 0.055))
        v = max(0.02, min(0.98, (p[2] - tg_min_z) / max(0.02, tg_max_z - tg_min_z)))
        tongue_uv.extend((u, v))
    tongue_tris = [tongue_remap[x] for tri in tongue_tris_orig for x in tri]


    # 3c. Compute exact anatomical oral, TMJ, neck-lumen, and earlobe landmarks
    rear_mouth_verts = [
        neutral_verts[i] for i in mouth_bag_set
        if neutral_verts[i][2] < 0.084
    ]
    if rear_mouth_verts:
        rear_y = sum(p[1] for p in rear_mouth_verts) / len(rear_mouth_verts)
        rear_z = min(p[2] for p in rear_mouth_verts)
        rear_rx = max(0.016, max(abs(p[0]) for p in rear_mouth_verts) * 0.72)
        rear_ry = max(0.014, (max(p[1] for p in rear_mouth_verts) - min(p[1] for p in rear_mouth_verts)) * 0.44)
    else:
        rear_y, rear_z, rear_rx, rear_ry = (up_min_y + lo_max_y) * 0.5, 0.064, 0.019, 0.018

    oral_bag_max_y = max((neutral_verts[i][1] for i in mouth_bag_set), default=up_max_y + 0.006)
    teeth_mid_z = (min(neutral_verts[i][2] for i in upper_teeth_set) + max(neutral_verts[i][2] for i in upper_teeth_set)) * 0.5
    tmj_pivot = [
        0.0,
        round(up_max_y + 0.016, 5),
        round(base_joints[4 * 3 + 2] + 0.032, 5),
    ]
    palate_apex = [
        0.0,
        round(min(oral_bag_max_y - 0.002, up_max_y + 0.005), 5),
        round(teeth_mid_z, 5),
    ]

    neck_band = [
        neutral_verts[i] for i in range(BODY_VERT_COUNT)
        if max(neck_split_y + 0.045, 1.42) <= neutral_verts[i][1] <= lo_min_y - 0.012 and abs(neutral_verts[i][0]) < 0.068
    ]
    if neck_band:
        neck_rx = max(abs(p[0]) for p in neck_band)
        neck_z_min = min(p[2] for p in neck_band)
        neck_z_max = max(p[2] for p in neck_band)
        neck_lumen = {
            "yTop": round(lo_min_y - 0.006, 5),
            "yBot": round(neck_split_y + 0.016, 5),
            "zCenter": round((neck_z_min + neck_z_max) * 0.5 + 0.012, 5),
            "maxSafeRx": round(min(0.042, max(0.022, neck_rx - 0.010)), 5),
            "maxSafeRz": round(min(0.038, max(0.020, (neck_z_max - neck_z_min) * 0.42 - 0.008)), 5),
        }
    else:
        neck_lumen = {"yTop": 1.465, "yBot": 1.385, "zCenter": 0.042, "maxSafeRx": 0.036, "maxSafeRz": 0.032}

    ear_l_cands = [neutral_verts[i] for i in range(BODY_VERT_COUNT) if neutral_verts[i][0] > 0.068 and 1.48 <= neutral_verts[i][1] <= 1.56 and 0.01 <= neutral_verts[i][2] <= 0.068]
    ear_r_cands = [neutral_verts[i] for i in range(BODY_VERT_COUNT) if neutral_verts[i][0] < -0.068 and 1.48 <= neutral_verts[i][1] <= 1.56 and 0.01 <= neutral_verts[i][2] <= 0.068]
    ear_lobe_l = min(ear_l_cands, key=lambda p: p[1]) if ear_l_cands else [0.071, 1.506, 0.049]
    ear_lobe_r = min(ear_r_cands, key=lambda p: p[1]) if ear_r_cands else [-0.071, 1.506, 0.049]
    oral_landmarks = {
        "oralRear": {"center": [0.0, round(rear_y, 5), round(rear_z, 5)], "rx": round(rear_rx, 5), "ry": round(rear_ry, 5)},
        "tmjPivot": tmj_pivot,
        "palateApex": palate_apex,
        "neckLumen": neck_lumen,
        "earLobeL": [round(x, 5) for x in ear_lobe_l],
        "earLobeR": [round(x, 5) for x in ear_lobe_r],
    }

    # 4. Skirt (helper-skirt)
    skirt_tris_orig = triangulate(groups["helper-skirt"])
    skirt_src = sorted(group_verts["helper-skirt"])
    skirt_remap = {vi: k for k, vi in enumerate(skirt_src)}
    skirt_pos = []
    skirt_uv = []
    min_sy = min(neutral_verts[i][1] for i in skirt_src)
    max_sy = max(neutral_verts[i][1] for i in skirt_src)
    for vi in skirt_src:
        p = neutral_verts[vi]
        skirt_pos.extend((int(round(p[0] * POS_QUANT)), int(round(p[1] * POS_QUANT)), int(round(p[2] * POS_QUANT))))
        u = 0.5 + 0.5 * (math.atan2(p[0], p[2]) / math.pi)
        v = (p[1] - min_sy) / max(0.05, max_sy - min_sy)
        skirt_uv.extend((int(round(max(0.0, min(1.0, u)) * 65535)), int(round(max(0.0, min(1.0, v)) * 65535))))
    skirt_tris = [skirt_remap[x] for tri in skirt_tris_orig for x in tri]
    skirt_skin_idx, skirt_skin_w = pack_skin_for(skirt_src)

    # Curated CC0 morph target definitions
    MORPH_SPECS = {
        # Macro body & gender & height
        "gender_female": [
            ("macrodetails/caucasian-female-young.target", 1.0 / 6.0),
            ("macrodetails/african-female-young.target", 1.0 / 6.0),
            ("macrodetails/asian-female-young.target", 1.0 / 6.0),
            ("macrodetails/caucasian-male-young.target", -1.0 / 6.0),
            ("macrodetails/african-male-young.target", -1.0 / 6.0),
            ("macrodetails/asian-male-young.target", -1.0 / 6.0),
        ],
        "body_weight": [
            ("macrodetails/universal-female-young-averagemuscle-maxweight.target", 0.25),
            ("macrodetails/universal-male-young-averagemuscle-maxweight.target", 0.25),
            ("macrodetails/universal-female-young-averagemuscle-minweight.target", -0.25),
            ("macrodetails/universal-male-young-averagemuscle-minweight.target", -0.25),
        ],
        "body_muscle": [
            ("macrodetails/universal-female-young-maxmuscle-averageweight.target", 0.25),
            ("macrodetails/universal-male-young-maxmuscle-averageweight.target", 0.25),
            ("macrodetails/universal-female-young-minmuscle-averageweight.target", -0.25),
            ("macrodetails/universal-male-young-minmuscle-averageweight.target", -0.25),
        ],
        "body_height": [
            ("macrodetails/height/female-young-averagemuscle-averageweight-maxheight.target", 0.25),
            ("macrodetails/height/male-young-averagemuscle-averageweight-maxheight.target", 0.25),
            ("macrodetails/height/female-young-averagemuscle-averageweight-minheight.target", -0.25),
            ("macrodetails/height/male-young-averagemuscle-averageweight-minheight.target", -0.25),
        ],
        "age_old": [
            ("macrodetails/caucasian-female-old.target", 0.5),
            ("macrodetails/caucasian-male-old.target", 0.5),
            ("macrodetails/caucasian-female-young.target", -0.5),
            ("macrodetails/caucasian-male-young.target", -0.5),
        ],
        "breast_cup": [
            ("breast/female-young-averagemuscle-averageweight-maxcup-averagefirmness.target", 0.5),
            ("breast/female-young-averagemuscle-averageweight-mincup-averagefirmness.target", -0.5),
        ],
        "shoulders_broad": [
            ("torso/torso-vshape-incr.target", 0.5),
            ("torso/torso-scale-horiz-incr.target", 0.5),
            ("torso/torso-vshape-decr.target", -0.5),
        ],
        "hip_wide": [
            ("hip/hip-scale-horiz-incr.target", 0.5),
            ("hip/hip-scale-horiz-decr.target", -0.5),
        ],
        "waist_slim": [
            ("hip/hip-waist-up.target", 0.45),
            ("stomach/stomach-tone-incr.target", 0.45),
            ("hip/hip-waist-down.target", -0.45),
        ],
        # Face shape variants
        "face_oval": [("head/head-oval.target", 1.0)],
        "face_round": [("head/head-round.target", 1.0)],
        "face_square": [("head/head-square.target", 0.75), ("head/head-rectangular.target", 0.35)],
        "face_heart": [("head/head-invertedtriangular.target", 1.0)],
        "face_diamond": [("head/head-diamond.target", 1.0)],
        "face_long": [("head/head-scale-vert-incr.target", 0.7), ("head/head-scale-vert-decr.target", -0.35)],
        # Facial feature sliders
        "chin_height": [("chin/chin-height-incr.target", 0.5), ("chin/chin-height-decr.target", -0.5)],
        "chin_width": [("chin/chin-width-incr.target", 0.5), ("chin/chin-width-decr.target", -0.5)],
        "jaw_width": [("head/head-square.target", 0.95), ("chin/chin-bones-incr.target", 0.35), ("chin/chin-bones-decr.target", -0.35)],
        "cheekbones": [("cheek/l-cheek-bones-incr.target", 0.8), ("cheek/r-cheek-bones-incr.target", 0.8)],
        "forehead_height": [("forehead/forehead-scale-vert-incr.target", 0.5), ("forehead/forehead-scale-vert-decr.target", -0.5)],
        "eyes_size": [
            ("eyes/l-eye-scale-incr.target", 0.5),
            ("eyes/r-eye-scale-incr.target", 0.5),
            ("eyes/l-eye-scale-decr.target", -0.5),
            ("eyes/r-eye-scale-decr.target", -0.5),
        ],
        "eyes_tilt": [
            ("eyes/l-eye-corner2-up.target", 0.5),
            ("eyes/r-eye-corner2-up.target", 0.5),
            ("eyes/l-eye-corner2-down.target", -0.5),
            ("eyes/r-eye-corner2-down.target", -0.5),
        ],
        "eyes_width": [
            ("eyes/l-eye-trans-out.target", 0.5),
            ("eyes/r-eye-trans-out.target", 0.5),
            ("eyes/l-eye-trans-in.target", -0.5),
            ("eyes/r-eye-trans-in.target", -0.5),
        ],
        "eyes_height": [
            ("eyes/l-eye-trans-up.target", 0.5),
            ("eyes/r-eye-trans-up.target", 0.5),
            ("eyes/l-eye-trans-down.target", -0.5),
            ("eyes/r-eye-trans-down.target", -0.5),
        ],
        "eyes_epicanthus": [
            ("eyes/l-eye-epicanthus-in.target", 0.7),
            ("eyes/r-eye-epicanthus-in.target", 0.7),
            ("eyes/l-eye-eyefold-down.target", 0.4),
            ("eyes/r-eye-eyefold-down.target", 0.4),
        ],
        "brows_height": [("eyebrows/eyebrows-trans-up.target", 0.5), ("eyebrows/eyebrows-trans-down.target", -0.5)],
        "brows_angle": [("eyebrows/eyebrows-angle-up.target", 0.5), ("eyebrows/eyebrows-angle-down.target", -0.5)],
        "nose_width": [("nose/nose-flaring-incr.target", 0.6), ("nose/nose-nostrils-width-incr.target", 0.6)],
        "nose_bridge": [("nose/nose-greek-incr.target", 0.6), ("nose/nose-scale-depth-incr.target", 0.5)],
        "nose_length": [("nose/nose-scale-vert-incr.target", 0.5), ("nose/nose-scale-vert-decr.target", -0.5)],
        "nose_upturned": [("nose/nose-point-up.target", 0.5), ("nose/nose-point-down.target", -0.5)],
        "lips_fullness": [
            ("mouth/mouth-upperlip-volume-incr.target", 0.5),
            ("mouth/mouth-lowerlip-volume-incr.target", 0.5),
            ("mouth/mouth-upperlip-height-incr.target", 0.35),
            ("mouth/mouth-lowerlip-height-incr.target", 0.35),
        ],
        "lips_width": [("mouth/mouth-scale-horiz-incr.target", 0.5), ("mouth/mouth-scale-horiz-decr.target", -0.5)],
        "ears_pointed": [("ears/l-ear-shape-pointed.target", 1.0), ("ears/r-ear-shape-pointed.target", 1.0)],
        # Expressions (FACS)
        "expr_blink_l": [("expression/units/caucasian/eye-left-closure.target", 1.0)],
        "expr_blink_r": [("expression/units/caucasian/eye-right-closure.target", 1.0)],
        "expr_wide_eyes": [
            ("expression/units/caucasian/eye-left-opened-up.target", 1.0),
            ("expression/units/caucasian/eye-right-opened-up.target", 1.0),
        ],
        "expr_smile": [
            ("expression/units/caucasian/mouth-corner-puller.target", 0.85),
            ("expression/units/caucasian/mouth-upward-retraction.target", 0.45),
        ],
        "expr_mouth_open": [
            ("expression/units/caucasian/mouth-open.target", 0.92),
            ("expression/units/caucasian/mouth-parling.target", 0.18),
        ],
        "expr_frown": [
            ("expression/units/caucasian/mouth-depression.target", 0.8),
            ("expression/units/caucasian/mouth-depression-retraction.target", 0.45),
        ],
        "expr_pout": [
            ("expression/units/caucasian/mouth-pursing.target", 0.8),
            ("expression/units/caucasian/mouth-protusion.target", 0.45),
        ],
        "expr_brows_up": [
            ("expression/units/caucasian/eyebrows-left-up.target", 0.9),
            ("expression/units/caucasian/eyebrows-right-up.target", 0.9),
        ],
        "expr_brows_furrow": [
            ("expression/units/caucasian/eyebrows-left-down.target", 0.85),
            ("expression/units/caucasian/eyebrows-right-down.target", 0.85),
        ],
        "expr_mouth_wide": [
            ("expression/units/caucasian/mouth-parling.target", 0.35),
            ("expression/units/caucasian/mouth-eversion.target", 0.25),
        ],
        "expr_mouth_stretch": [
            ("expression/units/caucasian/mouth-retraction.target", 0.7),
            ("expression/units/caucasian/mouth-part-later.target", 0.5),
        ],
        "expr_eye_squint": [
            ("expression/units/caucasian/eye-left-slit.target", 0.65),
            ("expression/units/caucasian/eye-right-slit.target", 0.65),
        ],
        "expr_nostril_flare": [
            ("expression/units/caucasian/nose-left-dilatation.target", 0.8),
            ("expression/units/caucasian/nose-right-dilatation.target", 0.8),
        ],
        "expr_neck_strain": [
            ("expression/units/caucasian/neck-platysma.target", 0.75),
        ],
        "expr_cheek_puff": [
            ("cheek/l-cheek-volume-incr.target", 1.0),
            ("cheek/r-cheek-volume-incr.target", 1.0),
        ],
        "expr_cheek_suck": [
            ("cheek/l-cheek-volume-decr.target", 1.0),
            ("cheek/r-cheek-volume-decr.target", 1.0),
            ("cheek/l-cheek-inner-decr.target", 0.45),
            ("cheek/r-cheek-inner-decr.target", 0.45),
        ],
    }

    encoded_targets = {}
    for tname, specs in MORPH_SPECS.items():
        d = combine_targets(targets_dir, specs)
        b_idx, b_d = [], []
        l_idx, l_d = [], []
        t_idx, t_d = [], []
        tg_idx, tg_d = [], []
        s_idx, s_d = [], []

        for vi, vec in sorted(d.items()):
            mag = math.sqrt(vec[0] * vec[0] + vec[1] * vec[1] + vec[2] * vec[2])
            if mag < 0.0003:  # 0.3mm prune threshold keeps JSON ultra clean & small
                continue
            qx = max(-32767, min(32767, int(round(vec[0] * POS_QUANT))))
            qy = max(-32767, min(32767, int(round(vec[1] * POS_QUANT))))
            qz = max(-32767, min(32767, int(round(vec[2] * POS_QUANT))))
            if qx == 0 and qy == 0 and qz == 0:
                continue
            if vi < BODY_VERT_COUNT:
                b_idx.append(vi)
                b_d.extend((qx, qy, qz))
            elif vi in lash_remap:
                l_idx.append(lash_remap[vi])
                l_d.extend((qx, qy, qz))
            elif vi in teeth_remap:
                t_idx.append(teeth_remap[vi])
                t_d.extend((qx, qy, qz))
            elif vi in tongue_remap:
                tg_idx.append(tongue_remap[vi])
                tg_d.extend((qx, qy, qz))
            elif vi in skirt_remap:
                s_idx.append(skirt_remap[vi])
                s_d.extend((qx, qy, qz))

        # Joint deltas & Eye center/scale deltas
        j_d = []
        has_j = False
        for vlist in bone_joint_vidxs:
            n = len(vlist)
            dx = sum(d.get(i, (0.0, 0.0, 0.0))[0] for i in vlist) / n
            dy = sum(d.get(i, (0.0, 0.0, 0.0))[1] for i in vlist) / n
            dz = sum(d.get(i, (0.0, 0.0, 0.0))[2] for i in vlist) / n
            if abs(dx) + abs(dy) + abs(dz) > 0.0003:
                has_j = True
            j_d.extend((round(dx, 5), round(dy, 5), round(dz, 5)))

        def eye_delta(evis, center):
            n = len(evis)
            dx = sum(d.get(i, (0.0, 0.0, 0.0))[0] for i in evis) / n
            dy = sum(d.get(i, (0.0, 0.0, 0.0))[1] for i in evis) / n
            dz = sum(d.get(i, (0.0, 0.0, 0.0))[2] for i in evis) / n
            return (dx, dy, dz)

        ed_l = eye_delta(l_eye_vis, l_eye_center)
        ed_r = eye_delta(r_eye_vis, r_eye_center)
        # Check radial eye scale delta
        def radial_scale(evis, center, ed):
            r0, r1 = 0.0, 0.0
            for i in evis:
                vx, vy, vz = neutral_verts[i]
                r0 += math.sqrt((vx - center[0]) ** 2 + (vy - center[1]) ** 2 + (vz - center[2]) ** 2)
                dv = d.get(i, (0.0, 0.0, 0.0))
                wx, wy, wz = vx + dv[0] - (center[0] + ed[0]), vy + dv[1] - (center[1] + ed[1]), vz + dv[2] - (center[2] + ed[2])
                r1 += math.sqrt(wx * wx + wy * wy + wz * wz)
            return (r1 / r0 - 1.0) if r0 > 0 else 0.0

        ed_scale = radial_scale(l_eye_vis, l_eye_center, ed_l)

        entry = {}
        if b_idx:
            entry["idx"] = b64_pack("H", b_idx)
            entry["d"] = b64_pack("h", b_d)
        if l_idx:
            entry["lashIdx"] = b64_pack("H", l_idx)
            entry["lashD"] = b64_pack("h", l_d)
        if t_idx:
            entry["teethIdx"] = b64_pack("H", t_idx)
            entry["teethD"] = b64_pack("h", t_d)
        if tg_idx:
            entry["tongueIdx"] = b64_pack("H", tg_idx)
            entry["tongueD"] = b64_pack("h", tg_d)
        if s_idx:
            entry["skirtIdx"] = b64_pack("H", s_idx)
            entry["skirtD"] = b64_pack("h", s_d)
        if has_j:
            entry["joints"] = j_d
        if abs(ed_l[0]) + abs(ed_l[1]) + abs(ed_l[2]) + abs(ed_r[0]) + abs(ed_r[1]) + abs(ed_r[2]) + abs(ed_scale) > 0.0002:
            entry["eyeL"] = [round(ed_l[0], 5), round(ed_l[1], 5), round(ed_l[2], 5)]
            entry["eyeR"] = [round(ed_r[0], 5), round(ed_r[1], 5), round(ed_r[2], 5)]
            if abs(ed_scale) > 0.001:
                entry["eyeScale"] = round(ed_scale, 4)

        encoded_targets[tname] = entry

    body_pos_q = []
    for i in range(BODY_VERT_COUNT):
        vx, vy, vz = neutral_verts[i]
        body_pos_q.extend((
            max(-32767, min(32767, int(round(vx * POS_QUANT)))),
            max(-32767, min(32767, int(round(vy * POS_QUANT)))),
            max(-32767, min(32767, int(round(vz * POS_QUANT)))),
        ))

    all_tris_flat = [x for tri in body_tris for x in tri]

    payload = {
        "meta": {
            "source": "makehumancommunity/makehuman",
            "commit": "a8bc2d54ff0ac92e78ff71431b1023eda42bf482",
            "license": "CC0-1.0",
            "sha256": SOURCE_HASH,
            "posQuant": POS_QUANT,
            "neckSplitY": round(neck_split_y, 4),
            "vertexCount": BODY_VERT_COUNT,
            "boneNames": BONE_NAMES,
            "parentIndices": BONE_PARENTS,
        },
        "joints": [round(x, 5) for x in base_joints],
        "eyeCenters": {
            "l": [round(x, 5) for x in l_eye_center],
            "r": [round(x, 5) for x in r_eye_center],
            "radius": eye_l["radius"],
        },
        "landmarks": {
            **{k: [round(v[0], 4), round(v[1], 4)] for k, v in landmarks.items()},
            "lipBorder": [[round(c, 5) for c in head_uv_grounded(neutral_verts[i])] for i in lip_rings[5]],
        },
        "oralLandmarks": oral_landmarks,
        "body": {
            "pos": b64_pack("h", body_pos_q),
            "skinIdx": body_skin_idx_b64,
            "skinW": body_skin_w_b64,
            "allTris": b64_pack("H", all_tris_flat),
            "sternumDrape": b64_pack("B", sternum_drape),
            "head": {
                "lipRings": lip_rings,
                "src": b64_pack("H", h_src),
                "uv": b64_pack("H", h_uv),
                "tris": b64_pack("H", h_tris),
            },
            "torso": {
                "src": b64_pack("H", t_src),
                "uv": b64_pack("H", t_uv),
                "tris": b64_pack("H", t_tris),
                "garmentMask": b64_pack("B", garment_masks),
            },
        },
        "extras": {
            "eyeL": eye_l,
            "eyeR": eye_r,
            "eyelashes": {
                "pos": b64_pack("h", lash_pos),
                "uv": b64_pack("f", lash_uv),
                "tris": b64_pack("H", lash_tris),
                "skinIdx": lash_skin_idx,
                "skinW": lash_skin_w,
                "isUpper": b64_pack("B", lash_is_upper),
            },
            "teeth": {
                "pos": b64_pack("h", teeth_pos),
                "uv": b64_pack("f", teeth_uv),
                "tris": b64_pack("H", teeth_tris),
                "isLower": b64_pack("B", teeth_is_lower),
            },
            "tongue": {
                "pos": b64_pack("h", tongue_pos),
                "uv": b64_pack("f", tongue_uv),
                "tris": b64_pack("H", tongue_tris),
            },
            "skirt": {
                "pos": b64_pack("h", skirt_pos),
                "uv": b64_pack("H", skirt_uv),
                "tris": b64_pack("H", skirt_tris),
                "skinIdx": skirt_skin_idx,
                "skinW": skirt_skin_w,
            },
        },
        "targets": encoded_targets,
    }

    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(payload, separators=(",", ":")))
    size_kb = args.out.stat().st_size / 1024.0
    print(f"Wrote {args.out} ({size_kb:.1f} KB)")
    print(f"  head: {len(h_src)} verts, {len(h_tris)//3} tris")
    print(f"  torso: {len(t_src)} verts, {len(t_tris)//3} tris")
    print(f"  targets baked: {len(encoded_targets)}")
    print(f"  landmarks: lEyeCenter={landmarks['lEyeCenter']}, mouth={landmarks['mouthCenter']}, lBrow={landmarks['lBrowArch']}")


if __name__ == "__main__":
    main()
