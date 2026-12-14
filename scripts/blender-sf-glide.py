import bpy, math, os
from pathlib import Path
from mathutils import Vector, Quaternion

ROOT = Path("/Users/ilvv/Documents/kimi/Workspaces/Тарасов/vibe-runner")
MDL = "/tmp/sf-workshop/models/dota2/shadow_fiend/shadow_fiend.mdl"
OUT_GLB = ROOT / "public/nevermore/shadow_fiend.glb"
PREV = ROOT / "verification-shots/turntable"

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.preferences.addon_enable(module="SourceIO")

# ---- import the SFM model (same patched path as blender-sourceio-import.py) ----
from SourceIO.blender_bindings.models import import_model
from SourceIO.blender_bindings.models.common import put_into_collections
from SourceIO.blender_bindings.operators.import_settings_base import ModelOptions
from SourceIO.library.shared.content_manager import ContentManager
from SourceIO.library.utils import FileBuffer
from SourceIO.library.utils.tiny_path import TinyPath
from SourceIO.library.shared.content_manager.providers import loose_files

_orig_rel = loose_files.LooseFilesContentProvider.get_relative_path
def _safe_rel(self, filepath):
    try:
        return _orig_rel(self, filepath)
    except Exception:
        return None
loose_files.LooseFilesContentProvider.get_relative_path = _safe_rel

mdl_path = Path(MDL)
cm = ContentManager()
cm.scan_for_content(mdl_path.parent)
cm.first_import = mdl_path.parent
opts = ModelOptions.default()
opts.import_animations = False
opts.import_textures = False
with FileBuffer(mdl_path) as f:
    container = import_model(TinyPath(str(mdl_path)), f, cm, opts, None)
put_into_collections(container, mdl_path.stem, bodygroup_grouping=False)
cm.clean()

rig = bpy.data.objects["shadow_fiend_ARM"]

# wings removed (the Dota 2 "no wings" bodygroup): drop the mesh and its keys
for ob in list(bpy.data.objects):
    if ob.type == "MESH" and "wings" in ob.name.lower():
        bpy.data.objects.remove(ob, do_unlink=True)
bpy.context.scene.render.fps = 30
bpy.context.scene.render.fps_base = 1.0
bpy.context.view_layer.objects.active = rig
bpy.context.view_layer.update()

# drop the imported static action, build "Glide"
rig.animation_data_clear()
for a in list(bpy.data.actions):
    bpy.data.actions.remove(a)
act = bpy.data.actions.new("Glide")
rig.animation_data_create()
rig.animation_data.action = act

# world-axis -> bone-local helper (bind pose)
def key_rot(bone, world_axis, angle, frame):
    pb = rig.pose.bones.get(bone)
    if pb is None:
        print("MISSING", bone)
        return
    world_q = (rig.matrix_world @ pb.bone.matrix_local).to_quaternion()
    axis = world_q.inverted() @ Vector(world_axis)
    pb.rotation_mode = "QUATERNION"
    pb.rotation_quaternion = Quaternion(axis.normalized(), angle)
    pb.keyframe_insert("rotation_quaternion", frame=frame)

def key_loc(bone, world_delta, frame):
    pb = rig.pose.bones.get(bone)
    if pb is None:
        print("MISSING", bone)
        return
    world_q = (rig.matrix_world @ pb.bone.matrix_local).to_quaternion()
    pb.location = world_q.inverted() @ Vector(world_delta)
    pb.keyframe_insert("location", frame=frame)

