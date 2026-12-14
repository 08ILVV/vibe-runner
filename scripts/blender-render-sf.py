import bpy, math, os
from mathutils import Vector

ROOT = os.getcwd()
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.fbx(filepath=os.path.join(ROOT, "public/nevermore/shadow_fiend_econ.fbx"))

TEXDIR = os.path.join(ROOT, "public/nevermore")
for ob in bpy.data.objects:
    if ob.type != "MESH":
        continue
    name = ob.name.lower()
    part = next((p for p in ("head", "shoulder", "arms", "wings") if p in name), None)
    img_path = os.path.join(TEXDIR, f"shadow_fiend_{part}_color.png") if part else None
    mat = bpy.data.materials.new(f"sf_{ob.name}")
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Roughness"].default_value = 0.55
    bsdf.inputs["Metallic"].default_value = 0.15
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    if img_path and os.path.exists(img_path):
        img = bpy.data.images.load(img_path)
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.image = img
        nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    else:
        bsdf.inputs["Base Color"].default_value = (0.02, 0.02, 0.03, 1)
    ob.data.materials.clear()
    ob.data.materials.append(mat)

scene = bpy.context.scene
mins = [1e9] * 3; maxs = [-1e9] * 3
for ob in bpy.data.objects:
    if ob.type != "MESH":
        continue
    for corner in ob.bound_box:
        wc = ob.matrix_world @ Vector(corner)
        for i in range(3):
            mins[i] = min(mins[i], wc[i]); maxs[i] = max(maxs[i], wc[i])
center = Vector([(mins[i] + maxs[i]) / 2 for i in range(3)])
size = max(maxs[i] - mins[i] for i in range(3))
print("bbox center", tuple(round(x, 2) for x in center), "size", round(size, 2))

sd = bpy.data.lights.new("Key", "SUN"); sd.energy = 4
sun = bpy.data.objects.new("Key", sd); scene.collection.objects.link(sun)
sun.rotation_euler = (math.radians(50), math.radians(15), math.radians(30))
cam = bpy.data.objects.new("Cam", bpy.data.cameras.new("Cam"))
scene.collection.objects.link(cam)
cam.location = (center.x + size * 0.9, center.y - size * 1.6, center.z + size * 0.35)
cam.rotation_euler = (math.radians(72), 0, math.radians(28))
scene.camera = cam
scene.render.engine = "BLENDER_EEVEE"
scene.render.resolution_x = 560; scene.render.resolution_y = 640
w = bpy.data.worlds.new("W"); scene.world = w; w.use_nodes = True
w.node_tree.nodes["Background"].inputs[0].default_value = (0.12, 0.14, 0.2, 1)

outdir = os.path.join(ROOT, "verification-shots/turntable")
os.makedirs(outdir, exist_ok=True)
for i, ang in enumerate((0, 120, 240)):
    cam.rotation_euler = (math.radians(72), 0, math.radians(28 + ang))
    scene.render.filepath = os.path.join(outdir, f"sf-{ang}.png")
    bpy.ops.render.render(write_still=True)
print("=== DONE ===")
