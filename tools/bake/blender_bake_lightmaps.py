"""Headless Blender 5.2 LTS Cycles Lightmap + AO Baker for all 4 corridor variants (W4b).

Variants:
  - NativeWideStraight   -> wide-straight
  - NativeCompleteAlcove -> complete-alcove
  - NativeWidenEntry     -> widen-entry
  - NativeNarrowExit     -> narrow-exit

Run all 4:
  "G:\\Blender\\blender.exe" --background --python tools/bake/blender_bake_lightmaps.py

Run subset:
  "G:\\Blender\\blender.exe" --background --python tools/bake/blender_bake_lightmaps.py -- --variants=wide-straight
"""

import json
import math
import os
import struct
import sys
import time
import bpy
import bmesh
import mathutils
import numpy as np
from bpy_extras import mesh_utils

ROOT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
ORIG_GLB = os.path.join(ROOT_DIR, "assets-src", "corridor.orig.glb")
OUT_DIR = os.path.join(os.path.dirname(__file__), "_out_corridors")

MODULE_LENGTH = 28.5
CEILING_LOCK_Z = 3.45
CEILING_RIGID_Z = 4.95
CEILING_LIFT = 1.8

TEX_SIZE = 1024
LM_SAMPLES = 80
AO_SAMPLES = 80
AO_DISTANCE = 2.0
SUN_ENERGY = 2.15
SUN_ANGLE_DEG = 0.65
WORLD_STRENGTH = 0.24
LED_STRENGTH = 1.15
# Sun direction in glTF corridor coords: normalize(0.88, 0.42, 0.22)
# Mapped to Blender Z-up (x_b = x_g, y_b = -z_g, z_b = y_g):
SUN_DIR_BLENDER = mathutils.Vector((0.88, -0.22, 0.42)).normalized()
SUN_COLOR_LINEAR = (1.0, 0.863, 0.644)  # #ffefd2 sRGB -> linear

OPAQUE_MAT_NAMES = ("MI_NRMAC_ATLAS_000SC2", "MI_NRMAC_ATLAS_001SC2")
EMISSIVE_MAT_NAME = "MI_Emission_ATLAS_000SC2 2"

VARIANTS = [
    {
        "node": "NativeWideStraight",
        "slug": "wide-straight",
        "ramp_opening": False,
        "front": "wide",
        "back": "wide",
        "roof_z": 5.40 + CEILING_LIFT,
    },
    {
        "node": "NativeCompleteAlcove",
        "slug": "complete-alcove",
        "ramp_opening": False,
        "front": "wide",
        "back": "wide",
        "roof_z": 5.40 + CEILING_LIFT,
    },
    {
        "node": "NativeWidenEntry",
        "slug": "widen-entry",
        "ramp_opening": True,
        "front": "wide",
        "back": "narrow_hall",
        "roof_z": 5.40,
    },
    {
        "node": "NativeNarrowExit",
        "slug": "narrow-exit",
        "ramp_opening": False,
        "front": "narrow_hall",
        "back": "wide",
        "roof_z": 5.40 + CEILING_LIFT,
    },
]


def parse_selected_slugs():
    argv = sys.argv
    extra = argv[argv.index("--") + 1 :] if "--" in argv else []
    raw = os.environ.get("BAKE_VARIANTS", "").strip()
    for arg in extra:
        if arg.startswith("--variants="):
            raw = arg.split("=", 1)[1].strip()
    if not raw:
        return None
    return {s.strip() for s in raw.split(",") if s.strip()}


def ensure_clean_scene():
    bpy.ops.wm.read_factory_settings(use_empty=False)
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)
    for mesh in list(bpy.data.meshes):
        if mesh.users == 0:
            bpy.data.meshes.remove(mesh)
    for mat in list(bpy.data.materials):
        if mat.users == 0:
            bpy.data.materials.remove(mat)
    for img in list(bpy.data.images):
        if img.users == 0:
            bpy.data.images.remove(img)


def smoothstep01(t):
    x = min(1.0, max(0.0, t))
    return x * x * (3.0 - 2.0 * x)


