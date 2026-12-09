"""Bake the studio head and hand from MakeHuman's CC0 base.obj (Python 3, standard library).
Usage: python3 scripts/bake-studio-anatomy.py base.obj apps/web/src/lib/rig3d/studio-anatomy.json
Source: github.com/makehumancommunity/makehuman, commit a8bc2d54ff0ac92e78ff71431b1023eda42bf482.
"""

import argparse
import base64
import hashlib
import itertools
import json
import math
import struct
from collections import defaultdict
from pathlib import Path

SOURCE_HASH = "8e761e6624b8f54536409135d1636da63b32486a90d4897f84e121d144f6fb4c"


def sub(p, q):
    return tuple(a - b for a, b in zip(p, q))


def dot(p, q):
    return sum(a * b for a, b in zip(p, q))


def cross(p, q):
    x, y, z = p
    a, b, c = q
    return (y * c - z * b, z * a - x * c, x * b - y * a)


def unit(p):
    length = math.sqrt(dot(p, p))
    return tuple(a / length for a in p)


def interpolate(a, b, t):
    return tuple(x + (y - x) * t for x, y in zip(a, b))


def read_obj(path):
    data = path.read_bytes()
    if hashlib.sha256(data).hexdigest() != SOURCE_HASH:
        raise ValueError("Expected the pinned MakeHuman base.obj")
    vertices, groups, group = [], defaultdict(list), ""
    for line in data.decode().splitlines():
        fields = line.split()
        if not fields:
            continue
        if fields[0] == "v":
            vertices.append(tuple(map(float, fields[1:4])))
        elif fields[0] == "g":
            group = fields[1]
        elif fields[0] == "f":
            groups[group].append([int(i.split("/")[0]) - 1 for i in fields[1:]])
    return vertices, groups


def clip_polygon(poly, distance):
    output = []
    for a, b in zip(poly[-1:] + poly[:-1], poly):
        da, db = distance(a), distance(b)
        if (da >= 0) != (db >= 0):
            output.append(interpolate(a, b, da / (da - db)))
        if db >= 0:
            output.append(b)
    return output


def packed(values, code):
    return base64.b64encode(struct.pack(f"<{len(values)}{code}", *values)).decode()


def bake(polygons, transform, distance, uv=None):
    positions, texcoords, triangles, known = [], [], [], {}
    for polygon in polygons:
        points = clip_polygon(polygon, distance)
        if len(points) < 3:
            continue
        mapped = [uv(p) for p in points] if uv else [(0, 0)] * len(points)
        # Repeat the back seam so triangles never interpolate across the full face.
        wraps = max(u for u, v in mapped) - min(u for u, v in mapped) > 0.5
        face = []
        for p, (u, v) in zip(points, mapped):
            xyz = tuple(round(a * 10000) for a in transform(p))
            st = (round((u + int(wraps and u < 0.5)) * 10000), round(v * 10000))
            key = xyz + st
            if key not in known:
                known[key] = len(positions) // 3
                positions.extend(xyz)
                texcoords.extend(st)
            face.append(known[key])
        for i in range(1, len(face) - 1):
            tri = (face[0], face[i], face[i + 1])
            if len(set(tri)) == 3:
                triangles.extend(tri)
    record = {"position": packed(positions, "h"), "index": packed(triangles, "H")}
    if uv:
        record["uv"] = packed(texcoords, "h")
    return record


def ramp(x, pairs):
    for (a, b), (c, d) in itertools.pairwise(pairs):
        if x <= c:
            return b + (d - b) * max(0, (x - a) / (c - a))
    return pairs[-1][1]


def head_position(p):
    x, y, z = p
    return (1.23 * x, (y - 6.24) * 0.4, (z - 0.51) * 1.03)


def face_uv(p):
    x, y, z = p
    angle = math.atan2(x, z - 0.51)
    polar = angle / (2 * math.pi)
    blend = ramp(abs(angle), [(0, 0), (0.75, 0), (1.5, 1)])
    u = 0.5 + (1 - blend) * x * 0.194 + blend * polar
    v = ramp(
        y,
        [(5.94, 0), (6.16, 0.04), (6.62, 0.253), (6.86, 0.38), (7.28, 0.505), (8.5, 1)],
    )
    return u, v


def buzz_edge(p):
    x, y, z = p
    a = abs(math.atan2(x, z - 0.51))
    # Curve above the ears and descend into the nape.
    return y - ramp(
        a,
        [
            (0, 7.76),
            (0.58, 7.72),
            (0.92, 7.57),
            (1.11, 7.15),
            (1.33, 7.50),
            (1.67, 7.49),
            (2.03, 7.05),
            (2.55, 6.79),
            (math.pi, 6.8),
        ],
    )


# The three boundary loops belong to the pinned mesh. Replace interior eye and
# mouth bags with shallow, continuous surfaces for the painted lids and lips.
FACE_LOOPS = [
    [
        11700,
        6927,
        6926,
        6925,
        6924,
        6923,
        6922,
        6932,
        6931,
        6929,
        6930,
        6933,
        6934,
        6935,
        6892,
        6888,
        6889,
        6890,
        6891,
        6921,
        11699,
        6920,
        6919,
        6918,
        6917,
        6916,
        6915,
        6928,
    ],
    [
        5085,
        149,
        148,
        147,
        146,
        145,
        144,
        154,
        153,
        151,
        152,
        155,
        156,
        157,
        108,
        104,
        105,
        106,
        107,
        143,
        5084,
        142,
        141,
        140,
        139,
        138,
        137,
        150,
    ],
    [
        11955,
        7213,
        7218,
        7221,
        7224,
        468,
        465,
        462,
        459,
        453,
        5353,
        449,
        417,
        416,
        430,
        3733,
        428,
        429,
        3706,
        443,
        438,
        476,
        482,
        488,
        494,
        7243,
        7237,
        7231,
        7198,
        7203,
        10374,
        7189,
        7188,
        10401,
        7190,
        7176,
        7177,
        7209,
    ],
]


