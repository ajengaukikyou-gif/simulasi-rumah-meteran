"""
MASTER SPECIFICATION v2.1 - FASE 1
Pipeline Aset 3D Blender Cycles (Kompatibel Blender 4.x / 5.x)
Membangun Rumah 2 Kamar Tipe 45/54 Cutaway Isometrik + 18 Alat Listrik + Meteran Token PLN & MCB,
UV Unwrap, Cycles Bake (baked_on.webp & baked_off.webp), Ekspor Draco GLB <= 4.5 MB,
dan Render 4 Preview + Contact Sheet 2x2.
"""

import os
import sys
import math
import json
import bpy
import bmesh
from mathutils import Vector, Euler, Matrix

# ==============================================================================
# KONFIGURASI PATH
# ==============================================================================
SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_ROOT = os.path.dirname(SCRIPT_DIR)
MODELS_DIR = os.path.join(PROJECT_ROOT, "public", "models")
TEXTURES_DIR = os.path.join(PROJECT_ROOT, "public", "textures")
PREVIEWS_DIR = os.path.join(PROJECT_ROOT, "previews")

os.makedirs(MODELS_DIR, exist_ok=True)
os.makedirs(TEXTURES_DIR, exist_ok=True)
os.makedirs(PREVIEWS_DIR, exist_ok=True)

GLB_PATH = os.path.join(MODELS_DIR, "rumah_meteran.glb")
BAKED_ON_PNG = os.path.join(TEXTURES_DIR, "_tmp_baked_on.png")
BAKED_OFF_PNG = os.path.join(TEXTURES_DIR, "_tmp_baked_off.png")
BAKED_ON_WEBP = os.path.join(TEXTURES_DIR, "baked_on.webp")
BAKED_OFF_WEBP = os.path.join(TEXTURES_DIR, "baked_off.webp")
AUDIT_JSON_PATH = os.path.join(PREVIEWS_DIR, "fase1_audit.json")

BAKE_RES = 2048
BAKE_SAMPLES = 96
PREVIEW_SAMPLES = 48

# Koleksi tracking
STATIC_OBJECTS = []
INTERACTIVE_OBJECTS = []


# ==============================================================================
# UTILITAS SCENE & CYCLES
# ==============================================================================
def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.unit_settings.system = 'METRIC'
    scene.unit_settings.scale_length = 1.0
    return scene


def setup_cycles(scene, samples=96):
    scene.render.engine = 'CYCLES'
    prefs = bpy.context.preferences.addons['cycles'].preferences
    device_configured = False
    for dev_type in ('OPTIX', 'CUDA'):
        try:
            prefs.compute_device_type = dev_type
            prefs.get_devices()
            gpu_found = False
            for d in prefs.devices:
                if d.type == dev_type:
                    d.use = True
                    gpu_found = True
                else:
                    d.use = False
            if gpu_found:
                scene.cycles.device = 'GPU'
                device_configured = True
                print(f"[Cycles] Using GPU backend: {dev_type}")
                break
        except Exception as e:
            print(f"[Cycles] {dev_type} unavailable: {e}")

    if not device_configured:
        scene.cycles.device = 'CPU'
        print("[Cycles] Falling back to CPU")

    scene.cycles.samples = samples
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.adaptive_threshold = 0.02
    scene.cycles.use_denoising = True
    try:
        scene.cycles.denoiser = 'OPENIMAGEDENOISE'
    except Exception:
        pass
    scene.cycles.max_bounces = 6
    scene.cycles.diffuse_bounces = 3
    scene.cycles.glossy_bounces = 2
    scene.cycles.transmission_bounces = 4
    scene.cycles.transparent_max_bounces = 4

    # Color management AgX Base Contrast agar warna cat lembut, hangat & nyaman di mata
    try:
        scene.view_settings.view_transform = 'AgX'
        scene.view_settings.look = 'AgX - Base Contrast'
    except Exception:
        try:
            scene.view_settings.view_transform = 'AgX'
            scene.view_settings.look = 'None'
        except Exception:
            scene.view_settings.view_transform = 'Filmic'
    scene.view_settings.exposure = 0.05


# ==============================================================================
# HELPER GEOMETRI & MATERIAL
# ==============================================================================
def get_or_create_collection(name, parent=None):
    if name in bpy.data.collections:
        return bpy.data.collections[name]
    col = bpy.data.collections.new(name)
    if parent is None:
        bpy.context.scene.collection.children.link(col)
    else:
        parent.children.link(col)
    return col


def link_obj(obj, col_name="StaticHouse", static=True):
    col = get_or_create_collection(col_name)
    for c in list(obj.users_collection):
        c.objects.unlink(obj)
    col.objects.link(obj)
    if static:
        STATIC_OBJECTS.append(obj)
    else:
        INTERACTIVE_OBJECTS.append(obj)
    return obj


def set_smooth(obj, auto=True):
    if obj.type != 'MESH':
        return
    mesh = obj.data
    vals = [auto] * len(mesh.polygons)
    if vals:
        mesh.polygons.foreach_set("use_smooth", vals)
    mesh.update()


def add_bevel(obj, width=0.015, segments=3):
    mod = obj.modifiers.new(name="Bevel", type='BEVEL')
    mod.width = width
    mod.segments = segments
    mod.limit_method = 'ANGLE'
    mod.angle_limit = math.radians(30)
    return mod


def apply_modifiers(obj):
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    for mod in list(obj.modifiers):
        try:
            bpy.ops.object.modifier_apply(modifier=mod.name)
        except Exception:
            pass


def make_box(name, size, loc, rot=(0, 0, 0), mat=None, bevel=0.0, segments=3,
             col="StaticHouse", static=True, parent=None):
    mesh = bpy.data.meshes.new(name + "_mesh")
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=Vector(size), verts=bm.verts)
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    obj.location = Vector(loc)
    obj.rotation_euler = Euler(rot, 'XYZ')
    if mat:
        obj.data.materials.append(mat)
    link_obj(obj, col, static=static)
    if bevel > 0.0:
        add_bevel(obj, width=bevel, segments=segments)
        apply_modifiers(obj)
    if parent:
        obj.parent = parent
    return obj


def make_cyl(name, radius, depth, loc, rot=(0, 0, 0), verts=32, mat=None,
             bevel=0.0, col="StaticHouse", static=True, parent=None):
    mesh = bpy.data.meshes.new(name + "_mesh")
    bm = bmesh.new()
    bmesh.ops.create_cone(
        bm,
        cap_ends=True,
        cap_tris=False,
        segments=verts,
        radius1=radius,
        radius2=radius,
        depth=depth,
    )
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    obj.location = Vector(loc)
    obj.rotation_euler = Euler(rot, 'XYZ')
    if mat:
        obj.data.materials.append(mat)
    link_obj(obj, col, static=static)
    if bevel > 0.0:
        add_bevel(obj, width=bevel, segments=2)
        apply_modifiers(obj)
    set_smooth(obj, True)
    if parent:
        obj.parent = parent
    return obj


def make_sphere(name, radius, loc, scale=(1, 1, 1), segs=24, rings=16, mat=None,
                col="StaticHouse", static=True, parent=None):
    mesh = bpy.data.meshes.new(name + "_mesh")
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=segs, v_segments=rings, radius=radius)
    bmesh.ops.scale(bm, vec=Vector(scale), verts=bm.verts)
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    obj.location = Vector(loc)
    if mat:
        obj.data.materials.append(mat)
    link_obj(obj, col, static=static)
    set_smooth(obj, True)
    if parent:
        obj.parent = parent
    return obj


def make_plane(name, width, height, loc, rot=(0, 0, 0), mat=None,
               col="Interactive", static=False, parent=None):
    mesh = bpy.data.meshes.new(name + "_mesh")
    w2, h2 = width * 0.5, height * 0.5
    verts = [(-w2, -h2, 0), (w2, -h2, 0), (w2, h2, 0), (-w2, h2, 0)]
    faces = [(0, 1, 2, 3)]
    mesh.from_pydata(verts, [], faces)
    mesh.update()

    # UV 0..1 penuh
    uv_layer = mesh.uv_layers.new(name="UVMap")
    uvs = [(0.0, 0.0), (1.0, 0.0), (1.0, 1.0), (0.0, 1.0)]
    for i, loop in enumerate(mesh.loops):
        uv_layer.data[i].uv = uvs[i]

    obj = bpy.data.objects.new(name, mesh)
    obj.location = Vector(loc)
    obj.rotation_euler = Euler(rot, 'XYZ')
    if mat:
        obj.data.materials.append(mat)
    link_obj(obj, col, static=static)
    if parent:
        obj.parent = parent
    return obj


def join_parts(parts, final_name, loc=None, rot=(0, 0, 0), col="Interactive", static=False, parent=None):
    """Gabungkan beberapa mesh menjadi 1 objek rapi dengan origin di loc (atau part[0])."""
    bpy.ops.object.select_all(action='DESELECT')
    for p in parts:
        p.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    if len(parts) > 1:
        bpy.ops.object.join()
    obj = bpy.context.view_layer.objects.active
    obj.name = final_name
    obj.data.name = final_name + "_mesh"
    for p in parts[1:]:
        if p in STATIC_OBJECTS:
            STATIC_OBJECTS.remove(p)
        if p in INTERACTIVE_OBJECTS:
            INTERACTIVE_OBJECTS.remove(p)
    if loc is not None:
        # Pindahkan origin ke loc tanpa menggeser geometri
        old_cursor = bpy.context.scene.cursor.location.copy()
        bpy.context.scene.cursor.location = Vector(loc)
        bpy.ops.object.origin_set(type='ORIGIN_CURSOR')
        bpy.context.scene.cursor.location = old_cursor
    if parent:
        obj.parent = parent
    return obj


# ==============================================================================
# LIBRARY MATERIAL PROSEDURAL MEWAH (CYCLES)
# ==============================================================================
def make_pbr_mat(name, color, roughness=0.5, metallic=0.0, coat=0.0,
                 emission_color=None, emission_strength=0.0, alpha=1.0):
    if name in bpy.data.materials:
        return bpy.data.materials[name]
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = coat
    if emission_color is not None and emission_strength > 0.0:
        bsdf.inputs["Emission Color"].default_value = (*emission_color, 1.0)
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    if alpha < 1.0:
        bsdf.inputs["Alpha"].default_value = alpha
        if hasattr(mat, "blend_method"):
            mat.blend_method = 'BLEND'
    return mat


def make_tile_mat(name, color1, color2, mortar_color, scale=4.0, roughness=0.25, brick_width=0.5, row_height=0.5):
    if name in bpy.data.materials:
        return bpy.data.materials[name]
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nodes = nt.nodes
    links = nt.links
    bsdf = nodes.get("Principled BSDF")

    geom = nodes.new("ShaderNodeNewGeometry")
    brick = nodes.new("ShaderNodeTexBrick")
    brick.offset = 0.0
    brick.inputs["Scale"].default_value = scale
    brick.inputs["Mortar Size"].default_value = 0.025
    brick.inputs["Mortar Smooth"].default_value = 0.15
    brick.inputs["Brick Width"].default_value = brick_width
    brick.inputs["Row Height"].default_value = row_height
    brick.inputs["Color1"].default_value = (*color1, 1.0)
    brick.inputs["Color2"].default_value = (*color2, 1.0)
    brick.inputs["Mortar"].default_value = (*mortar_color, 1.0)

    bump = nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.12
    bump.inputs["Distance"].default_value = 0.006

    links.new(geom.outputs["Position"], brick.inputs["Vector"])
    links.new(brick.outputs["Color"], bsdf.inputs["Base Color"])
    links.new(brick.outputs["Fac"], bump.inputs["Height"])
    links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    bsdf.inputs["Roughness"].default_value = roughness
    return mat


def make_parquet_mat(name="MatFloorParquet"):
    if name in bpy.data.materials:
        return bpy.data.materials[name]
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nodes = nt.nodes
    links = nt.links
    bsdf = nodes.get("Principled BSDF")

    geom = nodes.new("ShaderNodeNewGeometry")
    brick = nodes.new("ShaderNodeTexBrick")
    brick.offset = 0.5
    brick.inputs["Scale"].default_value = 2.4
    brick.inputs["Brick Width"].default_value = 1.15
    brick.inputs["Row Height"].default_value = 0.24
    brick.inputs["Mortar Size"].default_value = 0.015
    # Parket kayu oak-walnut hangat yang kaya & jelas terlihat (nilai linear sRGB-safe!)
    brick.inputs["Color1"].default_value = (0.36, 0.19, 0.08, 1.0)
    brick.inputs["Color2"].default_value = (0.25, 0.12, 0.05, 1.0)
    brick.inputs["Mortar"].default_value = (0.12, 0.06, 0.02, 1.0)

    bump = nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.08
    bump.inputs["Distance"].default_value = 0.004

    links.new(geom.outputs["Position"], brick.inputs["Vector"])
    links.new(brick.outputs["Color"], bsdf.inputs["Base Color"])
    links.new(brick.outputs["Fac"], bump.inputs["Height"])
    links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    bsdf.inputs["Roughness"].default_value = 0.38
    return mat