def apply_ceiling_lift(obj, ramp_opening=False):
    mesh = obj.data
    span = max(0.001, CEILING_RIGID_Z - CEILING_LOCK_Z)
    lifted = 0
    for v in mesh.vertices:
        z = v.co.z
        if z > CEILING_LOCK_Z:
            y_factor = 1.0 if z >= CEILING_RIGID_Z else (z - CEILING_LOCK_Z) / span
            # In Blender coords, y_b = -z_gltf -> z_gltf = -v.co.y
            z_gltf = -v.co.y
            z_factor = smoothstep01((13.5 - z_gltf) / (13.5 - 3.0)) if ramp_opening else 1.0
            v.co.z = z + CEILING_LIFT * y_factor * z_factor
            lifted += 1
    mesh.update()
    print(f"[bake] Applied +{CEILING_LIFT}m ceiling lift (ramp={ramp_opening}) to {lifted}/{len(mesh.vertices)} vertices")


def _pack_face_subset(obj, face_indices, area, margin_method, margin, shape_method):
    mesh = obj.data
    for p in mesh.polygons:
        p.select = False
    for f in face_indices:
        mesh.polygons[f].select = True

    bpy.ops.object.mode_set(mode="EDIT")
    old_ui = area.ui_type
    area.ui_type = "UV"
    win_reg = next(r for r in area.regions if r.type == "WINDOW")
    with bpy.context.temp_override(area=area, region=win_reg):
        bpy.context.scene.tool_settings.use_uv_select_sync = True
        bpy.ops.uv.pack_islands(
            rotate=True,
            rotate_method="CARDINAL",
            margin_method=margin_method,
            margin=margin,
            shape_method=shape_method,
        )
    area.ui_type = old_ui
    bpy.ops.object.mode_set(mode="OBJECT")


def unwrap_opaque_uv1(obj, opaque_indices):
    mesh = obj.data
    uv_light = mesh.uv_layers.new(name="UVMap_Light")
    mesh.uv_layers.active = uv_light
    uv_light.active_render = True

    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)

    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_mode(type="FACE")
    bpy.ops.mesh.select_all(action="DESELECT")
    bpy.ops.object.mode_set(mode="OBJECT")

    selected_count = 0
    for p in mesh.polygons:
        sel = p.material_index in opaque_indices
        p.select = sel
        if sel:
            selected_count += 1
    print(f"[bake] Unwrapping {selected_count} opaque polygons into UVMap_Light...")

    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.uv.smart_project(
        angle_limit=math.radians(66.0),
        margin_method="FRACTION",
        island_margin=0.010,
        area_weight=0.25,
        correct_aspect=True,
        scale_to_bounds=True,
    )
    bpy.ops.object.mode_set(mode="OBJECT")

    mesh = obj.data
    islands = [
        isl
        for isl in mesh_utils.mesh_linked_uv_islands(mesh)
        if mesh.polygons[isl[0]].material_index in opaque_indices
    ]

    # Two-zone UV packing keeps hundreds/thousands of tiny <0.02m^2 bevel fragments
    # from starving major walls/floors/curbs of margin & texel density at 512px.
    high_island_count = len(islands) > 600
    thresh = 0.35 if high_island_count else 0.02
    split_u = 0.86 if high_island_count else 0.94

    major_faces = [f for isl in islands if sum(mesh.polygons[f].area for f in isl) >= thresh for f in isl]
    minor_faces = [f for isl in islands if sum(mesh.polygons[f].area for f in isl) < thresh for f in isl]
    if not major_faces:
        major_faces = minor_faces
        minor_faces = []
        split_u = 1.0

    area = next((a for a in bpy.context.screen.areas if a.type != "PROPERTIES"), bpy.context.screen.areas[0])
    _pack_face_subset(
        obj,
        major_faces,
        area,
        margin_method="SCALED",
        margin=0.010,
        shape_method="CONCAVE",
    )
    mesh = obj.data
    uv_light = mesh.uv_layers["UVMap_Light"]
    major_u0 = 0.008
    major_u1 = (split_u - 0.008) if minor_faces else 0.992
    for f in major_faces:
        for li in mesh.polygons[f].loop_indices:
            uv_light.data[li].uv.x = major_u0 + uv_light.data[li].uv.x * (major_u1 - major_u0)
            uv_light.data[li].uv.y = 0.008 + uv_light.data[li].uv.y * 0.984

    if minor_faces:
        _pack_face_subset(
            obj,
            minor_faces,
            area,
            margin_method="SCALED",
            margin=0.007,
            shape_method="AABB",
        )
        mesh = obj.data
        uv_light = mesh.uv_layers["UVMap_Light"]
        minor_u0 = split_u + 0.008
        minor_u1 = 0.992
        for f in minor_faces:
            for li in mesh.polygons[f].loop_indices:
                uv_light.data[li].uv.x = minor_u0 + uv_light.data[li].uv.x * (minor_u1 - minor_u0)
                uv_light.data[li].uv.y = 0.008 + uv_light.data[li].uv.y * 0.984

    mesh = obj.data
    uv_light = mesh.uv_layers["UVMap_Light"]
    min_u, max_u, min_v, max_v = 9.0, -9.0, 9.0, -9.0
    total_area = 0.0
    for p in mesh.polygons:
        if p.material_index not in opaque_indices:
            continue
        uvs = [(uv_light.data[li].uv.x, uv_light.data[li].uv.y) for li in p.loop_indices]
        for u, v in uvs:
            min_u = min(min_u, u)
            max_u = max(max_u, u)
            min_v = min(min_v, v)
            max_v = max(max_v, v)
        a = 0.0
        for i in range(len(uvs)):
            u1, v1 = uvs[i]
            u2, v2 = uvs[(i + 1) % len(uvs)]
            a += u1 * v2 - u2 * v1
        total_area += abs(a) * 0.5

    print(
        f"[bake] UVMap_Light islands={len(islands)} (major_polys={len(major_faces)}, minor_polys={len(minor_faces)}), "
        f"bounds: u=[{min_u:.4f}, {max_u:.4f}], v=[{min_v:.4f}, {max_v:.4f}], coverage={total_area * 100:.1f}%"
    )
    return uv_light


