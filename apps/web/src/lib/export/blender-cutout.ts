export const blenderCutout = `"""Run from the unpacked rig folder in Blender's Scripting workspace."""
import bpy
import os
import json

folder = os.path.dirname(os.path.abspath(__file__)) if "__file__" in globals() else bpy.path.abspath("//")
with open(os.path.join(folder, "skeleton.json"), encoding="utf8") as stream:
    rig = json.load(stream)
scale = 2 / rig["height"]
data = bpy.data.armatures.new("Puppet")
arm = bpy.data.objects.new("Puppet", data)
bpy.context.collection.objects.link(arm)
bpy.context.view_layer.objects.active = arm
arm.select_set(True)
arm.show_in_front = True
bpy.ops.object.mode_set(mode="EDIT")
root = data.edit_bones.new("root")
root.head = (0, 0, 0)
root.tail = (0, 0, 0.1)
bones = {"root": root}


def point(x, y, z):
    return ((x - rig["width"] / 2) * scale, -z * 0.0005, (rig["height"] - y) * scale)


for p in rig["parts"]:
    pivot = p["pivot"]
    bone = data.edit_bones.new(p["name"])
    bone.parent = bones[p["parent"]]
    bone.head = point(pivot["x"], pivot["y"], p["z"])
    bone.tail = point(pivot["x"], pivot["y"] - max(12, p["height"] * 0.45), p["z"])
    bones[p["name"]] = bone
bpy.ops.object.mode_set(mode="OBJECT")
for p in rig["parts"]:
    name = p["name"]
    x, y = p["left"], p["top"]
    u, v = x + p["width"], y + p["height"]
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata([point(a, b, p["z"]) for a, b in ((x, v), (u, v), (u, y), (x, y))], [], [(0, 1, 2, 3)])
    uv = mesh.uv_layers.new()
    for i, xy in enumerate(((0, 0), (1, 0), (1, 1), (0, 1))):
        uv.data[i].uv = xy
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.parent = arm
    obj.vertex_groups.new(name=name).add([0, 1, 2, 3], 1, 'REPLACE')
    obj.modifiers.new("Puppet", "ARMATURE").object = arm
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    if hasattr(mat, "surface_render_method"):
        mat.surface_render_method = "BLENDED"
    elif hasattr(mat, "blend_method"):
        mat.blend_method = "BLEND"
    tree = mat.node_tree
    tex = tree.nodes.new("ShaderNodeTexImage")
    tex.image = bpy.data.images.load(os.path.join(folder, "parts", name + ".png"))
    shader = next(n for n in tree.nodes if n.type == "BSDF_PRINCIPLED")
    tree.links.new(tex.outputs["Color"], shader.inputs["Base Color"])
    tree.links.new(tex.outputs["Alpha"], shader.inputs["Alpha"])
    obj.data.materials.append(mat)
print("LifeSim cutout rig created", len(rig["parts"]))
`;
