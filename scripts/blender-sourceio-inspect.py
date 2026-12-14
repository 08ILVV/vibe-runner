import bpy, sys, os

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.preferences.addon_enable(module="SourceIO")

src = sys.argv[sys.argv.index("--") + 1]
directory = src if os.path.isdir(src) else os.path.dirname(src)
bpy.ops.sourceio.mdl(filepath=directory, files=[{"name": os.path.basename(src)}])

print("=== OBJECTS ===")
for ob in bpy.data.objects:
    print(f"{ob.type} {ob.name} parent={ob.parent.name if ob.parent else None}")
print("=== ARMATURES ===")
for arm in [o for o in bpy.data.objects if o.type == "ARMATURE"]:
    bones = arm.data.bones
    print(f"ARM {arm.name}: bones={len(bones)}")
    for b in list(bones)[:60]:
        print(f"  {b.name}")
print("=== ACTIONS ===")
for a in bpy.data.actions:
    print(f"ACTION {a.name!r} range={a.frame_range[0]:.0f}-{a.frame_range[1]:.0f}")
print("=== MATERIALS ===")
for m in bpy.data.materials:
    print(f"MAT {m.name}")
print("=== MESHES ===")
for o in bpy.data.objects:
    if o.type == "MESH":
        print(f"MESH {o.name} verts={len(o.data.vertices)} mats={[s.material.name if s.material else None for s in o.material_slots]} shapekeys={bool(o.data.shape_keys)}")
print("=== DONE ===")
