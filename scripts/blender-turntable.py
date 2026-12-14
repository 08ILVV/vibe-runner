import bpy, math, os, sys

argv = sys.argv[sys.argv.index("--") + 1:]
src, name, zoff = argv[0], argv[1], float(argv[2]) if len(argv) > 2 else 1.3

# wipe default scene
bpy.ops.wm.read_factory_settings(use_empty=True)

ext = os.path.splitext(src)[1].lower()
if ext == ".glb":
    bpy.ops.import_scene.gltf(filepath=src)
elif ext == ".fbx":
    bpy.ops.import_scene.fbx(filepath=src)

scene = bpy.context.scene
# frame all imported objects
from mathutils import Vector
mins = [1e9] * 3
maxs = [-1e9] * 3
for ob in scene.objects:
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
fd = bpy.data.lights.new("Fill", "SUN"); fd.energy = 1.5
fill = bpy.data.objects.new("Fill", fd); scene.collection.objects.link(fill)
fill.rotation_euler = (math.radians(65), 0, math.radians(220))
cam = bpy.data.objects.new("Cam", bpy.data.cameras.new("Cam"))
scene.collection.objects.link(cam)
d = size * 2.2
cam.location = (center.x, center.y - d, center.z + zoff * size * 0.15)
cam.rotation_euler = (math.radians(85), 0, 0)
scene.camera = cam
scene.render.engine = "BLENDER_EEVEE"
scene.render.resolution_x = 480; scene.render.resolution_y = 640
w = bpy.data.worlds.new("W"); scene.world = w; w.use_nodes = True
w.node_tree.nodes["Background"].inputs[0].default_value = (0.15, 0.17, 0.22, 1)

outdir = os.path.join(os.getcwd(), "verification-shots/turntable")
os.makedirs(outdir, exist_ok=True)
empty = bpy.data.objects.new("Spin", None); scene.collection.objects.link(empty)
for ob in scene.objects:
    if ob not in {sun, fill, cam, empty} and ob.parent is None:
        ob.parent = empty
for i, ang in enumerate((0, 90, 180, 270)):
    empty.rotation_euler = (0, 0, math.radians(ang))
    scene.render.filepath = os.path.join(outdir, f"{name}-{ang}.png")
    bpy.ops.render.render(write_still=True)
print("=== DONE ===")