def create_material_library():
    M = {}
    # Lantai 4 jenis — Palet Warm Architectural (linear values terkalibrasi, nol overexposed!)
    M["floor_granite"] = make_tile_mat(
        "MatFloorGranite",
        (0.64, 0.57, 0.47), (0.58, 0.51, 0.42), (0.38, 0.33, 0.27),
        scale=1.5, roughness=0.28, brick_width=0.8, row_height=0.8
    )
    M["floor_parquet"] = make_parquet_mat("MatFloorParquet")
    M["floor_kitchen"] = make_tile_mat(
        "MatFloorKitchen",
        (0.54, 0.50, 0.44), (0.47, 0.43, 0.38), (0.30, 0.28, 0.25),
        scale=2.2, roughness=0.35, brick_width=0.6, row_height=0.6
    )
    M["floor_bath"] = make_tile_mat(
        "MatFloorBath",
        (0.24, 0.28, 0.32), (0.19, 0.23, 0.27), (0.12, 0.14, 0.17),
        scale=2.6, roughness=0.38, brick_width=0.5, row_height=0.5
    )
    M["floor_terrace"] = make_tile_mat(
        "MatFloorTerrace",
        (0.24, 0.25, 0.27), (0.18, 0.19, 0.21), (0.11, 0.12, 0.13),
        scale=2.4, roughness=0.70, brick_width=0.6, row_height=0.4
    )

    # Cat Dinding Hangat & Adem di Mata (Warm Cream + Soft Sage + Warm Sand — tidak silau!)
    M["wall_ext"] = make_pbr_mat("MatWallExt", (0.54, 0.48, 0.40), roughness=0.78)
    M["wall_int"] = make_pbr_mat("MatWallInt", (0.72, 0.66, 0.57), roughness=0.80)
    M["wall_accent_sage"] = make_pbr_mat("MatWallAccentSage", (0.34, 0.46, 0.37), roughness=0.80)
    M["wall_accent_warm"] = make_pbr_mat("MatWallAccentWarm", (0.60, 0.46, 0.34), roughness=0.80)
    M["wall_cut"] = make_pbr_mat("MatWallCut", (0.13, 0.15, 0.18), roughness=0.62)
    M["wall_stone"] = make_tile_mat(
        "MatWallStone",
        (0.25, 0.24, 0.23), (0.18, 0.17, 0.16), (0.10, 0.10, 0.10),
        scale=5.0, roughness=0.75, brick_width=0.7, row_height=0.22
    )
    M["podium"] = make_pbr_mat("MatPodium", (0.12, 0.14, 0.17), roughness=0.58)
    M["grass"] = make_pbr_mat("MatGrass", (0.14, 0.30, 0.12), roughness=0.88)
    M["frame_black"] = make_pbr_mat("MatFrameBlack", (0.07, 0.08, 0.10), roughness=0.38, metallic=0.35)
    M["glass_win"] = make_pbr_mat("MatGlassWin", (0.64, 0.78, 0.88), roughness=0.08, alpha=0.26)

    # Furnitur
    M["wood_walnut"] = make_pbr_mat("MatWoodWalnut", (0.20, 0.11, 0.05), roughness=0.40)
    M["wood_oak"] = make_pbr_mat("MatWoodOak", (0.46, 0.31, 0.17), roughness=0.44)
    M["marble_white"] = make_pbr_mat("MatMarbleWhite", (0.78, 0.76, 0.73), roughness=0.20, coat=0.25)
    M["sofa_beige"] = make_pbr_mat("MatSofaBeige", (0.50, 0.44, 0.36), roughness=0.88)
    M["cushion_terracotta"] = make_pbr_mat("MatCushionTerra", (0.54, 0.22, 0.12), roughness=0.85)
    M["cushion_sage"] = make_pbr_mat("MatCushionSage", (0.25, 0.36, 0.28), roughness=0.85)
    M["bed_sheet"] = make_pbr_mat("MatBedSheet", (0.78, 0.76, 0.72), roughness=0.84)
    M["bed_blanket1"] = make_pbr_mat("MatBlanket1", (0.18, 0.29, 0.37), roughness=0.85)
    M["bed_blanket2"] = make_pbr_mat("MatBlanket2", (0.38, 0.29, 0.22), roughness=0.85)
    M["rug_cream"] = make_pbr_mat("MatRugCream", (0.58, 0.53, 0.45), roughness=0.95)
    M["ceramic_white"] = make_pbr_mat("MatCeramicWhite", (0.82, 0.82, 0.84), roughness=0.16, coat=0.35)
    M["chrome"] = make_pbr_mat("MatChrome", (0.78, 0.80, 0.84), roughness=0.16, metallic=0.92)
    M["plant_leaf"] = make_pbr_mat("MatPlantLeaf", (0.10, 0.28, 0.10), roughness=0.55)
    M["pot_terra"] = make_pbr_mat("MatPotTerra", (0.48, 0.22, 0.13), roughness=0.72)
    M["cabinet_sage"] = make_pbr_mat("MatCabinetSage", (0.20, 0.31, 0.27), roughness=0.44)

    # Material Alat Interaktif (non-baked agar bisa animasi & highlight bersih di Three.js)
    M["app_white_gloss"] = make_pbr_mat("MatAppWhiteGloss", (0.94, 0.95, 0.97), roughness=0.20, coat=0.3)
    M["app_silver_dark"] = make_pbr_mat("MatAppSilverDark", (0.26, 0.29, 0.33), roughness=0.24, metallic=0.78)
    M["app_stainless"] = make_pbr_mat("MatAppStainless", (0.58, 0.61, 0.65), roughness=0.22, metallic=0.85)
    M["app_black_gloss"] = make_pbr_mat("MatAppBlackGloss", (0.05, 0.06, 0.08), roughness=0.18, coat=0.4)
    M["app_dark_gray"] = make_pbr_mat("MatAppDarkGray", (0.16, 0.18, 0.21), roughness=0.45)
    M["app_pump_green"] = make_pbr_mat("MatAppPumpGreen", (0.06, 0.44, 0.36), roughness=0.30, metallic=0.45)
    M["app_iron_red"] = make_pbr_mat("MatAppIronRed", (0.72, 0.14, 0.14), roughness=0.25)
    M["app_meter_body"] = make_pbr_mat("MatMeterBody", (0.88, 0.89, 0.87), roughness=0.38)
    M["app_mcb_blue"] = make_pbr_mat("MatMcbBlue", (0.07, 0.35, 0.78), roughness=0.28)
    M["app_key_gray"] = make_pbr_mat("MatKeyGray", (0.22, 0.25, 0.29), roughness=0.45)
    M["app_key_red"] = make_pbr_mat("MatKeyRed", (0.78, 0.16, 0.14), roughness=0.40)
    M["app_key_green"] = make_pbr_mat("MatKeyGreen", (0.10, 0.62, 0.28), roughness=0.40)

    # Emissive screens & LEDs (distinct material per element agar Three.js mudah toggle!)
    M["em_ac_utama"] = make_pbr_mat("MatEmAcUtama", (0.08, 0.78, 1.0), roughness=0.1, emission_color=(0.15, 0.85, 1.0), emission_strength=2.5)
    M["em_ac_k1"] = make_pbr_mat("MatEmAcK1", (0.08, 0.78, 1.0), roughness=0.1, emission_color=(0.15, 0.85, 1.0), emission_strength=2.5)
    M["em_ac_k2"] = make_pbr_mat("MatEmAcK2", (0.08, 0.78, 1.0), roughness=0.1, emission_color=(0.15, 0.85, 1.0), emission_strength=2.5)
    M["em_tv"] = make_pbr_mat("MatEmTv", (0.12, 0.32, 0.62), roughness=0.08, emission_color=(0.20, 0.48, 0.88), emission_strength=1.8)
    M["em_pc_screen"] = make_pbr_mat("MatEmPcScreen", (0.12, 0.24, 0.45), roughness=0.08, emission_color=(0.22, 0.50, 0.92), emission_strength=1.8)
    M["em_pc_rgb"] = make_pbr_mat("MatEmPcRgb", (0.55, 0.15, 0.95), roughness=0.2, emission_color=(0.60, 0.20, 1.0), emission_strength=2.4)
    M["em_router"] = make_pbr_mat("MatEmRouter", (0.1, 0.95, 0.45), roughness=0.2, emission_color=(0.15, 1.0, 0.50), emission_strength=2.5)
    M["em_lamp_utama"] = make_pbr_mat("MatEmLampUtama", (1.0, 0.88, 0.65), roughness=0.2, emission_color=(1.0, 0.86, 0.58), emission_strength=3.0)
    M["em_lamp_k1"] = make_pbr_mat("MatEmLampK1", (1.0, 0.85, 0.58), roughness=0.2, emission_color=(1.0, 0.82, 0.52), emission_strength=2.8)
    M["em_lamp_k2"] = make_pbr_mat("MatEmLampK2", (1.0, 0.90, 0.70), roughness=0.2, emission_color=(1.0, 0.88, 0.65), emission_strength=2.8)
    M["em_iron"] = make_pbr_mat("MatEmIron", (1.0, 0.38, 0.08), roughness=0.2, emission_color=(1.0, 0.40, 0.08), emission_strength=2.5)
    M["em_kulkas_disp"] = make_pbr_mat("MatEmKulkasDisp", (0.12, 0.82, 1.0), roughness=0.1, emission_color=(0.15, 0.88, 1.0), emission_strength=3.0)
    M["em_kulkas_inner"] = make_pbr_mat("MatEmKulkasInner", (0.78, 0.95, 1.0), roughness=0.1, emission_color=(0.75, 0.94, 1.0), emission_strength=3.2)
    M["em_magic_led"] = make_pbr_mat("MatEmMagicLed", (1.0, 0.16, 0.10), roughness=0.2, emission_color=(1.0, 0.18, 0.10), emission_strength=2.8)
    M["em_disp_led"] = make_pbr_mat("MatEmDispLed", (0.98, 0.22, 0.16), roughness=0.2, emission_color=(1.0, 0.28, 0.18), emission_strength=2.8)
    M["em_micro_glass"] = make_pbr_mat("MatEmMicroGlass", (0.98, 0.72, 0.22), roughness=0.12, emission_color=(1.0, 0.70, 0.18), emission_strength=1.8)
    M["em_wh_disp"] = make_pbr_mat("MatEmWhDisp", (1.0, 0.28, 0.08), roughness=0.15, emission_color=(1.0, 0.32, 0.08), emission_strength=3.0)
    M["em_washer_drum"] = make_pbr_mat("MatEmWasherDrum", (0.28, 0.68, 0.92), roughness=0.15, emission_color=(0.24, 0.65, 0.95), emission_strength=1.4)
    M["em_pompa_flow"] = make_pbr_mat("MatEmPompaFlow", (0.14, 0.75, 0.98), roughness=0.15, emission_color=(0.14, 0.78, 1.0), emission_strength=1.6)
    M["em_pompa_led"] = make_pbr_mat("MatEmPompaLed", (0.12, 0.95, 0.32), roughness=0.2, emission_color=(0.12, 1.0, 0.35), emission_strength=2.8)
    M["em_meter_lcd"] = make_pbr_mat("MatEmMeterLcd", (0.58, 0.74, 0.56), roughness=0.2, emission_color=(0.55, 0.76, 0.52), emission_strength=1.2)
    M["em_meter_imp"] = make_pbr_mat("MatEmMeterImp", (1.0, 0.10, 0.08), roughness=0.2, emission_color=(1.0, 0.10, 0.08), emission_strength=3.2)
    M["em_meter_alarm"] = make_pbr_mat("MatEmMeterAlarm", (1.0, 0.55, 0.05), roughness=0.2, emission_color=(1.0, 0.55, 0.05), emission_strength=2.5)
    return M


