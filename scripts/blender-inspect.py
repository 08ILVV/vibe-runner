import bpy, sys

print("=== SCENE ===")
for ob in bpy.data.objects:
    print(f"OBJ {ob.type:10s} {ob.name}  anim={bool(ob.animation_data and ob.animation_data.action)}")
print("=== ACTIONS ===")
for act in bpy.data.actions:
    # Blender 4.4+/5.x layered actions: legacy act.fcurves is gone
    ncurves = 0
    try:
        for layer in act.layers:
            for strip in layer.strips:
                for cb in strip.channelbags:
                    ncurves += len(cb.fcurves)
    except Exception as e:
        ncurves = -1
    print(f"ACTION {act.name!r} frames={act.frame_range[0]:.0f}-{act.frame_range[1]:.0f} curves={ncurves}")
print("=== ARMATURES ===")
for arm in bpy.data.armatures:
    print(f"ARM {arm.name} bones={len(arm.bones)}")
print("=== MESHES ===")
for me in bpy.data.meshes:
    mats = [m.name if m else None for m in me.materials]
    print(f"MESH {me.name} verts={len(me.vertices)} mats={mats}")
print("=== IMAGES ===")
for img in bpy.data.images:
    print(f"IMG {img.name} {img.size[0]}x{img.size[1]} packed={img.packed_file is not None}")
print("=== NLA / animdata ===")
for ob in bpy.data.objects:
    if ob.animation_data:
        print(f"ANIM {ob.name}: action={ob.animation_data.action.name if ob.animation_data.action else None} nla={len(ob.animation_data.nla_tracks)}")