def export_uv1_data(obj, variant_name, slug, opaque_indices_by_name):
    mesh = obj.data
    uv_light = mesh.uv_layers["UVMap_Light"]
    os.makedirs(OUT_DIR, exist_ok=True)
    bin_path = os.path.join(OUT_DIR, f"{slug}-uv1.bin")
    json_path = os.path.join(OUT_DIR, f"{slug}-uv1.json")

    meta = {"variant": variant_name, "slug": slug, "primitives": []}
    offset = 0
    with open(bin_path, "wb") as bf:
        for mat_name, mat_idx in opaque_indices_by_name.items():
            polys = [p for p in mesh.polygons if p.material_index == mat_idx]
            tri_count = len(polys)
            uv_floats = []
            for p in polys:
                if len(p.loop_indices) != 3:
                    raise RuntimeError(f"Expected triangles in {mat_name}, got {len(p.loop_indices)}-gon")
                for li in p.loop_indices:
                    uv = uv_light.data[li].uv
                    # Convert Blender bottom-left V to glTF top-left V
                    u_clamped = min(1.0, max(0.0, float(uv.x)))
                    v_clamped = min(1.0, max(0.0, 1.0 - float(uv.y)))
                    uv_floats.append(u_clamped)
                    uv_floats.append(v_clamped)
            packed = struct.pack(f"<{len(uv_floats)}f", *uv_floats)
            bf.write(packed)
            meta["primitives"].append(
                {
                    "material": mat_name,
                    "triCount": tri_count,
                    "loopCount": tri_count * 3,
                    "byteOffset": offset,
                    "byteLength": len(packed),
                }
            )
            offset += len(packed)

    with open(json_path, "w", encoding="utf-8") as jf:
        json.dump(meta, jf, indent=2)
    print(f"[bake] Exported UV1 loop stream ({offset} bytes) to {bin_path}")


def duplicate_subset(src_obj, name, keep_mat_indices):
    dup = src_obj.copy()
    dup.data = src_obj.data.copy()
    dup.name = name
    bpy.context.collection.objects.link(dup)

    mesh = dup.data
    bpy.context.view_layer.objects.active = dup
    bpy.ops.object.select_all(action="DESELECT")
    dup.select_set(True)

    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_mode(type="FACE")
    bpy.ops.mesh.select_all(action="DESELECT")
    bpy.ops.object.mode_set(mode="OBJECT")

    for p in mesh.polygons:
        p.select = p.material_index not in keep_mat_indices

    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.delete(type="FACE")
    bpy.ops.object.mode_set(mode="OBJECT")
    return dup


def make_proxy_material(name, target_image=None):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Base Color"].default_value = (0.85, 0.85, 0.85, 1.0)
    bsdf.inputs["Roughness"].default_value = 0.9
    bsdf.inputs["Specular IOR Level"].default_value = 0.0
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    if target_image is not None:
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.image = target_image
        nt.nodes.active = tex
    return mat