def studio_polygons(verts, faces):
    borders = {
        tuple(sorted((a, b)))
        for ring in FACE_LOOPS
        for a, b in zip(ring, ring[1:] + ring[:1])
    }
    owners = defaultdict(list)
    neighbors = defaultdict(list)
    for n, face in enumerate(faces):
        for a, b in zip(face, face[1:] + face[:1]):
            edge = tuple(sorted((a, b)))
            if edge not in borders:
                owners[edge].append(n)
    for adjacent in owners.values():
        if len(adjacent) == 2:
            a, b = adjacent
            neighbors[a].append(b)
            neighbors[b].append(a)
    # Start on the body and stop at the borders of the three cavities.
    start = next(i for i, f in enumerate(faces) if verts[f[0]][1] < 0)
    keep = {start}
    pending = [start]
    while pending:
        for n in neighbors[pending.pop()]:
            if n not in keep:
                keep.add(n)
                pending.append(n)
    polygons = [[verts[i] for i in faces[n]] for n in sorted(keep)]
    for ring in FACE_LOOPS:
        rim = [verts[i] for i in ring]
        winding = sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(rim, rim[1:] + rim[:1]))
        if winding < 0:
            rim.reverse()
        cx, cy, cz = (sum(c) / len(rim) for c in zip(*rim))
        eye = cy > 7
        slope = -math.copysign(0.26, cx) if eye else 0
        inner = rim
        for radius in [0.76, 0.52, 0.28, 0]:
            outer = inner
            inner = []
            for x, y, z in rim:
                px = cx + (x - cx) * radius
                plane = cz + slope * (px - cx)
                depth = (
                    plane
                    + (z - cz - slope * (x - cx)) * radius**2
                    + (0.043 if eye else 0.038) * (1 - radius**2)
                )
                inner.append((px, cy + (y - cy) * radius, depth))
            for i, a in enumerate(outer):
                j = (i + 1) % len(outer)
                polygons.append(
                    [a, outer[j], inner[j], inner[i]]
                    if radius
                    else [a, outer[j], inner[j]]
                )
    return polygons


def average(points):
    return tuple(sum(axis) / len(points) for axis in zip(*points))


def subdivide(polygons):
    """One Catmull-Clark step on the authored quads, before clipping attachment rings."""
    faces_at = defaultdict(list)
    edges_at = defaultdict(set)
    edge_faces = defaultdict(list)
    centers = [average(face) for face in polygons]
    for face, center in zip(polygons, centers):
        for a, b in zip(face, face[1:] + face[:1]):
            edge = tuple(sorted((a, b)))
            faces_at[a].append(center)
            edges_at[a].add(edge)
            edges_at[b].add(edge)
            edge_faces[edge].append(center)
    edge_points = {
        edge: average([*edge, *faces]) if len(faces) == 2 else average(edge)
        for edge, faces in edge_faces.items()
    }
    vertex_points = {}
    for p, edges in edges_at.items():
        n = len(edges)
        if len(faces_at[p]) != n:
            vertex_points[p] = p
            continue
        face_center = average(faces_at[p])
        midpoint = average([average(edge) for edge in edges])
        vertex_points[p] = tuple(
            (f + 2 * m + (n - 3) * v) / n for f, m, v in zip(face_center, midpoint, p)
        )
    result = []
    for face, center in zip(polygons, centers):
        for i, p in enumerate(face):
            prev = tuple(sorted((face[i - 1], p)))
            nxt = tuple(sorted((p, face[(i + 1) % len(face)])))
            result.append(
                [vertex_points[p], edge_points[nxt], center, edge_points[prev]]
            )
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("obj", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    verts, groups = read_obj(args.obj)
    polys = studio_polygons(verts, groups["body"])
    head = [
        p
        for p in polys
        if max(q[1] for q in p) > 5.94 and max(abs(q[0]) for q in p) < 1.1
    ]

    def joint(name):
        points = [
            verts[i] for i in {i for face in groups["joint-l-" + name] for i in face}
        ]
        return tuple(sum(coords) / len(points) for coords in zip(*points))

    wrist = joint("hand")
    knuckles = [joint(f"finger-{i}-1") for i in range(2, 6)]
    center = tuple(sum(coords) / 4 for coords in zip(*knuckles))
    up = unit(sub(wrist, center))
    across = unit(sub(knuckles[0], knuckles[-1]))
    outward = unit(cross(up, across))
    forward = cross(outward, up)

    def hand_position(p):
        local = sub(p, wrist)
        return tuple(dot(local, axis) * 0.10 for axis in (outward, up, forward))

    hand = [
        p for p in polys if min(q[0] for q in p) > 3.48 and max(q[1] for q in p) < 3.25
    ]
    head = subdivide(head)
    hand = subdivide(hand)
    result = {
        "head": bake(head, head_position, lambda p: p[1] - 5.94, face_uv),
        "buzz": bake(head, head_position, buzz_edge, face_uv),
        "hand": bake(hand, hand_position, lambda p: 0.010 - hand_position(p)[1]),
    }
    args.output.write_text(json.dumps(result, indent=2) + "\n")


if __name__ == "__main__":
    main()