# ==============================================================================
# 1. BANGUN ARSITEKTUR CUTAWAY RUMAH TIPE 45/54 (6 ZONA)
# ==============================================================================
def build_architecture(M):
    # Podium dasar diorama mewah
    make_box("Podium_Base", (11.2, 10.0, 0.36), (0.0, 0.0, -0.22), mat=M["podium"], bevel=0.04)
    # Rumput tepi depan & samping
    make_box("Yard_Front", (10.6, 1.2, 0.06), (0.0, -4.45, -0.02), mat=M["grass"], bevel=0.01)
    make_box("Yard_Right", (0.8, 9.4, 0.06), (5.05, 0.0, -0.02), mat=M["grass"], bevel=0.01)

    # 6 Lantai Zona berbeda
    # 1. Ruang Utama (X: -1.5..+2.0, Y: -2.4..+4.1) -> w=3.5, l=6.5, cx=0.25, cy=0.85
    make_box("Floor_Main", (3.5, 6.5, 0.08), (0.25, 0.85, -0.04), mat=M["floor_granite"])
    # 2. Kamar Tidur 1 (X: -4.7..-1.5, Y: +0.65..+4.1) -> w=3.2, l=3.45, cx=-3.1, cy=2.375
    make_box("Floor_Bed1", (3.2, 3.45, 0.08), (-3.1, 2.375, -0.04), mat=M["floor_parquet"])
    # 3. Kamar Tidur 2 (X: +2.0..+4.7, Y: +0.55..+4.1) -> w=2.7, l=3.55, cx=3.35, cy=2.325
    make_box("Floor_Bed2", (2.7, 3.55, 0.08), (3.35, 2.325, -0.04), mat=M["floor_parquet"])
    # 4. Dapur & Makan (X: -4.7..-1.5, Y: -2.4..+0.65) -> w=3.2, l=3.05, cx=-3.1, cy=-0.875
    make_box("Floor_Kitchen", (3.2, 3.05, 0.08), (-3.1, -0.875, -0.04), mat=M["floor_kitchen"])
    # 5. Kamar Mandi & Cuci (X: +2.0..+4.7, Y: -2.4..+0.55) -> w=2.7, l=2.95, cx=3.35, cy=-0.925
    make_box("Floor_Bath", (2.7, 2.95, 0.08), (3.35, -0.925, -0.04), mat=M["floor_bath"])
    # 6. Teras Depan (X: -4.7..+2.0, Y: -4.0..-2.4) -> w=6.7, l=1.6, cx=-1.35, cy=-3.2
    make_box("Floor_Terrace", (6.7, 1.6, 0.06), (-1.35, -3.2, -0.05), mat=M["floor_terrace"])
    # Taman depan kanan (di depan Kamar Mandi/Cuci agar tidak ada celah kosong)
    make_box("Yard_FrontRight", (2.8, 1.65, 0.06), (3.40, -3.22, -0.04), mat=M["grass"], bevel=0.01)
    # Batu pijakan taman
    for i in range(3):
        make_box(f"Stepping_Stone_{i}", (0.55, 0.35, 0.03), (2.55 + i * 0.72, -3.25, 0.005), mat=M["floor_terrace"], bevel=0.01)

    # Helper dinding dengan top cap cutaway gelap
    def wall(name, size, loc, mat=M["wall_int"], cap=True):
        make_box(name, size, loc, mat=mat, bevel=0.008)
        if cap:
            sx, sy, sz = size
            lx, ly, lz = loc
            make_box(name + "_Cap", (sx + 0.006, sy + 0.006, 0.025),
                     (lx, ly, lz + sz * 0.5 + 0.012), mat=M["wall_cut"])

    T = 0.16  # tebal dinding
    H_FULL = 2.85
    H_LOW = 0.36

    # --- DINDING BELAKANG (+Y = +4.10) PENUH ---
    wall("Wall_Back", (9.56, T, H_FULL), (0.0, 4.10, H_FULL * 0.5), mat=M["wall_int"])
    # Panel aksen cat lembut di masing-masing ruangan agar tidak monoton!
    make_box("Accent_Bed1_Back", (3.08, 0.025, 2.75), (-3.10, 4.00, 1.38), mat=M["wall_accent_sage"])
    make_box("Accent_Main_Back", (3.36, 0.025, 2.75), (0.25, 4.00, 1.38), mat=M["wall_accent_warm"])
    make_box("Accent_Bed2_Back", (2.56, 0.025, 2.75), (3.35, 4.00, 1.38), mat=M["wall_accent_sage"])
    # List eksterior belakang
    make_box("Wall_Back_Ext", (9.60, 0.04, H_FULL), (0.0, 4.19, H_FULL * 0.5), mat=M["wall_ext"])

    # 3 Jendela Kaca Besar di Dinding Belakang (hiasan & masuk cahaya)
    for idx, wx in enumerate([-3.1, 0.25, 3.35]):
        # Frame luar
        make_box(f"WinBack_Frame_{idx}_Top", (1.35, 0.22, 0.06), (wx, 4.10, 2.02), mat=M["frame_black"])
        make_box(f"WinBack_Frame_{idx}_Bot", (1.35, 0.22, 0.06), (wx, 4.10, 0.92), mat=M["frame_black"])
        make_box(f"WinBack_Frame_{idx}_L", (0.06, 0.22, 1.10), (wx - 0.645, 4.10, 1.47), mat=M["frame_black"])
        make_box(f"WinBack_Frame_{idx}_R", (0.06, 0.22, 1.10), (wx + 0.645, 4.10, 1.47), mat=M["frame_black"])
        make_box(f"WinBack_Frame_{idx}_Mid", (0.04, 0.20, 1.04), (wx, 4.10, 1.47), mat=M["frame_black"])
        make_box(f"WinBack_Glass_{idx}", (1.26, 0.03, 1.04), (wx, 4.02, 1.47), mat=M["glass_win"])

    # --- DINDING KIRI (-X = -4.70) ---
    # Penuh di Kamar 1 (Y: +0.65..+4.10 -> len 3.45, cy=2.375)
    wall("Wall_Left_Bed1", (T, 3.45, H_FULL), (-4.70, 2.375, H_FULL * 0.5), mat=M["wall_int"])
    # Cutaway rendah di Dapur (Y: -2.40..+0.65 -> len 3.05, cy=-0.875) supaya Kulkas & Dapur 100% terbuka!
    wall("Wall_Left_KitchenLow", (T, 3.05, H_LOW), (-4.70, -0.875, H_LOW * 0.5), mat=M["wall_int"])

    # --- DINDING KANAN (+X = +4.70) CUTAWAY RENDAH ---
    # Sedikit penuh di pojok kanan belakang (Y: +2.6..+4.10) untuk privasi kasur, lalu rendah di depan!
    wall("Wall_Right_BackCorner", (T, 1.50, 1.35), (4.70, 3.35, 0.675), mat=M["wall_int"])
    wall("Wall_Right_Low", (T, 5.05, H_LOW), (4.70, 0.075, H_LOW * 0.5), mat=M["wall_int"])

    # --- DINDING DEPAN (-Y = -2.40) CUTAWAY RENDAH ---
    # Kiri (Dapur): X: -4.70..-1.50 (len 3.20)
    wall("Wall_Front_KitchenLow", (3.20, T, H_LOW), (-3.10, -2.40, H_LOW * 0.5), mat=M["wall_int"])
    # Tengah (Ruang Utama, ada bukaan pintu masuk di X: -0.4..+0.9)
    wall("Wall_Front_MainL", (1.10, T, H_LOW), (-0.95, -2.40, H_LOW * 0.5), mat=M["wall_int"])
    wall("Wall_Front_MainR", (1.10, T, H_LOW), (1.45, -2.40, H_LOW * 0.5), mat=M["wall_int"])
    # Ambang pintu utama kayu
    make_box("Door_Threshold", (1.30, 0.20, 0.03), (0.25, -2.40, 0.015), mat=M["wood_walnut"])
    # Kanan (Kamar Mandi/Cuci): X: +2.00..+4.70 (len 2.70)
    wall("Wall_Front_BathLow", (2.70, T, H_LOW), (3.35, -2.40, H_LOW * 0.5), mat=M["wall_int"])

    # --- PARTISI DALAM (DIRANCANG ANTI-HALANGI OBJEK) ---
    # 1. Partisi Kamar 1 / Ruang Utama (X = -1.50, Y: +1.60..+4.10 -> bukaan pintu di Y: +0.65..+1.60)
    wall("Part_Bed1_Main", (0.14, 2.50, 2.45), (-1.50, 2.85, 1.225), mat=M["wall_int"])
    # Partisi rendah di sisi kiri Ruang Utama untuk sandaran konsol TV (Y: -1.4..+0.65, tinggi 1.25m)
    wall("Part_Main_Kitchen", (0.14, 2.05, 1.20), (-1.50, -0.375, 0.60), mat=M["wall_int"])
    # Panel aksen slat kayu di belakang TV (sisi +X dari partisi ini)
    for i in range(9):
        make_box(f"TV_Slat_{i}", (0.025, 0.07, 1.08), (-1.41, -1.15 + i * 0.18, 0.58), mat=M["wood_walnut"])

    # 2. Partisi Dapur / Kamar 1 (Y = +0.65, X: -4.70..-1.50) -> tinggi 1.50m (backsplash dapur, tak tutup Kamar 1!)
    wall("Part_Kitchen_Bed1", (3.20, 0.14, 1.50), (-3.10, 0.65, 0.75), mat=M["wall_int"])

    # 3. Partisi Ruang Utama / Kamar 2 (X = +2.00, Y: +1.55..+4.10 -> bukaan pintu di Y: +0.55..+1.55)
    wall("Part_Main_Bed2", (0.14, 2.55, 2.45), (2.00, 2.825, 1.225), mat=M["wall_int"])

    # 4. Partisi Kamar Mandi / Kamar 2 (Y = +0.55, X: +2.00..+4.70)
    # Bagian kiri (X: +2.00..+3.25) setinggi 2.35m untuk tempat Water Heater; bagian kanan (X: +3.25..+4.70)
    # dipotong rendah 1.15m agar Setup PC WFH & Kamar 2 100% TERLIHAT dari kamera isometrik!
    wall("Part_Bath_Bed2_WH", (1.28, 0.14, 2.35), (2.64, 0.55, 1.175), mat=M["wall_int"])
    wall("Part_Bath_Bed2_Low", (1.42, 0.14, 1.05), (3.99, 0.55, 0.525), mat=M["wall_int"])

    # 5. Partisi Ruang Utama / Kamar Mandi (X = +2.00, Y: -2.40..+0.55) -> setengah tinggi 1.10m agar Mesin Cuci & Pompa kelihatan!
    wall("Part_Main_Bath", (0.14, 2.95, 1.10), (2.00, -0.925, 0.55), mat=M["wall_int"])

    # --- PILAR TERAS DEPAN UNTUK PANEL METERAN TOKEN PLN & MCB ---
    # Diletakkan di Front-Left Exterior (X = -3.35, Y = -3.45), diputar serong menghadap kamera isometrik!
    pillar_rot = (0, 0, math.radians(-26))
    make_box("Terrace_Pillar_Stone", (0.86, 0.30, 2.15), (-3.35, -3.45, 1.075),
             rot=pillar_rot, mat=M["wall_stone"], bevel=0.015)
    make_box("Terrace_Pillar_Cap", (0.92, 0.36, 0.07), (-3.35, -3.45, 2.18),
             rot=pillar_rot, mat=M["wall_cut"], bevel=0.01)


# ==============================================================================
# 2. FURNITUR & DEKORASI MEWAH (STATIC BAKED)
# ==============================================================================
def make_plant(name, loc, scale=1.0, M=None):
    lx, ly, lz = loc
    make_cyl(f"{name}_Pot", 0.18 * scale, 0.34 * scale, (lx, ly, lz + 0.17 * scale), verts=16, mat=M["pot_terra"], bevel=0.01)
    for i in range(6):
        ang = i * (math.pi * 2 / 6)
        dx = math.cos(ang) * 0.12 * scale
        dy = math.sin(ang) * 0.12 * scale
        make_sphere(
            f"{name}_Leaf_{i}", 0.13 * scale,
            (lx + dx, ly + dy, lz + 0.44 * scale + (i % 2) * 0.08 * scale),
            scale=(1.2, 0.7, 0.35), segs=10, rings=6, mat=M["plant_leaf"]
        )


