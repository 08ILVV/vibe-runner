import bpy, sys, os

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.preferences.addon_enable(module="SourceIO")

src = sys.argv[sys.argv.index("--") + 1]
from pathlib import Path
mdl_path = Path(src)
directory = mdl_path.parent

from SourceIO.blender_bindings.models import import_model
from SourceIO.blender_bindings.models.common import put_into_collections
from SourceIO.blender_bindings.operators.import_settings_base import ModelOptions
from SourceIO.library.shared.content_manager import ContentManager
from SourceIO.library.utils import FileBuffer


# SourceIO 6.1 on Blender 5.3: several path helpers break on TinyPath/Path mixes
from SourceIO.library.shared.content_manager.providers import loose_files
_orig_rel = loose_files.LooseFilesContentProvider.get_relative_path
def _safe_rel(self, filepath):
    try:
        return _orig_rel(self, filepath)
    except Exception:
        return None
loose_files.LooseFilesContentProvider.get_relative_path = _safe_rel

cm = ContentManager()
cm.scan_for_content(directory)
cm.first_import = directory
opts = ModelOptions.default()
opts.import_animations = True
opts.import_textures = True
with FileBuffer(mdl_path) as f:
    from SourceIO.library.utils.tiny_path import TinyPath
    container = import_model(TinyPath(str(mdl_path)), f, cm, opts, None)
put_into_collections(container, mdl_path.stem, bodygroup_grouping=False)
cm.first_import = None
cm.priority_list = None
cm.clean()

print("=== OBJECTS ===")
for ob in bpy.data.objects:
    print(f"{ob.type} {ob.name} parent={ob.parent.name if ob.parent else None}")
print("=== ARMATURES ===")
for arm in [o for o in bpy.data.objects if o.type == "ARMATURE"]:
    bones = arm.data.bones
    print(f"ARM {arm.name}: bones={len(bones)}")
    for b in list(bones)[:70]:
        print(f"  {b.name}")
print("=== ACTIONS ===")
for a in bpy.data.actions:
    print(f"ACTION {a.name!r} range={a.frame_range[0]:.0f}-{a.frame_range[1]:.0f}")
print("=== MESHES ===")
for o in bpy.data.objects:
    if o.type == "MESH":
        mats = [s.material.name if s.material else None for s in o.material_slots]
        print(f"MESH {o.name} verts={len(o.data.vertices)} mats={mats}")
print("=== IMAGES ===")
for img in bpy.data.images:
    print(f"IMG {img.name} {img.size[0]}x{img.size[1]}")
print("=== MATNODES ===")
for m in bpy.data.materials:
    texs = []
    if m.use_nodes:
        for n in m.node_tree.nodes:
            if n.type == "TEX_IMAGE" and n.image:
                texs.append(n.image.name)
    print(f"MAT {m.name}: {texs}")
print("=== DONE ===")