def make_emissive_material(name):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    emit = nt.nodes.new("ShaderNodeEmission")
    emit.inputs["Color"].default_value = (0.90, 0.97, 1.0, 1.0)
    emit.inputs["Strength"].default_value = LED_STRENGTH
    nt.links.new(emit.outputs["Emission"], out.inputs["Surface"])
    return mat


def add_hall_vestibule_cap(scene, tag, y_mouth, outward_sign, roof_z, neighbor_mat):
    """Add an enclosed hall-mouth vestibule + collar cap so narrow hall ends don't leak sky/sun."""
    half_mouth = 2.02
    half_room = 6.5
    depth = 18.0
    y0 = y_mouth
    y1 = y_mouth + outward_sign * depth
    y_min, y_max = (y0, y1) if outward_sign > 0 else (y1, y0)
    z_floor = -0.10
    z_ceil = roof_z

    bm = bmesh.new()

    def add_box(x0, x1, by0, by1, z0, z1):
        cx = 0.5 * (x0 + x1)
        cy = 0.5 * (by0 + by1)
        cz = 0.5 * (z0 + z1)
        sx = max(0.05, abs(x1 - x0))
        sy = max(0.05, abs(by1 - by0))
        sz = max(0.05, abs(z1 - z0))
        mat_xform = mathutils.Matrix.Translation((cx, cy, cz)) @ mathutils.Matrix.Diagonal((sx, sy, sz, 1.0))
        bmesh.ops.create_cube(bm, size=1.0, matrix=mat_xform)

    # Floor, ceiling, side walls, back end wall
    add_box(-half_room, half_room, y_min, y_max, z_floor - 0.3, z_floor + 0.01)
    add_box(-half_room, half_room, y_min, y_max, z_ceil, z_ceil + 0.6)
    add_box(-half_room - 0.4, -half_room, y_min, y_max, z_floor, z_ceil + 0.6)
    add_box(half_room, half_room + 0.4, y_min, y_max, z_floor, z_ceil + 0.6)
    back_y0, back_y1 = (y_max - 0.4, y_max) if outward_sign > 0 else (y_min, y_min + 0.4)
    add_box(-half_room, half_room, back_y0, back_y1, z_floor, z_ceil + 0.6)

    # Mouth baffle walls + collar framing the 4.02m opening flush at y_mouth
    col_y0 = y_mouth - 0.31
    col_y1 = y_mouth + 0.31
    add_box(-half_room, -half_mouth, col_y0, col_y1, z_floor, z_ceil + 0.6)
    add_box(half_mouth, half_room, col_y0, col_y1, z_floor, z_ceil + 0.6)
    add_box(-half_mouth - 0.5, half_mouth + 0.5, col_y0, col_y1, z_ceil - 0.25, z_ceil + 0.85)

    mesh = bpy.data.meshes.new(f"HallCap_{tag}_Mesh")
    bm.to_mesh(mesh)
    bm.free()

    cap_obj = bpy.data.objects.new(f"Neighbor_{tag}_HallCap", mesh)
    cap_obj.data.materials.append(neighbor_mat)
    scene.collection.objects.link(cap_obj)

    # Soft diffuse interior hall bounce light inside the vestibule so the doorway doesn't turn pitch-black
    fill_data = bpy.data.lights.new(f"HallBounce_{tag}", type="AREA")
    fill_data.shape = "RECTANGLE"
    fill_data.size = 6.0
    fill_data.size_y = 3.5
    fill_data.energy = 28.0
    fill_data.color = (0.86, 0.92, 1.0)
    fill_obj = bpy.data.objects.new(f"HallBounce_{tag}", fill_data)
    fill_obj.location = (0.0, y_mouth + outward_sign * 5.0, z_ceil * 0.62)
    # Point from vestibule toward the mouth (-outward_sign in Y) and slightly downward
    aim = mathutils.Vector((0.0, -outward_sign, -0.35)).normalized()
    fill_obj.rotation_euler = (-aim).to_track_quat("Z", "Y").to_euler()
    scene.collection.objects.link(fill_obj)