def build_furniture(M):
    # --- A. RUANG UTAMA (Sofa L, Karpet, Coffee Table, Konsol TV) ---
    make_box("Main_Rug", (2.30, 2.50, 0.015), (0.35, 0.35, 0.008), mat=M["rug_cream"], bevel=0.005)
    # Sofa L menghadap ke TV (di X = -1.15)
    make_box("Sofa_Base", (0.85, 2.25, 0.28), (1.15, 0.45, 0.20), mat=M["sofa_beige"], bevel=0.04)
    make_box("Sofa_Chaise", (0.75, 0.85, 0.28), (0.45, 1.15, 0.20), mat=M["sofa_beige"], bevel=0.04)
    make_box("Sofa_Back", (0.24, 2.25, 0.62), (1.48, 0.45, 0.56), mat=M["sofa_beige"], bevel=0.05)
    make_box("Sofa_ArmR", (0.85, 0.18, 0.45), (1.15, -0.62, 0.42), mat=M["sofa_beige"], bevel=0.04)
    # Bantal sofa aksen
    make_box("Sofa_Pillow1", (0.16, 0.42, 0.36), (1.28, 0.95, 0.54), rot=(0, -0.2, 0.1), mat=M["cushion_terracotta"], bevel=0.05)
    make_box("Sofa_Pillow2", (0.16, 0.42, 0.36), (1.28, 0.25, 0.54), rot=(0, -0.2, -0.08), mat=M["cushion_sage"], bevel=0.05)
    make_box("Sofa_Pillow3", (0.16, 0.38, 0.34), (1.28, -0.30, 0.53), rot=(0, -0.2, 0.12), mat=M["cushion_terracotta"], bevel=0.05)

    # Coffee Table marmer modern
    make_cyl("CoffeeTable_Top", 0.48, 0.04, (0.20, 0.15, 0.38), verts=28, mat=M["marble_white"], bevel=0.01)
    for ang in [0, 2.09, 4.18]:
        make_cyl(f"CoffeeTable_Leg_{int(ang)}", 0.025, 0.36,
                 (0.20 + math.cos(ang) * 0.30, 0.15 + math.sin(ang) * 0.30, 0.18), verts=10, mat=M["wood_walnut"])

    # Konsol TV kayu walnut di dinding partisi kiri Ruang Utama (menghadap +X / serong kamera)
    make_box("TV_Console_Body", (0.44, 1.75, 0.46), (-1.16, -0.45, 0.31), mat=M["wood_walnut"], bevel=0.015)
    make_box("TV_Console_Top", (0.48, 1.80, 0.035), (-1.16, -0.45, 0.555), mat=M["marble_white"], bevel=0.008)
    for dy in [-0.72, 0.72]:
        make_cyl(f"TV_ConLeg_{dy:.1f}", 0.022, 0.09, (-1.16, -0.45 + dy, 0.045), verts=8, mat=M["frame_black"])

    # Tanaman hias pojok ruang utama
    make_plant("Plant_Main", (-1.05, 3.45, 0.0), scale=1.25, M=M)
    make_plant("Plant_Terrace1", (-4.25, -3.55, 0.0), scale=1.1, M=M)
    make_plant("Plant_Terrace2", (1.55, -3.55, 0.0), scale=1.0, M=M)

    # Bangku teras kayu
    make_box("Terrace_Bench_Seat", (1.15, 0.42, 0.06), (-0.85, -3.50, 0.42), mat=M["wood_oak"], bevel=0.01)
    make_box("Terrace_Bench_L", (0.06, 0.38, 0.40), (-1.35, -3.50, 0.20), mat=M["frame_black"])
    make_box("Terrace_Bench_R", (0.06, 0.38, 0.40), (-0.35, -3.50, 0.20), mat=M["frame_black"])

    # --- B. KAMAR TIDUR 1 / KAMAR UTAMA (Kiri Belakang) ---
    # Kasur Queen di X=-3.25, Y=+2.85
    make_box("Bed1_Frame", (1.76, 2.08, 0.26), (-3.25, 2.85, 0.16), mat=M["wood_oak"], bevel=0.02)
    make_box("Bed1_Headboard", (1.84, 0.12, 1.05), (-3.25, 3.92, 0.62), mat=M["wood_walnut"], bevel=0.02)
    make_box("Bed1_Mattress", (1.66, 1.98, 0.24), (-3.25, 2.85, 0.38), mat=M["bed_sheet"], bevel=0.05)
    make_box("Bed1_Blanket", (1.70, 1.22, 0.26), (-3.25, 2.42, 0.39), mat=M["bed_blanket1"], bevel=0.06)
    make_box("Bed1_PillowL", (0.64, 0.42, 0.15), (-3.62, 3.55, 0.56), mat=M["bed_sheet"], bevel=0.05)
    make_box("Bed1_PillowR", (0.64, 0.42, 0.15), (-2.88, 3.55, 0.56), mat=M["bed_sheet"], bevel=0.05)
    # Nakas kiri
    make_box("Bed1_Nightstand", (0.46, 0.44, 0.48), (-4.32, 3.65, 0.24), mat=M["wood_oak"], bevel=0.015)
    # Lemari pakaian minimalis di dinding kiri bawah
    make_box("Bed1_Wardrobe", (0.55, 1.25, 2.05), (-4.32, 1.50, 1.025), mat=M["wood_oak"], bevel=0.015)
    # Meja Setrika (Ironing Board) di X=-2.15, Y=+1.35
    make_box("IronBoard_Top", (0.40, 1.05, 0.045), (-2.15, 1.35, 0.82), mat=M["sofa_beige"], bevel=0.015)
    make_cyl("IronBoard_Leg1", 0.016, 0.90, (-2.15, 1.35, 0.41), rot=(0.38, 0, 0), verts=8, mat=M["frame_black"])
    make_cyl("IronBoard_Leg2", 0.016, 0.90, (-2.15, 1.35, 0.41), rot=(-0.38, 0, 0), verts=8, mat=M["frame_black"])

    # --- C. KAMAR TIDUR 2 / KAMAR WFH (Kanan Belakang) ---
    # Kasur Single di sisi kanan X=+3.90, Y=+2.75
    make_box("Bed2_Frame", (1.16, 1.98, 0.24), (3.90, 2.75, 0.14), mat=M["wood_oak"], bevel=0.02)
    make_box("Bed2_Headboard", (1.22, 0.10, 0.95), (3.90, 3.88, 0.55), mat=M["wood_walnut"], bevel=0.02)
    make_box("Bed2_Mattress", (1.08, 1.90, 0.22), (3.90, 2.75, 0.35), mat=M["bed_sheet"], bevel=0.04)
    make_box("Bed2_Blanket", (1.12, 1.15, 0.24), (3.90, 2.35, 0.36), mat=M["bed_blanket2"], bevel=0.05)
    make_box("Bed2_Pillow", (0.65, 0.38, 0.14), (3.90, 3.45, 0.52), mat=M["bed_sheet"], bevel=0.04)
    # Meja Kerja WFH (diletakkan di X=+3.20, Y=+1.65 menghadap kamera agar 100% terbuka!)
    desk_rot = (0, 0, math.radians(-26))
    make_box("WFH_Desk_Top", (0.68, 1.32, 0.045), (3.15, 1.55, 0.74), rot=desk_rot, mat=M["wood_walnut"], bevel=0.012)
    make_box("WFH_Desk_Leg1", (0.60, 0.05, 0.72), (2.88, 0.98, 0.36), rot=desk_rot, mat=M["frame_black"])
    make_box("WFH_Desk_Leg2", (0.60, 0.05, 0.72), (3.42, 2.12, 0.36), rot=desk_rot, mat=M["frame_black"])
    # Kursi kerja ergonomis
    make_box("WFH_Chair_Seat", (0.46, 0.46, 0.08), (3.78, 1.25, 0.46), rot=desk_rot, mat=M["app_dark_gray"], bevel=0.025)
    make_box("WFH_Chair_Back", (0.08, 0.44, 0.52), (3.96, 1.16, 0.75), rot=desk_rot, mat=M["app_dark_gray"], bevel=0.025)
    make_cyl("WFH_Chair_Stem", 0.03, 0.42, (3.78, 1.25, 0.22), verts=14, mat=M["chrome"])
    make_cyl("WFH_Chair_Base", 0.26, 0.04, (3.78, 1.25, 0.04), verts=18, mat=M["frame_black"])
    # Karpet Kamar 1 & Kamar 2 + Cermin bundar Kamar Mandi + Lukisan Dinding Ruang Utama
    make_box("Bed1_Rug", (1.90, 1.35, 0.015), (-3.25, 1.75, 0.008), mat=M["rug_cream"], bevel=0.005)
    make_box("Bed2_Rug", (1.60, 1.30, 0.015), (3.45, 2.15, 0.008), mat=M["rug_cream"], bevel=0.005)
    make_cyl("Bath_Mirror", 0.26, 0.025, (2.10, -1.35, 1.32), rot=(0, math.radians(90), 0), verts=32, mat=M["chrome"], bevel=0.006)
    make_box("Main_ArtFrame", (0.78, 0.035, 0.56), (-0.70, 4.00, 1.55), mat=M["wood_walnut"], bevel=0.008)
    make_box("Main_ArtCanvas", (0.68, 0.025, 0.46), (-0.70, 3.98, 1.55), mat=M["cushion_terracotta"])
    make_plant("Plant_YardR", (4.35, -3.45, 0.0), scale=1.15, M=M)

    # --- D. DAPUR & RUANG MAKAN (Kiri Tengah) ---
    # Kitchen set modern di sepanjang partisi belakang dapur (Y = +0.25, X: -3.45..-1.65)
    make_box("Kitchen_Cab_Body", (1.95, 0.62, 0.84), (-2.55, 0.24, 0.42), mat=M["cabinet_sage"], bevel=0.012)
    make_box("Kitchen_CounterTop", (2.00, 0.66, 0.045), (-2.55, 0.24, 0.86), mat=M["marble_white"], bevel=0.008)
    # Sink stainless mini di ujung kiri meja dapur
    make_box("Kitchen_Sink", (0.42, 0.36, 0.04), (-3.25, 0.24, 0.88), mat=M["chrome"], bevel=0.008)
    # Meja makan mini / island di tengah-depan dapur (tidak menghalangi Kulkas!)
    make_box("Dining_Table_Top", (0.95, 0.62, 0.045), (-3.15, -1.70, 0.74), mat=M["wood_oak"], bevel=0.012)
    for dx in [-0.40, 0.40]:
        for dy in [-0.24, 0.24]:
            make_cyl(f"Dining_Leg_{dx:.1f}_{dy:.1f}", 0.02, 0.72, (-3.15 + dx, -1.70 + dy, 0.36), verts=8, mat=M["frame_black"])
    # 2 bangku makan minimalis
    for dx in [-0.24, 0.24]:
        make_cyl(f"Dining_Stool_{dx:.1f}", 0.16, 0.05, (-3.15 + dx, -1.18, 0.46), verts=14, mat=M["wood_walnut"], bevel=0.01)
        make_cyl(f"Dining_StoolLeg_{dx:.1f}", 0.02, 0.44, (-3.15 + dx, -1.18, 0.22), verts=8, mat=M["frame_black"])

    # --- E. KAMAR MANDI & AREA CUCI (Kanan Tengah) ---
    # Kloset duduk modern di X=+2.45, Y=-0.10
    make_box("Toilet_Tank", (0.38, 0.18, 0.46), (2.45, 0.32, 0.64), mat=M["ceramic_white"], bevel=0.03)
    make_cyl("Toilet_Bowl", 0.20, 0.38, (2.45, 0.04, 0.21), verts=18, mat=M["ceramic_white"], bevel=0.03)
    # Wastafel modern di X=+2.42, Y=-1.35
    make_box("Sink_Cab", (0.46, 0.56, 0.72), (2.35, -1.35, 0.36), mat=M["wood_oak"], bevel=0.012)
    make_box("Sink_Top", (0.48, 0.58, 0.06), (2.35, -1.35, 0.75), mat=M["ceramic_white"], bevel=0.015)
    # Partisi kaca shower tipis di X=+3.20, Y=+0.05
    make_box("Shower_Glass", (0.025, 0.85, 1.90), (3.15, 0.05, 0.95), mat=M["glass_win"])
    make_cyl("Shower_Pipe", 0.016, 1.60, (2.85, 0.44, 1.35), verts=10, mat=M["chrome"])
    make_cyl("Shower_Head", 0.09, 0.025, (2.85, 0.28, 2.10), rot=(0.25, 0, 0), verts=14, mat=M["chrome"])