LOOP = 32  # ~1.1s slow majestic cycle
for f in range(1, LOOP + 2):
    ph = 2 * math.pi * (f - 1) / LOOP
    # light arm sway, counter-phase left/right — no legs on this demon, so the
    # arms carry the locomotion feel
    for side, sgn in (("L", 1), ("R", -1)):
        key_rot(f"bip_upperArm_{side}", (1, 0, 0), 0.12 * math.sin(ph + math.pi / 2) * sgn, f)
        key_rot(f"bip_LowerArm_{side}", (1, 0, 0), 0.08 * math.sin(ph + math.pi / 2) * sgn, f)
    # spine undulation
    for i, bone in enumerate(("bip_spine_1", "bip_spine_2", "bip_spine_3")):
        key_rot(bone, (1, 0, 0), 0.05 * math.sin(ph - i * 0.4), f)
    # floating shards orbit-sway around the body axis
    for i, bone in enumerate(("bip_shards_0", "bip_shards_1", "bip_shards_2", "bip_shards_3", "bip_shards_4")):
        key_rot(bone, (0, 0, 1), 0.45 * math.sin(ph + i * 1.256), f)
        key_rot(bone, (0, 1, 0), 0.2 * math.sin(ph * 2 + i * 0.9), f)

# ---- materials: wire our known-good color PNGs onto the matching slots ----
TEX = ROOT / "public/nevermore"
PART_TEX = {
    "Base": None,  # flat near-black
    "Head": "shadow_fiend_head_color.png",
    "Shoulder": "shadow_fiend_shoulder_color.png",
    "arms": "shadow_fiend_arms_color.png",
    "Wings": "shadow_fiend_wings_color.png",
}
for mat in bpy.data.materials:
    tex_name = PART_TEX.get(mat.name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Roughness"].default_value = 0.55
    bsdf.inputs["Metallic"].default_value = 0.2
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    if tex_name:
        img = bpy.data.images.load(str(TEX / tex_name))
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.image = img
        nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    else:
        bsdf.inputs["Base Color"].default_value = (0.01, 0.01, 0.015, 1)

# ---- preview renders ----
for ob in list(bpy.data.objects):
    if ob.type in {"LIGHT", "CAMERA"}:
        bpy.data.objects.remove(ob)
sd = bpy.data.lights.new("Key", "SUN"); sd.energy = 3.5
sun = bpy.data.objects.new("Key", sd); bpy.context.scene.collection.objects.link(sun)
sun.rotation_euler = (math.radians(55), math.radians(10), math.radians(20))
cam = bpy.data.objects.new("Cam", bpy.data.cameras.new("Cam"))
bpy.context.scene.collection.objects.link(cam)
cam.location = (0, -7.5, 2.0); cam.rotation_euler = (math.radians(84), 0, 0)
bpy.context.scene.camera = cam
sc = bpy.context.scene
sc.render.engine = "BLENDER_EEVEE"
sc.render.resolution_x = 480; sc.render.resolution_y = 560
w = bpy.data.worlds.new("W"); sc.world = w; w.use_nodes = True
w.node_tree.nodes["Background"].inputs[0].default_value = (0.12, 0.14, 0.2, 1)
PREV.mkdir(parents=True, exist_ok=True)
for i, f in enumerate((1, 9, 17, 25)):
    sc.frame_set(f)
    sc.render.filepath = str(PREV / f"sf-glide-{i}.png")
    bpy.ops.render.render(write_still=True)
print("=== PREVIEW DONE ===")

# ---- export ----
track = rig.animation_data.nla_tracks.new()
track.name = "Glide"
track.strips.new("Glide", 1, act)
rig.animation_data.action = None

bpy.ops.object.select_all(action="DESELECT")
for ob in bpy.data.objects:
    if ob.type in {"MESH", "ARMATURE"} and not ob.name.startswith(("WGT", "_jig")):
        ob.select_set(True)
bpy.context.view_layer.objects.active = rig

bpy.ops.export_scene.gltf(
    filepath=str(OUT_GLB),
    export_format="GLB",
    use_selection=True,
    export_animations=True,
    export_animation_mode="NLA_TRACKS",
    export_force_sampling=True,
    export_def_bones=False,
    export_materials="EXPORT",
    export_image_format="AUTO",
    export_yup=True,
    export_apply=False,
)
print(f"=== EXPORTED {OUT_GLB} ===")