def setup_world_and_sun(scene):
    world = bpy.data.worlds.new("SpaceCityBakeWorld")
    scene.world = world
    world.use_nodes = True
    nt = world.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputWorld")
    bg = nt.nodes.new("ShaderNodeBackground")
    bg.inputs["Strength"].default_value = WORLD_STRENGTH

    tex_coord = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(tex_coord.outputs["Generated"], sep.inputs["Vector"])

    ramp = nt.nodes.new("ShaderNodeValToRGB")
    cr = ramp.color_ramp
    cr.elements[0].position = 0.0
    cr.elements[0].color = (0.06, 0.08, 0.12, 1.0)
    e_mid = cr.elements.new(0.48)
    e_mid.color = (0.38, 0.56, 0.82, 1.0)
    cr.elements[-1].position = 0.85
    cr.elements[-1].color = (0.24, 0.48, 0.88, 1.0)

    map_z = nt.nodes.new("ShaderNodeMapRange")
    map_z.inputs["From Min"].default_value = -1.0
    map_z.inputs["From Max"].default_value = 1.0
    nt.links.new(sep.outputs["Z"], map_z.inputs["Value"])
    nt.links.new(map_z.outputs["Result"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], bg.inputs["Color"])
    nt.links.new(bg.outputs["Background"], out.inputs["Surface"])

    world.light_settings.distance = AO_DISTANCE

    sun_data = bpy.data.lights.new("CorridorSun", type="SUN")
    sun_data.color = SUN_COLOR_LINEAR
    sun_data.energy = SUN_ENERGY
    sun_data.angle = math.radians(SUN_ANGLE_DEG)
    sun_obj = bpy.data.objects.new("CorridorSun", sun_data)
    scene.collection.objects.link(sun_obj)
    sun_obj.rotation_euler = SUN_DIR_BLENDER.to_track_quat("Z", "Y").to_euler()
    return sun_obj


def configure_cycles(scene):
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.adaptive_threshold = 0.015
    scene.cycles.use_denoising = True
    scene.cycles.denoiser = "OPENIMAGEDENOISE"
    scene.cycles.denoising_input_passes = "RGB_ALBEDO_NORMAL"
    scene.cycles.max_bounces = 5
    scene.cycles.diffuse_bounces = 3
    scene.cycles.glossy_bounces = 2
    scene.cycles.transmission_bounces = 4
    scene.cycles.transparent_max_bounces = 8
    scene.cycles.sample_clamp_indirect = 4.0

    scene.view_settings.view_transform = "Standard"
    scene.view_settings.look = "None"
    scene.view_settings.exposure = 0.0
    scene.view_settings.gamma = 1.0

    scene.render.bake.use_selected_to_active = False
    scene.render.bake.use_clear = False
    scene.render.bake.margin = 16
    scene.render.bake.margin_type = "EXTEND"


def read_image_rgba(img):
    w, h = img.size
    buf = np.empty(w * h * 4, dtype=np.float32)
    img.pixels.foreach_get(buf)
    return buf.reshape((h, w, 4))


def write_image_rgb_and_save(rgb_arr, colorspace, name, out_path):
    h, w, _ = rgb_arr.shape
    rgba = np.ones((h, w, 4), dtype=np.float32)
    rgba[:, :, :3] = np.clip(rgb_arr, 0.0, 1.0)
    out_img = bpy.data.images.new(name, width=w, height=h, alpha=False, float_buffer=(colorspace == "sRGB"))
    out_img.colorspace_settings.name = colorspace
    out_img.pixels.foreach_set(rgba.ravel())
    out_img.file_format = "PNG"
    out_img.filepath_raw = out_path
    out_img.save()
    bpy.data.images.remove(out_img)
    print(f"[bake] Saved {out_path}")