# ==============================================================================
# 3. 18 ALAT LISTRIK INTERAKTIF (EXACT MESH NAMES & PIVOTS)
# ==============================================================================
def build_ac_unit(prefix, loc, scale_factor, disp_mat, M):
    """Membangun unit AC Split dengan child FLAP (engsel presisi) & DISPLAY."""
    lx, ly, lz = loc
    w = 0.88 * scale_factor
    d = 0.23 * scale_factor
    h = 0.28 * scale_factor

    # Bodi utama
    body_parts = [
        make_box(f"{prefix}_Main", (w, d, h), (lx, ly, lz), mat=M["app_white_gloss"], bevel=0.025, col="Interactive", static=False),
        make_box(f"{prefix}_VentRecess", (w * 0.86, 0.06, 0.055 * scale_factor),
                 (lx, ly - d * 0.42, lz - h * 0.32), mat=M["app_dark_gray"], col="Interactive", static=False),
        make_box(f"{prefix}_Trim", (w * 0.96, 0.02, 0.018),
                 (lx, ly - d * 0.50, lz + h * 0.14), mat=M["chrome"], col="Interactive", static=False),
    ]
    ac_body = join_parts(body_parts, prefix, loc=(lx, ly, lz), col="Interactive", static=False)

    # Child 1: FLAP (pivot tepat di garis engsel atas mulut AC agar rotasi X membuka mulus!)
    flap_w = w * 0.84
    flap_d = 0.055 * scale_factor
    flap_h = 0.012
    hinge_pos = (0.0, -d * 0.46, -h * 0.36)
    flap = make_box(
        f"{prefix}_FLAP", (flap_w, flap_d, flap_h),
        (0.0, -flap_d * 0.4, 0.0),
        mat=M["app_white_gloss"], bevel=0.003, col="Interactive", static=False
    )
    # Geser origin ke engsel
    bpy.ops.object.select_all(action='DESELECT')
    flap.select_set(True)
    bpy.context.view_layer.objects.active = flap
    old_c = bpy.context.scene.cursor.location.copy()
    bpy.context.scene.cursor.location = Vector((0.0, 0.0, 0.0))
    bpy.ops.object.origin_set(type='ORIGIN_CURSOR')
    bpy.context.scene.cursor.location = old_c
    flap.parent = ac_body
    flap.location = Vector(hinge_pos)

    # Child 2: DISPLAY (panel LED suhu terang di muka kanan AC)
    disp = make_box(
        f"{prefix}_DISPLAY", (0.14 * scale_factor, 0.015, 0.055 * scale_factor),
        (w * 0.26, -d * 0.505, 0.01),
        mat=disp_mat, col="Interactive", static=False, parent=ac_body
    )
    return ac_body


