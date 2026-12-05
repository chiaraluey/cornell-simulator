# Builds one CC0 MakeHuman (MPFB2) student with a Mixamo rig: blender -b -P make.py -- '<json spec>' (see gen.sh).
import bpy, sys, os, json
from bl_ext.user_default.mpfb.services.humanservice import HumanService
from bl_ext.user_default.mpfb.services.assetservice import AssetService
from bl_ext.user_default.mpfb.services.targetservice import TargetService
spec = json.loads(sys.argv[sys.argv.index('--') + 1])
bpy.ops.wm.read_factory_settings(use_empty=True)
macro = TargetService.get_default_macro_info_dict()
for k in ('gender', 'age', 'weight', 'muscle', 'height', 'proportions', 'cupsize', 'firmness'):
    if k in spec: macro[k] = spec[k]
macro['race'] = spec['race']
base = HumanService.create_human(macro_detail_dict=macro, detailed_helpers=True)
TargetService.bake_targets(base)
HumanService.add_builtin_rig(base, 'mixamo')
import glob
import bl_ext.user_default.mpfb as _mpfb
D = os.path.join(os.path.dirname(_mpfb.__file__), 'data')
def find(name, sub):
    ext = '*.mhmat' if sub == 'skins' else ('*.proxy' if sub == 'proxymeshes' else '*.mhclo')
    f = sorted(glob.glob(f'{D}/{sub}/{name}/{ext}'))
    assert f, (name, sub)
    return f[0]
proxy = None
if spec.get('proxy'):
    proxy = HumanService.add_mhclo_asset(find(spec['proxy'], 'proxymeshes'), base, asset_type='Proxymeshes', subdiv_levels=0, material_type='NONE')
    m = base.modifiers.new('Hide base mesh', 'MASK'); m.vertex_group = 'body'; m.invert_vertex_group = True
HumanService.set_character_skin(find(spec['skin'], 'skins'), base, bodyproxy=proxy, skin_type='GAMEENGINE', material_instances=False)
for sub, typ in (('eyes', 'Eyes'), ('eyebrows', 'Eyebrows'), ('eyelashes', 'Eyelashes'), ('hair', 'Hair')):
    if spec.get(sub): HumanService.add_mhclo_asset(find(spec[sub], sub), base, asset_type=typ, subdiv_levels=0, material_type='MAKESKIN')
for c in spec.get('clothes', []):
    HumanService.add_mhclo_asset(find(c, 'clothes'), base, asset_type='Clothes', subdiv_levels=0, material_type='MAKESKIN')

for img in bpy.data.images:
    if img.size[0] > spec.get('tex', 1024): img.scale(spec.get('tex', 1024), spec.get('tex', 1024))
bpy.ops.object.select_all(action='DESELECT')
for o in bpy.data.objects: print('OBJ', o.name, o.type, len(o.data.vertices) if o.type == 'MESH' else '', [m.type for m in getattr(o, 'modifiers', [])])
bpy.ops.export_scene.gltf(filepath=spec['out'], export_format='GLB', export_apply=True, export_animations=False, export_image_format='WEBP', export_image_quality=82, export_yup=True)
print('EXPORTED', spec['out'])
import struct
def patch(path):
    b = open(path, 'rb').read()
    jl = struct.unpack('<I', b[12:16])[0]; j = json.loads(b[20:20 + jl]); rest = b[20 + jl:]
    for m in j.get('materials', []):
        n = m.get('name', '').lower()
        if any(k in n for k in ('hair', 'eyebrow', 'eyelash', 'short', 'long', 'bob', 'ponytail', 'braid', 'afro')):
            m['alphaMode'] = 'MASK'; m['alphaCutoff'] = 0.4; m['doubleSided'] = True
        else:
            m.pop('alphaMode', None); m['doubleSided'] = False
    s = json.dumps(j, separators=(',', ':')).encode(); s += b' ' * (-len(s) % 4)
    out = struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(s) + len(rest)) + struct.pack('<II', len(s), 0x4E4F534A) + s + rest
    open(path, 'wb').write(out)
patch(spec['out']); print('PATCHED')
