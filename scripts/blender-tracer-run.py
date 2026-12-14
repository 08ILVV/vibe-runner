import bpy, math, os
from pathlib import Path
from mathutils import Vector, Quaternion

ROOT = Path("/Users/ilvv/Documents/kimi/Workspaces/Тарасов/vibe-runner")
MDL = "/tmp/tracer-workshop/models/overwatch/tracer.mdl"
OUT_GLB = ROOT / "public/tracer/tracer.glb"
PREV = ROOT / "verification-shots/turntable"

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.preferences.addon_enable(module="SourceIO")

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
opts.import_textures = True
with FileBuffer(mdl_path) as f:
    container = import_model(TinyPath(str(mdl_path)), f, cm, opts, None)
put_into_collections(container, mdl_path.stem, bodygroup_grouping=False)
cm.clean()

rig = bpy.data.objects["tracer_ARM"]
sc = bpy.context.scene
sc.render.fps = 30
sc.render.fps_base = 1.0
bpy.context.view_layer.objects.active = rig
bpy.context.view_layer.update()

# ---- slim: drop flex shape keys (facial HWM flexes — dead weight for a runner) ----
for ob in bpy.data.objects:
    if ob.type == "MESH" and ob.data.shape_keys:
        ob.shape_key_clear()

# ---- clean Principled materials with the proper default-skin textures ----
def mat_tex(mat, img_name, emissive=None, rough=0.75):
    if not mat.use_nodes or not mat.node_tree:
        mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = 0.05
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    img = bpy.data.images.get(img_name)
    if img:
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.image = img
        nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    if emissive:
        bsdf.inputs["Emission Color"].default_value = (*emissive, 1)
        bsdf.inputs["Emission Strength"].default_value = 1.2

MAT_MAP = {
    "body": ("body_d2", None), "body_ch": ("body_d2", None), "body_rest": ("body_d2", None),
    "body_leggings": ("body_d2", None), "forearm": ("body_d2", None), "earrings": ("body_d2", None),
    "head": ("head_d", None), "hair": ("hair_d", None), "hair_2": ("hair_d", None),
    "goggles": ("goggles", None), "goggles2": ("goggles", None),
    "eye_l": ("eye_d", None), "eye_r": ("eye_d", None), "eye_l_2": ("eye_d", None), "eye_r_2": ("eye_d", None),
    "decals": (None, None), "lashes": (None, None), "mouth": (None, None),
    "holo": (None, (0.2, 0.75, 1.0)),
}
used = set()
for ob in bpy.data.objects:
    if ob.type != "MESH":
        continue
    for slot in ob.material_slots:
        if slot.material:
            used.add(slot.material.name)
print("used materials:", sorted(used))

for name in list(bpy.data.materials.keys()):
    mat = bpy.data.materials[name]
    if name not in used:
        bpy.data.materials.remove(mat)
        continue
    img_name, emissive = MAT_MAP.get(name, (None, None))
    mat_tex(mat, img_name or "body_d2", emissive)
    if name in ("decals", "lashes", "mouth"):
        # small dark overlay details — keep unobtrusive
        bsdf = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
        bsdf.inputs["Base Color"].default_value = (0.05, 0.05, 0.06, 1)

# ---- author the run cycle ----
rig.animation_data_clear()
for a in list(bpy.data.actions):
    bpy.data.actions.remove(a)
act = bpy.data.actions.new("Run")
rig.animation_data_create()
rig.animation_data.action = act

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

LOOP = 24
for f in range(1, LOOP + 2):
    ph = 2 * math.pi * (f - 1) / LOOP
    sL, sR = math.sin(ph), math.sin(ph + math.pi)
    for side, s in (("L", sL), ("R", sR)):
        thigh = 0.6 * s
        # deep knee action: folds hard as the leg swings back, stays bent while
        # the knee drives forward (the run "kick")
        knee = -(0.15 + 0.95 * max(0.0, -s) ** 1.5 + 0.4 * max(0.0, s) ** 1.3)
        # foot pitch: toe-off behind, level under the body
        foot = -(thigh + knee) * 0.5 + 0.2 * max(0.0, s)
        key_rot(f"bip_hip_{side}", (1, 0, 0), thigh, f)
        key_rot(f"bip_knee_{side}", (1, 0, 0), knee, f)
        key_rot(f"bip_foot_{side}", (1, 0, 0), foot, f)
        key_rot(f"bip_upperArm_{side}", (1, 0, 0), -0.5 * s, f)
        key_rot(f"bip_lowerArm_{side}", (1, 0, 0), -0.55, f)
    # pelvis: dips at both contacts, rises at the flight phase; counter-twists
    key_loc("bip_pelvis", (0, 0, -0.045 * math.cos(2 * ph)), f)
    key_rot("bip_pelvis", (0, 0, 1), 0.1 * math.sin(ph), f)
    for i, bone in enumerate(("bip_spine_0", "bip_spine_1", "bip_spine_2")):
        key_rot(bone, (1, 0, 0), 0.08 + 0.04 * math.sin(ph - i * 0.4), f)
    key_rot("bip_neck", (1, 0, 0), -0.06, f)

# ---- preview renders ----
for ob in list(bpy.data.objects):
    if ob.type in {"LIGHT", "CAMERA"}:
        bpy.data.objects.remove(ob)
sd = bpy.data.lights.new("Key", "SUN"); sd.energy = 3.5
sun = bpy.data.objects.new("Key", sd); sc.collection.objects.link(sun)
sun.rotation_euler = (math.radians(55), math.radians(10), math.radians(20))
cam = bpy.data.objects.new("Cam", bpy.data.cameras.new("Cam"))
sc.collection.objects.link(cam)
cam.location = (0, -5.5, 1.5); cam.rotation_euler = (math.radians(84), 0, 0)
sc.camera = cam
sc.render.engine = "BLENDER_EEVEE"
sc.render.resolution_x = 480; sc.render.resolution_y = 640
w = bpy.data.worlds.new("W"); sc.world = w; w.use_nodes = True
w.node_tree.nodes["Background"].inputs[0].default_value = (0.12, 0.14, 0.2, 1)
PREV.mkdir(parents=True, exist_ok=True)
for i, f in enumerate((1, 7, 13, 19)):
    sc.frame_set(f)
    sc.render.filepath = str(PREV / f"tracer-run-{i}.png")
    bpy.ops.render.render(write_still=True)
print("=== PREVIEW DONE ===")

# ---- export ----
track = rig.animation_data.nla_tracks.new()
track.name = "Run"
track.strips.new("Run", 1, act)
rig.animation_data.action = None

bpy.ops.object.select_all(action="DESELECT")
for ob in bpy.data.objects:
    if ob.type in {"MESH", "ARMATURE"}:
        ob.select_set(True)
bpy.context.view_layer.objects.active = rig

bpy.ops.export_scene.gltf(
    filepath=str(OUT_GLB),
    export_format="GLB",
    use_selection=True,
    export_animations=True,
    export_animation_mode="NLA_TRACKS",
    export_force_sampling=True,
    export_def_bones=True,
    export_materials="EXPORT",
    export_image_format="AUTO",
    export_yup=True,
    export_apply=False,
)
print(f"=== EXPORTED {OUT_GLB} ===")