def build_appliances(M):
    # ------------------------------------------------------------------
    # 1-3. TIGA UNIT AC SPLIT (Dinding Belakang Y=+3.90, menghadap -Y)
    # ------------------------------------------------------------------
    build_ac_unit("APP_AC_UTAMA", (0.25, 3.88, 2.38), 1.20, M["em_ac_utama"], M)
    build_ac_unit("APP_AC_KAMAR1", (-3.15, 3.88, 2.35), 1.00, M["em_ac_k1"], M)
    build_ac_unit("APP_AC_KAMAR2", (3.35, 3.88, 2.35), 1.00, M["em_ac_k2"], M)

    # ------------------------------------------------------------------
    # 4. TV LED 43" (Di atas konsol kayu Ruang Utama, menghadap serong ke kamera!)
    # ------------------------------------------------------------------
    tv_loc = (-1.12, -0.35, 0.96)
    tv_rot = (0, 0, math.radians(-18))  # menghadap (+X, -Y) serong ke kamera!
    tv_parts = [
        make_box("TV_Bezel", (0.055, 1.04, 0.62), (0, 0, 0), mat=M["app_black_gloss"], bevel=0.008, col="Interactive", static=False),
        make_box("TV_StandNeck", (0.06, 0.14, 0.14), (0, 0, -0.34), mat=M["app_dark_gray"], col="Interactive", static=False),
        make_box("TV_StandBase", (0.24, 0.42, 0.022), (0, 0, -0.40), mat=M["app_dark_gray"], bevel=0.005, col="Interactive", static=False),
    ]
    tv = join_parts(tv_parts, "APP_TV", loc=(0, 0, 0), col="Interactive", static=False)
    tv.location = Vector(tv_loc)
    tv.rotation_euler = Euler(tv_rot, 'XYZ')

    # Layar TV terpisah menghadap +X lokal
    make_plane(
        "APP_TV_SCREEN", 0.98, 0.56,
        (0.030, 0.0, 0.0), rot=(math.radians(90), 0, math.radians(90)),
        mat=M["em_tv"], col="Interactive", static=False, parent=tv
    )

    # ------------------------------------------------------------------
    # 5. WI-FI ROUTER 4 ANTENA (Di atas rak konsol TV)
    # ------------------------------------------------------------------
    rt_loc = (-1.12, -1.16, 0.60)
    rt_parts = [
        make_box("RT_Body", (0.16, 0.24, 0.042), (0, 0, 0), mat=M["app_black_gloss"], bevel=0.008, col="Interactive", static=False),
    ]
    for dy in [-0.10, -0.04, 0.04, 0.10]:
        rt_parts.append(make_cyl(f"RT_Ant_{dy:.2f}", 0.007, 0.20, (-0.06, dy, 0.10), rot=(0, -0.15, 0), verts=8, mat=M["app_dark_gray"], col="Interactive", static=False))
    router = join_parts(rt_parts, "APP_ROUTER", loc=(0, 0, 0), col="Interactive", static=False)
    router.location = Vector(rt_loc)
    router.rotation_euler = Euler((0, 0, math.radians(-18)), 'XYZ')
    make_box("APP_ROUTER_LEDS", (0.012, 0.16, 0.014), (0.080, 0.0, 0.005), mat=M["em_router"], col="Interactive", static=False, parent=router)

    # ------------------------------------------------------------------
    # 6. KIPAS ANGIN BERDIRI (Sudut depan-kanan Ruang Utama)
    # ------------------------------------------------------------------
    fan_loc = (1.35, -1.55, 0.0)
    fan_parts = [
        make_cyl("Fan_Base", 0.21, 0.045, (0, 0, 0.022), verts=20, mat=M["app_white_gloss"], bevel=0.008, col="Interactive", static=False),
        make_cyl("Fan_Pole", 0.020, 0.96, (0, 0, 0.50), verts=12, mat=M["chrome"], col="Interactive", static=False),
        make_box("Fan_Panel", (0.05, 0.08, 0.12), (0.02, -0.02, 0.52), mat=M["app_dark_gray"], bevel=0.008, col="Interactive", static=False),
    ]
    fan = join_parts(fan_parts, "APP_KIPAS", loc=(0, 0, 0), col="Interactive", static=False)
    fan.location = Vector(fan_loc)
    fan.rotation_euler = Euler((0, 0, math.radians(-35)), 'XYZ')

    # Kepala kipas (geleng kiri-kanan di sumbu Z)
    head_parts = [
        make_cyl("Fan_Motor", 0.065, 0.16, (0, 0.04, 0), rot=(math.radians(90), 0, 0), verts=16, mat=M["app_white_gloss"], col="Interactive", static=False),
        make_cyl("Fan_CageRing", 0.23, 0.05, (0, -0.06, 0), rot=(math.radians(90), 0, 0), verts=24, mat=M["app_dark_gray"], col="Interactive", static=False),
    ]
    # Jari-jari cage ringan (6 batang)
    for i in range(6):
        ang = i * (math.pi / 3)
        head_parts.append(make_box(f"Fan_Wire_{i}", (0.44, 0.008, 0.008), (0, -0.085, 0), rot=(0, ang, 0), mat=M["chrome"], col="Interactive", static=False))
    fan_head = join_parts(head_parts, "APP_KIPAS_HEAD", loc=(0, 0, 0), col="Interactive", static=False)
    fan_head.parent = fan
    fan_head.location = Vector((0.0, 0.0, 1.02))

    # Baling-baling (child dari APP_KIPAS_HEAD, berputar di sumbu Y lokal!)
    blade_parts = [
        make_cyl("Fan_Hub", 0.045, 0.05, (0, 0, 0), rot=(math.radians(90), 0, 0), verts=14, mat=M["app_mcb_blue"], col="Interactive", static=False),
    ]
    for i in range(4):
        ang = i * (math.pi / 2)
        bx = math.cos(ang) * 0.11
        bz = math.sin(ang) * 0.11
        blade_parts.append(make_box(
            f"Fan_Blade_{i}", (0.16, 0.012, 0.065), (bx, 0, bz),
            rot=(0.35, -ang, 0), mat=M["app_mcb_blue"], bevel=0.004, col="Interactive", static=False
        ))
    fan_blades = join_parts(blade_parts, "APP_KIPAS_BLADES", loc=(0, 0, 0), col="Interactive", static=False)
    fan_blades.parent = fan_head
    fan_blades.location = Vector((0.0, -0.055, 0.0))

    # ------------------------------------------------------------------
    # 7. LAMPU UTAMA & TERAS (Pendant Modern di Ruang Utama + Wall Lamp di Pilar Teras)
    # ------------------------------------------------------------------
    lamp_u_parts = [
        make_cyl("LampU_Ring", 0.30, 0.055, (0.25, 0.45, 2.55), verts=32, mat=M["frame_black"], col="Interactive", static=False),
        make_sphere("LampU_Bulb", 0.14, (0.25, 0.45, 2.50), scale=(1.45, 1.45, 0.50), segs=24, rings=14, mat=M["em_lamp_utama"], col="Interactive", static=False),
        # Wall sconce teras menempel rapi di puncak pilar teras (TIDAK melayang di dapur!)
        make_box("LampTeras_Bracket", (0.14, 0.06, 0.16), (-3.28, -3.60, 2.02), rot=(0, 0, math.radians(26)), mat=M["frame_black"], bevel=0.008, col="Interactive", static=False),
        make_box("LampTeras_Bulb", (0.11, 0.08, 0.12), (-3.25, -3.65, 2.02), rot=(0, 0, math.radians(26)), mat=M["em_lamp_utama"], bevel=0.015, col="Interactive", static=False),
    ]
    join_parts(lamp_u_parts, "APP_LAMPU_UTAMA", loc=(0.25, 0.45, 2.52), col="Interactive", static=False)

    # ------------------------------------------------------------------
    # 8. SETRIKA LISTRIK (Di atas meja setrika Kamar 1)
    # ------------------------------------------------------------------
    ir_loc = (-2.15, 1.25, 0.86)
    ir_parts = [
        make_box("Iron_Sole", (0.12, 0.25, 0.025), (0, 0, 0), mat=M["chrome"], bevel=0.008, col="Interactive", static=False),
        make_box("Iron_Body", (0.11, 0.21, 0.075), (0, 0.01, 0.048), mat=M["app_iron_red"], bevel=0.02, col="Interactive", static=False),
        make_box("Iron_Handle", (0.04, 0.16, 0.032), (0, 0.02, 0.115), mat=M["app_white_gloss"], bevel=0.01, col="Interactive", static=False),
    ]
    iron = join_parts(ir_parts, "APP_SETRIKA", loc=(0, 0, 0), col="Interactive", static=False)
    iron.location = Vector(ir_loc)
    iron.rotation_euler = Euler((0, 0, math.radians(-20)), 'XYZ')
    make_box("APP_SETRIKA_GLOW", (0.13, 0.26, 0.018), (0, 0, -0.008), mat=M["em_iron"], col="Interactive", static=False, parent=iron)

    # ------------------------------------------------------------------
    # 9. LAMPU KAMAR 1 (Lampu Nakas Hangat)
    # ------------------------------------------------------------------
    lk1_parts = [
        make_cyl("LK1_Base", 0.08, 0.22, (-4.32, 3.65, 0.59), verts=14, mat=M["wood_walnut"], col="Interactive", static=False),
        make_cyl("LK1_Shade", 0.14, 0.20, (-4.32, 3.65, 0.78), verts=16, mat=M["em_lamp_k1"], col="Interactive", static=False),
    ]
    join_parts(lk1_parts, "APP_LAMPU_KAMAR1", loc=(-4.32, 3.65, 0.75), col="Interactive", static=False)

    # ------------------------------------------------------------------
    # 10. SETUP PC WFH + MONITOR ULTRAWIDE + RGB DESK (Kamar 2)
    # ------------------------------------------------------------------
    pc_loc = (3.15, 1.55, 0.76)
    pc_rot = (0, 0, math.radians(-26))
    pc_parts = [
        # Monitor frame
        make_box("PC_MonBezel", (0.045, 0.78, 0.38), (-0.12, 0.0, 0.34), mat=M["app_black_gloss"], bevel=0.008, col="Interactive", static=False),
        make_box("PC_MonStand", (0.05, 0.08, 0.18), (-0.14, 0.0, 0.10), mat=M["app_dark_gray"], col="Interactive", static=False),
        make_box("PC_MonBase", (0.18, 0.28, 0.018), (-0.12, 0.0, 0.01), mat=M["app_dark_gray"], col="Interactive", static=False),
        # PC Tower di samping kanan meja
        make_box("PC_Tower", (0.42, 0.21, 0.44), (-0.05, -0.52, 0.22), mat=M["app_black_gloss"], bevel=0.012, col="Interactive", static=False),
        # Keyboard & Mouse
        make_box("PC_Keyboard", (0.14, 0.38, 0.018), (0.14, 0.02, 0.012), mat=M["app_dark_gray"], bevel=0.004, col="Interactive", static=False),
        make_box("PC_Mouse", (0.09, 0.06, 0.024), (0.14, -0.26, 0.015), mat=M["app_dark_gray"], bevel=0.008, col="Interactive", static=False),
    ]
    pc = join_parts(pc_parts, "APP_PC_WFH", loc=(0, 0, 0), col="Interactive", static=False)
    pc.location = Vector(pc_loc)
    pc.rotation_euler = Euler(pc_rot, 'XYZ')

    # Layar monitor menghadap +X lokal (serong ke kamera!)
    make_plane(
        "APP_PC_SCREEN", 0.74, 0.34,
        (-0.095, 0.0, 0.34), rot=(math.radians(90), 0, math.radians(90)),
        mat=M["em_pc_screen"], col="Interactive", static=False, parent=pc
    )
    # Strip RGB belakang meja & casing PC
    make_box("APP_PC_RGB", (0.025, 1.28, 0.032), (-0.33, 0.0, -0.02), mat=M["em_pc_rgb"], col="Interactive", static=False, parent=pc)

    # ------------------------------------------------------------------
    # 11. LAMPU KAMAR 2 (Lampu Meja Kerja & Dinding)
    # ------------------------------------------------------------------
    lk2_parts = [
        make_cyl("LK2_Base", 0.08, 0.04, (4.35, 3.65, 0.90), verts=12, mat=M["frame_black"], col="Interactive", static=False),
        make_sphere("LK2_Globe", 0.13, (4.35, 3.65, 1.12), segs=14, rings=10, mat=M["em_lamp_k2"], col="Interactive", static=False),
    ]
    join_parts(lk2_parts, "APP_LAMPU_KAMAR2", loc=(4.35, 3.65, 1.10), col="Interactive", static=False)

    # ------------------------------------------------------------------
    # 12. KULKAS 2 PINTU MODERN (KRITIS! Dapur, hadap serong 45 deg ke kamera!)
    # ------------------------------------------------------------------
    fk_loc = (-4.05, -0.55, 0.0)
    fk_rot = (0, 0, math.radians(36))  # Sisi depan (-Y lokal) menghadap (+X, -Y) langsung ke kamera!
    # Bodi utama dengan rongga atas terbuka di sisi -Y lokal untuk pintu atas!
    fk_parts = [
        # Bagian belakang & samping bodi kulkas
        make_box("Kulkas_Back", (0.78, 0.56, 1.84), (0, 0.08, 0.92), mat=M["app_silver_dark"], bevel=0.015, col="Interactive", static=False),
        # Sisi kiri & kanan rongga atas
        make_box("Kulkas_WallL", (0.06, 0.16, 1.02), (-0.36, -0.24, 1.32), mat=M["app_silver_dark"], col="Interactive", static=False),
        make_box("Kulkas_WallR", (0.06, 0.16, 1.02), (0.36, -0.24, 1.32), mat=M["app_silver_dark"], col="Interactive", static=False),
        make_box("Kulkas_TopCap", (0.78, 0.18, 0.06), (0.0, -0.24, 1.81), mat=M["app_silver_dark"], col="Interactive", static=False),
        # Rak dalam terlihat saat pintu terbuka
        make_box("Kulkas_Shelf1", (0.64, 0.16, 0.015), (0.0, -0.22, 1.48), mat=M["glass_win"], col="Interactive", static=False),
        make_box("Kulkas_Shelf2", (0.64, 0.16, 0.015), (0.0, -0.22, 1.18), mat=M["glass_win"], col="Interactive", static=False),
        # Pintu Bawah (Freezer / Chiller bawah)
        make_box("Kulkas_DoorBot", (0.76, 0.075, 0.78), (0.0, -0.34, 0.41), mat=M["app_stainless"], bevel=0.018, col="Interactive", static=False),
        make_box("Kulkas_HandleBot", (0.028, 0.035, 0.36), (-0.31, -0.39, 0.54), mat=M["chrome"], bevel=0.006, col="Interactive", static=False),
    ]
    kulkas = join_parts(fk_parts, "APP_KULKAS", loc=(0, 0, 0), col="Interactive", static=False)
    kulkas.location = Vector(fk_loc)
    kulkas.rotation_euler = Euler(fk_rot, 'XYZ')

    # Panel lampu interior kulkas (terlihat terang menyala saat pintu terbuka!)
    make_box(
        "APP_KULKAS_INNER_LIGHT", (0.58, 0.03, 0.78),
        (0.0, -0.20, 1.32), mat=M["em_kulkas_inner"], col="Interactive", static=False, parent=kulkas
    )

    # Pintu Atas Kulkas (APP_KULKAS_DOOR_TOP) dengan pivot engsel di tepi kanan (+X = +0.38, -Y = -0.34)
    # sehingga rotasi Z positif (+25 deg) membuka pintu ke arah kamera & menampakkan interior!
    door_parts = [
        make_box("Kulkas_DoorTop_Slab", (0.76, 0.075, 0.98), (-0.38, 0.0, 0.0), mat=M["app_stainless"], bevel=0.018, col="Interactive", static=False),
        make_box("Kulkas_HandleTop", (0.028, 0.035, 0.46), (-0.69, -0.05, -0.10), mat=M["chrome"], bevel=0.006, col="Interactive", static=False),
    ]
    door_top = join_parts(door_parts, "APP_KULKAS_DOOR_TOP", loc=(0, 0, 0), col="Interactive", static=False)
    door_top.parent = kulkas
    door_top.location = Vector((0.38, -0.34, 1.33))

    # Display suhu digital biru es terang (4°C) menempel di muka pintu atas
    make_box(
        "APP_KULKAS_DISPLAY", (0.18, 0.016, 0.14),
        (-0.38, -0.042, 0.14), mat=M["em_kulkas_disp"], bevel=0.004,
        col="Interactive", static=False, parent=door_top
    )

    # ------------------------------------------------------------------
    # 13. MAGIC COM / RICE COOKER (Di atas meja dapur)
    # ------------------------------------------------------------------
    mc_loc = (-2.75, 0.24, 0.885)
    mc_parts = [
        make_cyl("MC_Body", 0.145, 0.23, (0, 0, 0.115), verts=20, mat=M["app_white_gloss"], bevel=0.015, col="Interactive", static=False),
        make_cyl("MC_Lid", 0.142, 0.05, (0, 0, 0.245), verts=20, mat=M["app_silver_dark"], bevel=0.012, col="Interactive", static=False),
        make_box("MC_Panel", (0.10, 0.03, 0.075), (0, -0.14, 0.10), mat=M["app_dark_gray"], bevel=0.005, col="Interactive", static=False),
    ]
    mc = join_parts(mc_parts, "APP_MAGIC_COM", loc=(0, 0, 0), col="Interactive", static=False)
    mc.location = Vector(mc_loc)
    make_box("APP_MAGIC_COM_LED", (0.045, 0.015, 0.022), (0, -0.155, 0.11), mat=M["em_magic_led"], col="Interactive", static=False, parent=mc)
    make_cyl("APP_MAGIC_COM_STEAM_ORIGIN", 0.024, 0.018, (0, 0.03, 0.275), verts=12, mat=M["app_dark_gray"], col="Interactive", static=False, parent=mc)

    # ------------------------------------------------------------------
    # 14. MICROWAVE (Di atas meja dapur, menghadap kamera -Y)
    # ------------------------------------------------------------------
    mw_loc = (-2.05, 0.24, 0.885)
    mw_parts = [
        make_box("MW_Body", (0.50, 0.36, 0.30), (0, 0, 0.15), mat=M["app_black_gloss"], bevel=0.015, col="Interactive", static=False),
        make_box("MW_Control", (0.11, 0.02, 0.26), (0.18, -0.18, 0.15), mat=M["app_dark_gray"], bevel=0.005, col="Interactive", static=False),
        make_box("MW_Handle", (0.022, 0.03, 0.18), (0.11, -0.195, 0.15), mat=M["chrome"], bevel=0.005, col="Interactive", static=False),
    ]
    mw = join_parts(mw_parts, "APP_MICROWAVE", loc=(0, 0, 0), col="Interactive", static=False)
    mw.location = Vector(mw_loc)
    make_box("APP_MICROWAVE_GLASS", (0.31, 0.018, 0.20), (-0.06, -0.182, 0.15), mat=M["em_micro_glass"], col="Interactive", static=False, parent=mw)
    make_cyl("APP_MICROWAVE_PLATE", 0.11, 0.016, (-0.06, -0.04, 0.06), verts=16, mat=M["ceramic_white"], col="Interactive", static=False, parent=mw)

    # ------------------------------------------------------------------
    # 15. DISPENSER GALON BAWAH (Samping dapur, hadap serong kamera)
    # ------------------------------------------------------------------
    dp_loc = (-1.92, -1.65, 0.0)
    dp_parts = [
        make_box("DP_Body", (0.34, 0.34, 1.06), (0, 0, 0.53), mat=M["app_silver_dark"], bevel=0.016, col="Interactive", static=False),
        make_box("DP_Recess", (0.24, 0.10, 0.24), (0, -0.14, 0.78), mat=M["app_black_gloss"], col="Interactive", static=False),
        make_box("DP_TopBand", (0.35, 0.04, 0.12), (0, -0.165, 0.98), mat=M["app_black_gloss"], col="Interactive", static=False),
    ]
    dp = join_parts(dp_parts, "APP_DISPENSER", loc=(0, 0, 0), col="Interactive", static=False)
    dp.location = Vector(dp_loc)
    dp.rotation_euler = Euler((0, 0, math.radians(24)), 'XYZ')
    make_box("APP_DISPENSER_LED", (0.14, 0.018, 0.036), (0, -0.188, 0.98), mat=M["em_disp_led"], col="Interactive", static=False, parent=dp)

    # ------------------------------------------------------------------
    # 16. WATER HEATER LISTRIK (Dinding belakang Kamar Mandi, hadap kamera)
    # ------------------------------------------------------------------
    wh_loc = (2.82, 0.36, 1.88)
    wh_parts = [
        make_cyl("WH_Tank", 0.18, 0.52, (0, 0, 0), rot=(0, math.radians(90), 0), verts=22, mat=M["app_white_gloss"], bevel=0.02, col="Interactive", static=False),
        make_box("WH_Band", (0.18, 0.37, 0.37), (0, 0, 0), mat=M["app_dark_gray"], bevel=0.02, col="Interactive", static=False),
    ]
    wh = join_parts(wh_parts, "APP_WATER_HEATER", loc=(0, 0, 0), col="Interactive", static=False)
    wh.location = Vector(wh_loc)
    make_box("APP_WH_DISPLAY", (0.15, 0.025, 0.10), (0, -0.188, -0.02), mat=M["em_wh_disp"], bevel=0.005, col="Interactive", static=False, parent=wh)

    # ------------------------------------------------------------------
    # 17. MESIN CUCI FRONT-LOAD (Kamar Mandi/Cuci, hadap serong ke kamera!)
    # ------------------------------------------------------------------
    wm_loc = (3.58, -0.88, 0.0)
    wm_parts = [
        make_box("WM_Body", (0.62, 0.58, 0.86), (0, 0, 0.43), mat=M["app_white_gloss"], bevel=0.02, col="Interactive", static=False),
        make_box("WM_TopPanel", (0.60, 0.04, 0.14), (0, -0.285, 0.77), mat=M["app_dark_gray"], bevel=0.008, col="Interactive", static=False),
        make_cyl("WM_DoorRim", 0.225, 0.06, (0, -0.295, 0.43), rot=(math.radians(90), 0, 0), verts=24, mat=M["chrome"], bevel=0.01, col="Interactive", static=False),
    ]
    wm = join_parts(wm_parts, "APP_MESIN_CUCI", loc=(0, 0, 0), col="Interactive", static=False)
    wm.location = Vector(wm_loc)
    wm.rotation_euler = Euler((0, 0, math.radians(-26)), 'XYZ')

    # Drum bundar depan berputar di sumbu Y lokal!
    drum_parts = [
        make_cyl("WM_DrumFace", 0.185, 0.04, (0, 0, 0), rot=(math.radians(90), 0, 0), verts=22, mat=M["em_washer_drum"], col="Interactive", static=False),
        make_box("WM_DrumFin1", (0.30, 0.045, 0.032), (0, -0.01, 0), mat=M["app_white_gloss"], col="Interactive", static=False),
        make_box("WM_DrumFin2", (0.032, 0.045, 0.30), (0, -0.01, 0), mat=M["app_white_gloss"], col="Interactive", static=False),
    ]
    drum = join_parts(drum_parts, "APP_MESIN_CUCI_DRUM", loc=(0, 0, 0), col="Interactive", static=False)
    drum.parent = wm
    drum.location = Vector((0.0, -0.312, 0.43))

    # ------------------------------------------------------------------
    # 18. POMPA AIR SANYO/SHIMIZU (Sudut Utilitas Kanan-Depan)
    # ------------------------------------------------------------------
    pm_loc = (4.05, -1.92, 0.0)
    pm_parts = [
        make_box("PM_Base", (0.34, 0.26, 0.04), (0, 0, 0.02), mat=M["app_dark_gray"], col="Interactive", static=False),
        make_cyl("PM_Tank", 0.135, 0.36, (0.04, 0, 0.22), rot=(0, math.radians(90), 0), verts=18, mat=M["app_pump_green"], bevel=0.015, col="Interactive", static=False),
        make_cyl("PM_Motor", 0.095, 0.22, (-0.16, 0, 0.20), rot=(0, math.radians(90), 0), verts=14, mat=M["app_silver_dark"], col="Interactive", static=False),
        make_cyl("PM_Head", 0.085, 0.12, (0.06, 0, 0.40), verts=14, mat=M["app_pump_green"], col="Interactive", static=False),
    ]
    pm = join_parts(pm_parts, "APP_POMPA_AIR", loc=(0, 0, 0), col="Interactive", static=False)
    pm.location = Vector(pm_loc)
    pm.rotation_euler = Euler((0, 0, math.radians(-20)), 'XYZ')
    make_cyl("APP_POMPA_FLOW", 0.028, 0.48, (0.16, 0, 0.46), verts=12, mat=M["em_pompa_flow"], col="Interactive", static=False, parent=pm)
    make_box("APP_POMPA_LED", (0.042, 0.042, 0.042), (-0.08, -0.10, 0.30), mat=M["em_pompa_led"], col="Interactive", static=False, parent=pm)