def dilate_rgb_from_mask(rgb, valid_mask, smooth_iters=12):
    """Smoothly dilate valid RGB texels 12px outward, then Jump-Flood fill remaining gutter in <0.5s."""
    out = rgb.copy()
    valid = valid_mask.copy()
    offsets = [(-1, 0), (1, 0), (0, -1), (0, 1), (-1, -1), (-1, 1), (1, -1), (1, 1)]
    weights = [1.0, 1.0, 1.0, 1.0, 0.7071, 0.7071, 0.7071, 0.7071]
    h, w, _ = out.shape

    for _ in range(smooth_iters):
        if valid.all():
            return out
        acc = np.zeros_like(out)
        wsum = np.zeros((h, w), dtype=np.float32)
        for (dy, dx), wt in zip(offsets, weights):
            sy0, sy1 = max(0, -dy), h - max(0, dy)
            sx0, sx1 = max(0, -dx), w - max(0, dx)
            dy0, dy1 = max(0, dy), h - max(0, -dy)
            dx0, dx1 = max(0, dx), w - max(0, -dx)
            v_slice = valid[sy0:sy1, sx0:sx1]
            acc[dy0:dy1, dx0:dx1] += out[sy0:sy1, sx0:sx1] * (v_slice[:, :, None] * wt)
            wsum[dy0:dy1, dx0:dx1] += v_slice * wt
        fill = (~valid) & (wsum > 0.0)
        if not fill.any():
            return out
        out[fill] = acc[fill] / wsum[fill, None]
        valid[fill] = True

    if valid.all():
        return out

    # Jump Flooding Algorithm (JFA) for exact nearest-valid fill of remaining open gutter
    yy, xx = np.mgrid[0:h, 0:w]
    seed_y = np.where(valid, yy, -1)
    seed_x = np.where(valid, xx, -1)
    best_d2 = np.where(valid, 0, np.iinfo(np.int32).max)

    step = 1
    while step < max(h, w):
        step <<= 1
    step >>= 1

    while step >= 1:
        for dy in (-step, 0, step):
            for dx in (-step, 0, step):
                if dy == 0 and dx == 0:
                    continue
                sy0, sy1 = max(0, -dy), h - max(0, dy)
                sx0, sx1 = max(0, -dx), w - max(0, dx)
                dy0, dy1 = max(0, dy), h - max(0, -dy)
                dx0, dx1 = max(0, dx), w - max(0, -dx)

                cand_y = seed_y[sy0:sy1, sx0:sx1]
                cand_x = seed_x[sy0:sy1, sx0:sx1]
                has_seed = cand_y >= 0

                cy_dst = yy[dy0:dy1, dx0:dx1]
                cx_dst = xx[dy0:dy1, dx0:dx1]
                d2 = np.where(has_seed, (cand_y - cy_dst) ** 2 + (cand_x - cx_dst) ** 2, np.iinfo(np.int32).max)
                better = has_seed & (d2 < best_d2[dy0:dy1, dx0:dx1])
                if better.any():
                    best_d2[dy0:dy1, dx0:dx1][better] = d2[better]
                    seed_y[dy0:dy1, dx0:dx1][better] = cand_y[better]
                    seed_x[dy0:dy1, dx0:dx1][better] = cand_x[better]
        step >>= 1

    unfilled = ~valid
    has_fill = unfilled & (seed_y >= 0)
    out[has_fill] = out[seed_y[has_fill], seed_x[has_fill]]
    return out