# ==============================================================================
# 4. PANEL METERAN TOKEN PLN & SAKLAR MCB (DETAIL TINGGI DI PILAR TERAS)
# ==============================================================================
def build_meteran_mcb(M):
    # Posisi menempel di sisi depan (-Y lokal) pilar teras (-3.35, -3.45), rot Z = -26 deg
    pillar_rot_z = math.radians(-26)
    # Normal depan pilar (-Y lokal dirotasi -26 deg) = (-sin(-26), -cos(-26)) = (+0.438, -0.899)
    # Tunggu: rotasi matriks Z(a) * (0, -1, 0) = (sin(a), -cos(a), 0).
    # Untuk a = -26 deg: sin(-26) = -0.438, -cos(-26) = -0.899 -> menghadap ke (-X, -Y) bukan (+X, -Y)!
    # Aha! Agar menghadap ke kamera di (+X, -Y), sudut rotasi Z harus POSITIF (+26 deg)!
    # Mari koreksi rotasi pilar juga supaya menghadap kamera (+X, -Y)!
    for pname in ("Terrace_Pillar_Stone", "Terrace_Pillar_Cap"):
        pobj = bpy.data.objects.get(pname)
        if pobj:
            pobj.rotation_euler = Euler((0, 0, math.radians(26)), 'XYZ')

    ang = math.radians(26)
    nx, ny = math.sin(ang), -math.cos(ang)  # (+0.438, -0.899) -> menghadap langsung ke kamera (+X, -Y)!
    px, py = -3.35 + nx * 0.16, -3.45 + ny * 0.16
    pz = 1.48

    # Bodi utama Meteran Token PLN (lebar 0.30m, tinggi 0.44m agar sangat jelas & clickable!)
    mb_parts = [
        make_box("MB_Backplate", (0.58, 0.04, 0.54), (0.06, 0.01, 0.0), mat=M["app_dark_gray"], bevel=0.01, col="Interactive", static=False),
        make_box("MB_Casing", (0.30, 0.11, 0.44), (-0.05, -0.055, 0.0), mat=M["app_meter_body"], bevel=0.016, col="Interactive", static=False),
        make_box("MB_LcdBezel", (0.22, 0.025, 0.115), (-0.05, -0.105, 0.125), mat=M["app_dark_gray"], bevel=0.005, col="Interactive", static=False),
        make_box("MB_KeypadPlate", (0.20, 0.015, 0.18), (-0.05, -0.106, -0.055), mat=M["app_silver_dark"], bevel=0.004, col="Interactive", static=False),
        # Boks MCB di sebelah kanan meteran
        make_box("MB_McbBox", (0.14, 0.095, 0.22), (0.21, -0.048, 0.02), mat=M["app_white_gloss"], bevel=0.01, col="Interactive", static=False),
        make_box("MB_McbSlot", (0.07, 0.03, 0.10), (0.21, -0.092, 0.02), mat=M["app_dark_gray"], col="Interactive", static=False),
        # Pipa kabel conduit ke bawah
        make_cyl("MB_Cable1", 0.016, 0.45, (-0.10, -0.03, -0.42), verts=10, mat=M["frame_black"], col="Interactive", static=False),
        make_cyl("MB_Cable2", 0.016, 0.45, (0.21, -0.03, -0.30), verts=10, mat=M["frame_black"], col="Interactive", static=False),
    ]
    meter = join_parts(mb_parts, "METER_BODY", loc=(0, 0, 0), col="Interactive", static=False)
    meter.location = Vector((px, py, pz))
    meter.rotation_euler = Euler((0, 0, ang), 'XYZ')

    # METER_LCD (Plane UV 0..1 penuh menghadap -Y lokal!)
    make_plane(
        "METER_LCD", 0.195, 0.090,
        (-0.05, -0.120, 0.125), rot=(math.radians(90), 0, 0),
        mat=M["em_meter_lcd"], col="Interactive", static=False, parent=meter
    )

    # LED Impulse & Alarm
    make_sphere("METER_LED_IMPULSE", 0.011, (-0.12, -0.115, 0.055), segs=10, rings=8, mat=M["em_meter_imp"], col="Interactive", static=False, parent=meter)
    make_sphere("METER_LED_ALARM", 0.011, (0.02, -0.115, 0.055), segs=10, rings=8, mat=M["em_meter_alarm"], col="Interactive", static=False, parent=meter)

    # 12 Tombol Keypad Karet (KEY_1..9, KEY_BACK, KEY_0, KEY_ENTER)
    key_layout = [
        ("KEY_1", 0, 0, M["app_key_gray"]), ("KEY_2", 1, 0, M["app_key_gray"]), ("KEY_3", 2, 0, M["app_key_gray"]),
        ("KEY_4", 0, 1, M["app_key_gray"]), ("KEY_5", 1, 1, M["app_key_gray"]), ("KEY_6", 2, 1, M["app_key_gray"]),
        ("KEY_7", 0, 2, M["app_key_gray"]), ("KEY_8", 1, 2, M["app_key_gray"]), ("KEY_9", 2, 2, M["app_key_gray"]),
        ("KEY_BACK", 0, 3, M["app_key_red"]), ("KEY_0", 1, 3, M["app_key_gray"]), ("KEY_ENTER", 2, 3, M["app_key_green"]),
    ]
    for kname, col_i, row_i, kmat in key_layout:
        kx = -0.05 + (col_i - 1) * 0.056
        kz = 0.005 - row_i * 0.042
        make_box(kname, (0.040, 0.022, 0.030), (kx, -0.118, kz), mat=kmat, bevel=0.004,
                 col="Interactive", static=False, parent=meter)

    # MCB_LEVER dengan pivot tepat di sumbu engsel rotasi X!
    lever_parts = [
        make_box("MCB_Arm", (0.052, 0.065, 0.026), (0.0, -0.030, 0.012), mat=M["app_mcb_blue"], bevel=0.005, col="Interactive", static=False),
        make_box("MCB_Tip", (0.058, 0.024, 0.038), (0.0, -0.062, 0.018), mat=M["app_mcb_blue"], bevel=0.006, col="Interactive", static=False),
    ]
    mcb = join_parts(lever_parts, "MCB_LEVER", loc=(0, 0, 0), col="Interactive", static=False)
    mcb.parent = meter
    mcb.location = Vector((0.21, -0.095, 0.02))
    # Default ON: miring ke atas (+28 deg pada sumbu X lokal)
    mcb.rotation_euler = Euler((math.radians(28), 0, 0), 'XYZ')


# ==============================================================================
# 5. PENCAHAYAAN CYCLES (MODE ON TERANG MEWAH & MODE OFF BLACKOUT MALAM)
# ==============================================================================
def clear_lights():
    for obj in list(bpy.data.objects):
        if obj.type == 'LIGHT':
            bpy.data.objects.remove(obj, do_unlink=True)


def setup_world(scene, color, strength):
    if not scene.world:
        scene.world = bpy.data.worlds.new("World")
    world = scene.world
    world.use_nodes = True
    nt = world.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputWorld")
    bg = nt.nodes.new("ShaderNodeBackground")
    bg.inputs["Color"].default_value = (*color, 1.0)
    bg.inputs["Strength"].default_value = strength
    nt.links.new(bg.outputs["Background"], out.inputs["Surface"])


def add_area_light(name, loc, energy, size, color=(1.0, 0.94, 0.85), rot=(0, 0, 0)):
    ldata = bpy.data.lights.new(name, type='AREA')
    ldata.energy = energy
    ldata.size = size
    ldata.color = color
    lobj = bpy.data.objects.new(name, ldata)
    lobj.location = Vector(loc)
    lobj.rotation_euler = Euler(rot, 'XYZ')
    bpy.context.scene.collection.objects.link(lobj)
    return lobj


def setup_lighting_on(scene):
    clear_lights()
    # Pencahayaan terkalibrasi (NOL overexposed! Bayangan lembut & warna cat keluar jelas!)
    setup_world(scene, (0.58, 0.66, 0.78), 0.34)

    # Sun utama hangat golden-soft dari front-right-top
    sdata = bpy.data.lights.new("Sun_Main", type='SUN')
    sdata.energy = 1.85
    sdata.angle = math.radians(4.0)
    sdata.color = (1.0, 0.93, 0.82)
    sobj = bpy.data.objects.new("Sun_Main", sdata)
    sobj.rotation_euler = Euler((math.radians(46), math.radians(14), math.radians(-38)), 'XYZ')
    scene.collection.objects.link(sobj)

    # Lampu interior warm-white lembut tiap ruangan (24-40W — aksen hangat tanpa membakar lantai!)
    add_area_light("Light_MainRoom", (0.25, 0.70, 2.75), 42.0, 2.0, (1.0, 0.90, 0.74))
    add_area_light("Light_Bed1", (-3.10, 2.35, 2.65), 28.0, 1.5, (1.0, 0.88, 0.70))
    add_area_light("Light_Bed2", (3.35, 2.35, 2.65), 28.0, 1.5, (1.0, 0.90, 0.74))
    add_area_light("Light_Kitchen", (-3.10, -0.80, 2.55), 34.0, 1.6, (1.0, 0.94, 0.84))
    add_area_light("Light_Bath", (3.35, -0.85, 2.55), 28.0, 1.4, (0.94, 0.96, 1.0))
    add_area_light("Light_Terrace", (-2.60, -3.70, 2.50), 26.0, 1.8, (1.0, 0.92, 0.78))


def setup_lighting_off(scene):
    clear_lights()
    # Kondisi mati lampu malam: cahaya bulan biru atmosferik (cukup terbaca siluetnya, tidak hitam pekat!)
    setup_world(scene, (0.09, 0.15, 0.28), 0.72)

    sdata = bpy.data.lights.new("Moon_Key", type='SUN')
    sdata.energy = 1.05
    sdata.angle = math.radians(8.0)
    sdata.color = (0.45, 0.65, 1.0)
    sobj = bpy.data.objects.new("Moon_Key", sdata)
    sobj.rotation_euler = Euler((math.radians(48), math.radians(-15), math.radians(-35)), 'XYZ')
    scene.collection.objects.link(sobj)


# ==============================================================================
# 6. JOIN STATIC ARCHITECTURE, UV UNWRAP & CYCLES BAKE (ON & OFF)
# ==============================================================================
def join_and_unwrap_static():
    valid_static = [o for o in STATIC_OBJECTS if o and o.name in bpy.data.objects and o.type == 'MESH']
    bpy.ops.object.select_all(action='DESELECT')
    for o in valid_static:
        o.select_set(True)
    bpy.context.view_layer.objects.active = valid_static[0]
    bpy.ops.object.join()
    arch = bpy.context.view_layer.objects.active
    arch.name = "HOUSE_ARCHITECTURE"
    arch.data.name = "HOUSE_ARCHITECTURE_mesh"

    # Apply transforms
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)

    # Smart UV Project bersih untuk lightmap baking
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.003)
    bpy.ops.object.mode_set(mode='OBJECT')
    print(f"[Bake] Joined {len(valid_static)} static meshes -> HOUSE_ARCHITECTURE ({len(arch.data.polygons)} polys)")
    return arch


def bake_house_atlas(scene, arch_obj, image_name, output_png, samples=96):
    img = bpy.data.images.new(image_name, width=BAKE_RES, height=BAKE_RES, alpha=False)
    img.colorspace_settings.name = 'sRGB'

    # Tambahkan Image Texture node target di setiap material yang terpasang di arch_obj
    created_nodes = []
    for slot in arch_obj.material_slots:
        mat = slot.material
        if not mat or not mat.use_nodes:
            continue
        nt = mat.node_tree
        tex_node = nt.nodes.new("ShaderNodeTexImage")
        tex_node.image = img
        tex_node.select = True
        nt.nodes.active = tex_node
        created_nodes.append((nt, tex_node))

    bpy.ops.object.select_all(action='DESELECT')
    arch_obj.select_set(True)
    bpy.context.view_layer.objects.active = arch_obj

    scene.cycles.samples = samples
    scene.render.bake.use_pass_direct = True
    scene.render.bake.use_pass_indirect = True
    scene.render.bake.use_pass_diffuse = True
    scene.render.bake.use_pass_glossy = True
    if hasattr(scene.render.bake, "use_pass_ambient_occlusion"):
        scene.render.bake.use_pass_ambient_occlusion = True
    scene.render.bake.margin = 4
    scene.render.bake.use_clear = True

    print(f"[Bake] Baking {image_name} ({BAKE_RES}x{BAKE_RES}, {samples} samples)...")
    bpy.ops.object.bake(type='COMBINED')

    img.filepath_raw = output_png
    img.file_format = 'PNG'
    img.save()
    print(f"[Bake] Saved raw bake -> {output_png}")

    # Bersihkan node sementara
    for nt, node in created_nodes:
        nt.nodes.remove(node)

    return img


def convert_png_to_webp(png_path, webp_path, quality=82):
    # Coba pakai Pillow jika tersedia di Python Blender, atau fallback lewat Blender image save WEBP
    try:
        from PIL import Image
        im = Image.open(png_path).convert("RGB")
        im.save(webp_path, "WEBP", quality=quality, method=6)
        print(f"[WebP] PIL converted -> {webp_path} ({os.path.getsize(webp_path)/1024:.1f} KB)")
        return
    except Exception:
        pass

    # Fallback: Blender native WEBP saver
    im = bpy.data.images.load(png_path)
    scene = bpy.context.scene
    scene.render.image_settings.file_format = 'WEBP'
    scene.render.image_settings.quality = quality
    im.save_render(webp_path, scene=scene)
    bpy.data.images.remove(im)
    print(f"[WebP] Blender saved -> {webp_path} ({os.path.getsize(webp_path)/1024:.1f} KB)")


def apply_baked_material(arch_obj, webp_path, mat_name="MAT_BAKED_HOUSE", unlit_preview=False):
    mat = bpy.data.materials.get(mat_name)
    if mat is None:
        mat = bpy.data.materials.new(mat_name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    tex = nt.nodes.new("ShaderNodeTexImage")

    img = bpy.data.images.load(webp_path, check_existing=True)
    img.colorspace_settings.name = 'sRGB'
    img.pack()
    tex.image = img

    if unlit_preview:
        # Shadeless emission agar preview Cycles menampilkan 100% hasil bake tanpa double-lighting!
        em = nt.nodes.new("ShaderNodeEmission")
        em.inputs["Strength"].default_value = 1.0
        nt.links.new(tex.outputs["Color"], em.inputs["Color"])
        nt.links.new(em.outputs["Emission"], out.inputs["Surface"])
    else:
        # Untuk ekspor glTF/GLB (Principled BSDF Base Color = baked_on.webp)
        bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
        bsdf.inputs["Roughness"].default_value = 0.88
        bsdf.inputs["Metallic"].default_value = 0.0
        if "Specular IOR Level" in bsdf.inputs:
            bsdf.inputs["Specular IOR Level"].default_value = 0.12
        nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
        nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    arch_obj.data.materials.clear()
    arch_obj.data.materials.append(mat)
    return mat


def set_interactive_emissions(on=True):
    for mat in bpy.data.materials:
        if mat.name.startswith("MatEm") and mat.use_nodes:
            bsdf = mat.node_tree.nodes.get("Principled BSDF")
            if bsdf and "Emission Strength" in bsdf.inputs:
                if on:
                    bsdf.inputs["Emission Strength"].default_value = 2.4
                else:
                    bsdf.inputs["Emission Strength"].default_value = 0.0


# ==============================================================================
# 7. KAMERA & RENDER 4 PREVIEW + AUDIT
# ==============================================================================
def point_camera_at(cam_obj, target_vec):
    direction = Vector(target_vec) - cam_obj.location
    rot_quat = direction.to_track_quat('-Z', 'Y')
    cam_obj.rotation_euler = rot_quat.to_euler()


def render_preview(scene, cam_obj, loc, target, lens, filepath, res=(1280, 960), samples=48):
    cam_obj.location = Vector(loc)
    cam_obj.data.lens = lens
    point_camera_at(cam_obj, target)
    scene.camera = cam_obj
    scene.render.resolution_x = res[0]
    scene.render.resolution_y = res[1]
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = 'PNG'
    scene.cycles.samples = samples
    scene.render.filepath = filepath
    bpy.ops.render.render(write_still=True)
    print(f"[Preview] Rendered -> {filepath}")


def count_total_triangles():
    depsgraph = bpy.context.evaluated_depsgraph_get()
    total = 0
    for obj in bpy.data.objects:
        if obj.type == 'MESH' and not obj.hide_viewport:
            eval_obj = obj.evaluated_get(depsgraph)
            mesh = eval_obj.to_mesh()
            mesh.calc_loop_triangles()
            total += len(mesh.loop_triangles)
            eval_obj.to_mesh_clear()
    return total


def export_glb():
    bpy.ops.object.select_all(action='DESELECT')
    for obj in bpy.data.objects:
        if obj.type == 'MESH':
            obj.select_set(True)

    bpy.ops.export_scene.gltf(
        filepath=GLB_PATH,
        export_format='GLB',
        use_selection=True,
        export_apply=True,
        export_yup=True,
        export_materials='EXPORT',
        export_image_format='WEBP',
        export_image_quality=82,
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6,
    )
    size_mb = os.path.getsize(GLB_PATH) / (1024 * 1024)
    print(f"[Export] Exported GLB -> {GLB_PATH} ({size_mb:.2f} MB)")
    return size_mb


# ==============================================================================
# MAIN PIPELINE FASE 1
# ==============================================================================
def main():
    scene = reset_scene()
    setup_cycles(scene, samples=BAKE_SAMPLES)
    M = create_material_library()

    print("[Build] Building Architecture, Furniture, 18 Appliances, and Meteran PLN...")
    build_architecture(M)
    build_furniture(M)
    build_appliances(M)
    build_meteran_mcb(M)

    arch_obj = join_and_unwrap_static()
    total_tris = count_total_triangles()
    print(f"[Audit] Total Scene Triangles: {total_tris:,}")

    # 1. Bake ON (Terang hangat modern)
    setup_lighting_on(scene)
    set_interactive_emissions(True)
    bake_house_atlas(scene, arch_obj, "BakedOn", BAKED_ON_PNG, samples=BAKE_SAMPLES)
    convert_png_to_webp(BAKED_ON_PNG, BAKED_ON_WEBP, quality=82)

    # 2. Bake OFF (Mati lampu malam / cahaya bulan redup)
    setup_lighting_off(scene)
    set_interactive_emissions(False)
    bake_house_atlas(scene, arch_obj, "BakedOff", BAKED_OFF_PNG, samples=64)
    convert_png_to_webp(BAKED_OFF_PNG, BAKED_OFF_WEBP, quality=82)

    # Hapus PNG sementara
    for tmp in (BAKED_ON_PNG, BAKED_OFF_PNG):
        if os.path.exists(tmp):
            os.remove(tmp)

    # 3. Pasang material baked ON ke HOUSE_ARCHITECTURE untuk ekspor GLB final
    apply_baked_material(arch_obj, BAKED_ON_WEBP, "MAT_BAKED_HOUSE", unlit_preview=False)
    setup_lighting_on(scene)
    set_interactive_emissions(True)

    # 4. Ekspor Draco GLB <= 4.5 MB
    glb_size_mb = export_glb()

    # 5. Render 4 Preview Verifikasi (latar studio slate-navy lembut agar rumah hangat pop-out & adem di mata!)
    apply_baked_material(arch_obj, BAKED_ON_WEBP, "MAT_BAKED_HOUSE", unlit_preview=True)
    setup_world(scene, (0.11, 0.14, 0.19), 0.75)
    cam_data = bpy.data.cameras.new("PreviewCam")
    cam_obj = bpy.data.objects.new("PreviewCam", cam_data)
    scene.collection.objects.link(cam_obj)

    # Panel 1: Isometric Full ON
    render_preview(
        scene, cam_obj,
        loc=(8.2, -10.8, 9.2), target=(0.0, 0.1, 0.75), lens=38,
        filepath=os.path.join(PREVIEWS_DIR, "preview_isometric_on.png"),
        samples=PREVIEW_SAMPLES
    )

    # Panel 2: Close-up Dapur & Kulkas 2 Pintu
    render_preview(
        scene, cam_obj,
        loc=(-0.4, -4.6, 3.1), target=(-3.1, -0.5, 0.90), lens=44,
        filepath=os.path.join(PREVIEWS_DIR, "preview_dapur_kulkas.png"),
        samples=PREVIEW_SAMPLES
    )

    # Panel 3: Close-up Meteran Token PLN & MCB
    render_preview(
        scene, cam_obj,
        loc=(-2.55, -5.00, 1.55), target=(-3.25, -3.55, 1.46), lens=62,
        filepath=os.path.join(PREVIEWS_DIR, "preview_meteran_mcb.png"),
        samples=PREVIEW_SAMPLES
    )

    # Panel 4: Isometric Full Blackout (baked_off.webp + lampu mati)
    apply_baked_material(arch_obj, BAKED_OFF_WEBP, "MAT_BAKED_HOUSE", unlit_preview=True)
    setup_lighting_off(scene)
    set_interactive_emissions(False)
    render_preview(
        scene, cam_obj,
        loc=(8.2, -10.8, 9.2), target=(0.0, 0.1, 0.75), lens=38,
        filepath=os.path.join(PREVIEWS_DIR, "preview_isometric_blackout.png"),
        samples=PREVIEW_SAMPLES
    )

    # Verifikasi checklist nama mesh wajib
    required_names = [
        "APP_AC_UTAMA", "APP_AC_UTAMA_FLAP", "APP_AC_UTAMA_DISPLAY",
        "APP_TV", "APP_TV_SCREEN",
        "APP_KIPAS", "APP_KIPAS_HEAD", "APP_KIPAS_BLADES",
        "APP_ROUTER", "APP_ROUTER_LEDS",
        "APP_LAMPU_UTAMA",
        "APP_AC_KAMAR1", "APP_AC_KAMAR1_FLAP", "APP_AC_KAMAR1_DISPLAY",
        "APP_SETRIKA", "APP_SETRIKA_GLOW",
        "APP_LAMPU_KAMAR1",
        "APP_AC_KAMAR2", "APP_AC_KAMAR2_FLAP", "APP_AC_KAMAR2_DISPLAY",
        "APP_PC_WFH", "APP_PC_SCREEN", "APP_PC_RGB",
        "APP_LAMPU_KAMAR2",
        "APP_KULKAS", "APP_KULKAS_DOOR_TOP", "APP_KULKAS_DISPLAY", "APP_KULKAS_INNER_LIGHT",
        "APP_MAGIC_COM", "APP_MAGIC_COM_LED", "APP_MAGIC_COM_STEAM_ORIGIN",
        "APP_DISPENSER", "APP_DISPENSER_LED",
        "APP_MICROWAVE", "APP_MICROWAVE_GLASS", "APP_MICROWAVE_PLATE",
        "APP_WATER_HEATER", "APP_WH_DISPLAY",
        "APP_MESIN_CUCI", "APP_MESIN_CUCI_DRUM",
        "APP_POMPA_AIR", "APP_POMPA_FLOW", "APP_POMPA_LED",
        "METER_BODY", "METER_LCD", "METER_LED_IMPULSE", "METER_LED_ALARM", "MCB_LEVER",
        "KEY_0", "KEY_1", "KEY_2", "KEY_3", "KEY_4", "KEY_5",
        "KEY_6", "KEY_7", "KEY_8", "KEY_9", "KEY_BACK", "KEY_ENTER",
    ]
    missing = [n for n in required_names if n not in bpy.data.objects]

    audit = {
        "glb_path": GLB_PATH,
        "glb_size_mb": round(glb_size_mb, 3),
        "baked_on_kb": round(os.path.getsize(BAKED_ON_WEBP) / 1024, 1),
        "baked_off_kb": round(os.path.getsize(BAKED_OFF_WEBP) / 1024, 1),
        "total_triangles": total_tris,
        "required_meshes_count": len(required_names),
        "missing_meshes": missing,
    }
    with open(AUDIT_JSON_PATH, "w", encoding="utf-8") as f:
        json.dump(audit, f, indent=2)
    print("[Audit] Summary:", json.dumps(audit, indent=2))


if __name__ == "__main__":
    main()