def log_array_stats(label, rgb):
    vals = np.sort(rgb.ravel())
    n = vals.size
    mean_v = float(vals.mean())
    p50 = float(vals[n // 2])
    p95 = float(vals[int(n * 0.95)])
    p99 = float(vals[int(n * 0.99)])
    mx = float(vals[-1])
    clipped = int((vals > 0.999).sum())
    print(
        f"[bake] {label} linear stats: min={float(vals[0]):.4f}, mean={mean_v:.4f}, p50={p50:.4f}, "
        f"p95={p95:.4f}, p99={p99:.4f}, max={mx:.4f}, clipped={clipped}/{n}"
    )


def extract_lifted_wide_ghost(scene):
    """Extract world-transformed + lifted NativeWideStraight opaque+emissive meshes from current scene."""
    wide_src = bpy.data.objects["NativeWideStraight"]
    wide_copy = wide_src.copy()
    wide_copy.data = wide_src.data.copy()
    wide_copy.name = "WideGhostMaster"
    bpy.context.collection.objects.link(wide_copy)

    bpy.context.view_layer.objects.active = wide_copy
    bpy.ops.object.select_all(action="DESELECT")
    wide_copy.select_set(True)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    apply_ceiling_lift(wide_copy, ramp_opening=False)

    mat_idx = {m.name: idx for idx, m in enumerate(wide_copy.data.materials) if m}
    opaque_idx = {mat_idx[n] for n in OPAQUE_MAT_NAMES if n in mat_idx}
    emissive_idx = mat_idx[EMISSIVE_MAT_NAME]

    g_op = duplicate_subset(wide_copy, "WideGhost_Opaque_Proto", opaque_idx)
    g_em = duplicate_subset(wide_copy, "WideGhost_Emissive_Proto", {emissive_idx})
    op_data = g_op.data.copy()
    em_data = g_em.data.copy()
    bpy.data.objects.remove(g_op, do_unlink=True)
    bpy.data.objects.remove(g_em, do_unlink=True)
    bpy.data.objects.remove(wide_copy, do_unlink=True)
    return op_data, em_data


def bake_variant(cfg):
    t0 = time.time()
    variant_name = cfg["node"]
    slug = cfg["slug"]
    print(f"\n[bake] === Starting variant {variant_name} ({slug}) ===")

    ensure_clean_scene()
    bpy.ops.import_scene.gltf(filepath=ORIG_GLB)
    src_obj = bpy.data.objects.get(variant_name)
    if src_obj is None:
        raise RuntimeError(f"{variant_name} not found in {ORIG_GLB}")

    wide_op_mesh_data = None
    wide_em_mesh_data = None
    if cfg["front"] == "wide" or cfg["back"] == "wide":
        wide_op_mesh_data, wide_em_mesh_data = extract_lifted_wide_ghost(bpy.context.scene)

    bake_src = src_obj.copy()
    bake_src.data = src_obj.data.copy()
    bake_src.name = "BakeMaster"
    bpy.context.collection.objects.link(bake_src)

    bpy.context.view_layer.objects.active = bake_src
    bpy.ops.object.select_all(action="DESELECT")
    bake_src.select_set(True)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    apply_ceiling_lift(bake_src, ramp_opening=cfg["ramp_opening"])

    mat_index_by_name = {m.name: idx for idx, m in enumerate(bake_src.data.materials) if m}
    opaque_by_name = {name: mat_index_by_name[name] for name in OPAQUE_MAT_NAMES if name in mat_index_by_name}
    opaque_indices = set(opaque_by_name.values())
    emissive_idx = mat_index_by_name[EMISSIVE_MAT_NAME]

    unwrap_opaque_uv1(bake_src, opaque_indices)
    export_uv1_data(bake_src, variant_name, slug, opaque_by_name)

    bake_opaque = duplicate_subset(bake_src, "Bake_Opaque", opaque_indices)
    bake_emissive = duplicate_subset(bake_src, "Bake_Emissive", {emissive_idx})

    for obj in list(bpy.data.objects):
        if obj not in (bake_opaque, bake_emissive):
            bpy.data.objects.remove(obj, do_unlink=True)

    # Create alpha-backed bake targets initialized to transparent black so we can track valid texels
    lm_img = bpy.data.images.new(f"{slug}_lm", width=TEX_SIZE, height=TEX_SIZE, alpha=True, float_buffer=True)
    lm_img.colorspace_settings.name = "sRGB"
    lm_img.pixels.foreach_set([0.0, 0.0, 0.0, 0.0] * (TEX_SIZE * TEX_SIZE))

    ao_img = bpy.data.images.new(f"{slug}_ao", width=TEX_SIZE, height=TEX_SIZE, alpha=True, float_buffer=False)
    ao_img.colorspace_settings.name = "Non-Color"
    ao_img.pixels.foreach_set([0.0, 0.0, 0.0, 0.0] * (TEX_SIZE * TEX_SIZE))

    proxy_target_mat = make_proxy_material("Proxy_Target", target_image=lm_img)
    proxy_neighbor_mat = make_proxy_material("Proxy_Neighbor", target_image=None)
    led_mat = make_emissive_material("Bake_LED_Strip")

    bake_opaque.data.materials.clear()
    bake_opaque.data.materials.append(proxy_target_mat)
    for p in bake_opaque.data.polygons:
        p.material_index = 0

    bake_emissive.data.materials.clear()
    bake_emissive.data.materials.append(led_mat)
    for p in bake_emissive.data.polygons:
        p.material_index = 0

    scene = bpy.context.scene

    # Add neighbor ghosts at +28.5m (front, +Y_b) and -28.5m (back, -Y_b)
    for tag, sign, end_kind in (
        ("Front", 1.0, cfg["front"]),
        ("Back", -1.0, cfg["back"]),
    ):
        if end_kind == "wide":
            n_op_mesh = wide_op_mesh_data.copy()
            n_op_mesh.materials.clear()
            n_op_mesh.materials.append(proxy_neighbor_mat)
            for p in n_op_mesh.polygons:
                p.material_index = 0
            n_op = bpy.data.objects.new(f"Neighbor_{tag}_Opaque", n_op_mesh)
            n_op.location.y += sign * MODULE_LENGTH
            scene.collection.objects.link(n_op)

            n_em_mesh = wide_em_mesh_data.copy()
            n_em_mesh.materials.clear()
            n_em_mesh.materials.append(led_mat)
            for p in n_em_mesh.polygons:
                p.material_index = 0
            n_em = bpy.data.objects.new(f"Neighbor_{tag}_Emissive", n_em_mesh)
            n_em.location.y += sign * MODULE_LENGTH
            scene.collection.objects.link(n_em)
        elif end_kind == "narrow_hall":
            add_hall_vestibule_cap(scene, tag, sign * (MODULE_LENGTH * 0.5), sign, cfg["roof_z"], proxy_neighbor_mat)

    setup_world_and_sun(scene)
    configure_cycles(scene)

    uv_light = bake_opaque.data.uv_layers["UVMap_Light"]
    bake_opaque.data.uv_layers.active = uv_light
    uv_light.active_render = True

    bpy.context.view_layer.objects.active = bake_opaque
    bpy.ops.object.select_all(action="DESELECT")
    bake_opaque.select_set(True)

    # 1) Lightmap bake
    scene.cycles.samples = LM_SAMPLES
    t_lm = time.time()
    print(f"[bake] Baking {slug} {TEX_SIZE}x{TEX_SIZE} lightmap ({LM_SAMPLES} samples, OIDN)...")
    bpy.ops.object.bake(type="DIFFUSE", pass_filter={"DIRECT", "INDIRECT"})
    print(f"[bake] {slug} lightmap baked in {time.time() - t_lm:.1f}s")

    # 2) AO bake
    tex_node = next(n for n in proxy_target_mat.node_tree.nodes if n.type == "TEX_IMAGE")
    tex_node.image = ao_img
    scene.cycles.samples = AO_SAMPLES
    t_ao = time.time()
    print(f"[bake] Baking {slug} {TEX_SIZE}x{TEX_SIZE} AO ({AO_SAMPLES} samples, dist={AO_DISTANCE}m)...")
    bpy.ops.object.bake(type="AO")
    print(f"[bake] {slug} AO baked in {time.time() - t_ao:.1f}s")

    # 3) Clean gutter + buried-inside-solid-box dilation so 512px mipmaps never bleed dark pixels
    lm_rgba = read_image_rgba(lm_img)
    ao_rgba = read_image_rgba(ao_img)

    trapped_buried = (lm_rgba[:, :, :3].max(axis=2) < 0.003) & (ao_rgba[:, :, 0] < 0.012)
    valid_mask = (lm_rgba[:, :, 3] > 0.5) & (ao_rgba[:, :, 3] > 0.5) & (~trapped_buried)
    gutter_cnt = int(((lm_rgba[:, :, 3] <= 0.5) | (ao_rgba[:, :, 3] <= 0.5)).sum())
    buried_cnt = int(((lm_rgba[:, :, 3] > 0.5) & trapped_buried).sum())
    print(f"[bake] {slug} post-bake dilation: gutter={gutter_cnt}px, buried_zero={buried_cnt}px, valid={int(valid_mask.sum())}px")

    lm_dilated = dilate_rgb_from_mask(lm_rgba[:, :, :3], valid_mask)
    ao_dilated = dilate_rgb_from_mask(ao_rgba[:, :, :3], valid_mask)

    log_array_stats(f"{slug} Lightmap", lm_dilated)
    log_array_stats(f"{slug} AO", ao_dilated)

    os.makedirs(OUT_DIR, exist_ok=True)
    write_image_rgb_and_save(lm_dilated, "sRGB", f"{slug}_lm_rgb", os.path.join(OUT_DIR, f"{slug}-lm-1024.png"))
    write_image_rgb_and_save(ao_dilated, "Non-Color", f"{slug}_ao_rgb", os.path.join(OUT_DIR, f"{slug}-ao-1024.png"))

    print(f"[bake] Finished {slug} in {time.time() - t0:.1f}s")
    return {
        "variant": variant_name,
        "slug": slug,
        "opaquePolys": len(bake_opaque.data.polygons),
        "emissivePolys": len(bake_emissive.data.polygons),
    }


def main():
    t_all = time.time()
    if not os.path.exists(ORIG_GLB):
        raise FileNotFoundError(f"Missing {ORIG_GLB}")

    selected = parse_selected_slugs()
    targets = [v for v in VARIANTS if selected is None or v["slug"] in selected]
    if not targets:
        raise RuntimeError(f"No matching variants for filter: {selected}")

    summaries = []
    for cfg in targets:
        summaries.append(bake_variant(cfg))

    print(f"\n[bake] ALL {len(summaries)} VARIANTS COMPLETE in {time.time() - t_all:.1f}s:")
    for s in summaries:
        print(f"  - {s['variant']} ({s['slug']}): opaqueTris={s['opaquePolys']}, emissiveTris={s['emissivePolys']}")


if __name__ == "__main__":
    main()
