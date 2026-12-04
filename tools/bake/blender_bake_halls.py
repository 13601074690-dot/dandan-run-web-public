"""Headless Blender 5.2 LTS Cycles Lightmap + AO Baker for CEO Halls (W4c).

Bakes both:
  - NativeHallMatched (scaled 2.13724065x, exterior-pruned bake copy) -> 2048x2048 LM + AO (dist=2.5m)
  - NativeHallMobile  (opening hall 1.0x, exterior-pruned bake copy)  -> 1024x1024 LM + AO (dist=2.0m)

Exports:
  - tools/bake/_out_halls/hall-matched-{lm-2048,ao-2048}.png & hall-matched-uv1.{json,bin}
  - tools/bake/_out_halls/hall-mobile-{lm-1024,ao-1024}.png  & hall-mobile-uv1.{json,bin}

Run:
  "G:\\Blender\\blender.exe" --background --python tools/bake/blender_bake_halls.py
Optional CLI flags (after --):
  --only=mobile|matched|all
  --res=512
  --samples=32
"""

import json
import math
import os
import struct
import sys
import time
import bmesh
import bpy
import mathutils

ROOT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
ORIG_GLB = os.path.join(ROOT_DIR, "assets-src", "halls.orig.glb")
OUT_DIR = os.path.join(os.path.dirname(__file__), "_out_halls")

HALL_UNIFORM_SCALE = 2.13724065

# Match src/render/hall-exterior-prune.ts verbatim (in hall-local Three.js meters before scaling)
FLOOR_CLIP_Y = -0.10
CENTRAL_FLOOR_CLIP_Y = -0.65
CENTRAL_ABS_X = 22.8
CENTRAL_MIN_Z_CUT = -10.5
CENTRAL_MAX_Z_CUT = 13.5

OPAQUE_MAT_NAMES = ("MI_NRMAC_ATLAS_001SC2", "MI_NRMAC_ATLAS_000SC2")
EMISSIVE_MAT_NAMES = ("MI_Emission_ATLAS_000SC2", "MI_Emission_ATLAS_000")

# Calibrated Space City lighting constants (harmonized with blender_bake_lightmaps.py & lighting.ts)
SUN_COLOR_LINEAR = (1.0, 0.863, 0.644)  # #ffefd2 sRGB -> linear
SUN_ANGLE_DEG = 1.1
SUN_ENERGY = 2.45
WORLD_STRENGTH = 0.34
LED_STRENGTH = 3.35

HALL_SPECS = [
    {
        "key": "matched",
        "node_name": "NativeHallMatched",
        "prefix": "hall-matched",
        "world_scale": HALL_UNIFORM_SCALE,
        "tex_size": 2048,
        "island_margin": 0.006,
        "pack_margin": 0.0025,
        "ao_distance": 2.5,
        "lm_samples": 80,
        "ao_samples": 64,
        # Diagonal sun entering atrium breach + glass curtain walls
        "sun_dir_blender": mathutils.Vector((0.52, 0.56, 0.64)).normalized(),
        "cove_fill_energy": 0.50,
    },
    {
        "key": "mobile",
        "node_name": "NativeHallMobile",
        "prefix": "hall-mobile",
        "world_scale": 1.0,
        "tex_size": 1024,
        "island_margin": 0.008,
        "pack_margin": 0.0020,
        "ao_distance": 2.0,
        "lm_samples": 96,
        "ao_samples": 64,
        # Matches lighting.ts lobby sun (0.58, 0.76, -0.30) -> Blender (0.58, 0.30, 0.76)
        "sun_dir_blender": mathutils.Vector((0.58, 0.30, 0.76)).normalized(),
        "cove_fill_energy": 0.52,
    },
]


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    opts = {"only": "all", "res": 0, "samples": 0}
    for a in argv:
        if a.startswith("--only="):
            opts["only"] = a.split("=", 1)[1].strip()
        elif a.startswith("--res="):
            opts["res"] = int(a.split("=", 1)[1])
        elif a.startswith("--samples="):
            opts["samples"] = int(a.split("=", 1)[1])
    return opts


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


def is_outside_messy_south_north(tx, tz):
    return abs(tx) < CENTRAL_ABS_X and (tz < CENTRAL_MIN_Z_CUT or tz > CENTRAL_MAX_Z_CUT)


def clip_y_for(tx, tz):
    if abs(tx) < CENTRAL_ABS_X and CENTRAL_MIN_Z_CUT <= tz <= CENTRAL_MAX_Z_CUT:
        return CENTRAL_FLOOR_CLIP_Y
    return FLOOR_CLIP_Y


def is_kept_interior_face(face):
    # Blender Z-up -> Three.js Y-up: x_t = x_b, y_t = z_b, z_t = -y_b
    pts = [(v.co.x, v.co.z, -v.co.y) for v in face.verts]
    cx = sum(p[0] for p in pts) / len(pts)
    cz = sum(p[2] for p in pts) / len(pts)
    if is_outside_messy_south_north(cx, cz) or all(is_outside_messy_south_north(p[0], p[2]) for p in pts):
        return False
    clip_y = clip_y_for(cx, cz)
    max_y = max(p[1] for p in pts)
    return max_y >= clip_y


def is_removed_vending_emissive(face, node_name):
    pts = [(v.co.x, v.co.z, -v.co.y) for v in face.verts]
    cx = sum(p[0] for p in pts) / len(pts)
    cy = sum(p[1] for p in pts) / len(pts)
    cz = sum(p[2] for p in pts) / len(pts)
    # 113-tri .046 connector coffee fragment in both halls
    if -27.55 <= cx <= -26.40 and -0.05 <= cy <= 2.45 and -10.30 <= cz <= -9.10:
        return True
    # Old opening vending machine screen in NativeHallMobile (replaced by lobby-vending-cluster.glb)
    if node_name == "NativeHallMobile":
        if 22.0 <= cx <= 24.5 and -0.1 <= cy <= 2.8 and -3.5 <= cz <= -1.5:
            return True
    return False


def build_pruned_bake_objects(src_obj, node_name, world_scale):
    """Build pruned Bake_Opaque (with original mat+tri tracking) and Bake_Emissive objects."""
    mat_index_by_name = {m.name: idx for idx, m in enumerate(src_obj.data.materials) if m}
    opaque_by_name = {name: mat_index_by_name[name] for name in OPAQUE_MAT_NAMES if name in mat_index_by_name}
    emissive_by_name = {name: mat_index_by_name[name] for name in EMISSIVE_MAT_NAMES if name in mat_index_by_name}

    # Apply glTF->hall-local transform onto a temporary master copy first
    master = src_obj.copy()
    master.data = src_obj.data.copy()
    master.name = "HallMasterTemp"
    bpy.context.collection.objects.link(master)
    bpy.context.view_layer.objects.active = master
    bpy.ops.object.select_all(action="DESELECT")
    master.select_set(True)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    # Track per-material triangle indices (0..triCount-1) matching glTF primitive order 1:1
    orig_tri_counts = {}
    per_face_mat_idx = []
    per_face_tri_idx = []
    running = {}
    for p in master.data.polygons:
        mi = p.material_index
        ti = running.get(mi, 0)
        running[mi] = ti + 1
        per_face_mat_idx.append(mi)
        per_face_tri_idx.append(ti)
    for mname, mi in opaque_by_name.items():
        orig_tri_counts[mname] = running.get(mi, 0)

    # 1) Build Bake_Opaque
    bm = bmesh.new()
    bm.from_mesh(master.data)
    bm.faces.ensure_lookup_table()
    layer_mat = bm.faces.layers.int.new("orig_mat_idx")
    layer_tri = bm.faces.layers.int.new("orig_tri_idx")
    opaque_indices = set(opaque_by_name.values())

    for fi, f in enumerate(bm.faces):
        f[layer_mat] = per_face_mat_idx[fi]
        f[layer_tri] = per_face_tri_idx[fi]

    removed_opaque = 0
    kept_degen = 0
    for f in list(bm.faces):
        if f[layer_mat] not in opaque_indices:
            bm.faces.remove(f)
        elif not is_kept_interior_face(f):
            bm.faces.remove(f)
            removed_opaque += 1
        elif f.calc_area() < 1e-7:
            bm.faces.remove(f)
            kept_degen += 1

    # Remove orphaned verts/edges
    for v in list(bm.verts):
        if not v.link_faces:
            bm.verts.remove(v)

    def round_pt(co):
        return (round(co.x, 4), round(co.y, 4), round(co.z, 4))

    # Snapshot all non-degenerate kept faces (in hall-local 1x meters) before welding
    kept_pre_weld = [
        (f[layer_mat], f[layer_tri], [round_pt(v.co) for v in f.verts])
        for f in bm.faces
    ]

    # Weld duplicate vertices (glTF splits normals/UV0/colors) so contiguous walls/floors
    # form unified lightmap islands instead of 30k disconnected single-triangle fragments.
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)

    kept_opaque = len(bm.faces)
    opaque_mesh = bpy.data.meshes.new("Bake_Opaque_Mesh")
    # Preserve material slots from master so material_index stays valid until proxy assignment
    for m in master.data.materials:
        opaque_mesh.materials.append(m)
    bm.to_mesh(opaque_mesh)
    bm.free()

    bake_opaque = bpy.data.objects.new("Bake_Opaque", opaque_mesh)
    bpy.context.collection.objects.link(bake_opaque)
    if abs(world_scale - 1.0) > 1e-6:
        bake_opaque.scale = (world_scale, world_scale, world_scale)
        bpy.context.view_layer.objects.active = bake_opaque
        bpy.ops.object.select_all(action="DESELECT")
        bake_opaque.select_set(True)
        bpy.ops.object.transform_apply(scale=True)

    print(
        f"[bake:{node_name}] Opaque pruned & welded: kept={kept_opaque} tris (pre_weld={len(kept_pre_weld)}, degen_skipped={kept_degen}, exterior_removed={removed_opaque}), scale={world_scale:.4f}"
    )

    # 2) Build Bake_Emissive (retaining original material slots + UVMap + Color Attribute)
    bm_em = bmesh.new()
    bm_em.from_mesh(master.data)
    emissive_indices = set(emissive_by_name.values())
    for f in list(bm_em.faces):
        if f.material_index not in emissive_indices or not is_kept_interior_face(f) or is_removed_vending_emissive(f, node_name):
            bm_em.faces.remove(f)
    for v in list(bm_em.verts):
        if not v.link_faces:
            bm_em.verts.remove(v)

    kept_em = len(bm_em.faces)
    em_mesh = bpy.data.meshes.new("Bake_Emissive_Mesh")
    for m in master.data.materials:
        em_mesh.materials.append(m)
    bm_em.to_mesh(em_mesh)
    bm_em.free()

    bake_emissive = bpy.data.objects.new("Bake_Emissive", em_mesh)
    bpy.context.collection.objects.link(bake_emissive)
    if abs(world_scale - 1.0) > 1e-6:
        bake_emissive.scale = (world_scale, world_scale, world_scale)
        bpy.context.view_layer.objects.active = bake_emissive
        bpy.ops.object.select_all(action="DESELECT")
        bake_emissive.select_set(True)
        bpy.ops.object.transform_apply(scale=True)

    print(f"[bake:{node_name}] Emissive kept: {kept_em} tris")

    # Clean up temporary master
    bpy.data.objects.remove(master, do_unlink=True)

    return bake_opaque, bake_emissive, opaque_by_name, orig_tri_counts, emissive_by_name, kept_pre_weld


def unwrap_opaque_uv1(obj, island_margin, pack_margin):
    mesh = obj.data
    uv_light = mesh.uv_layers.new(name="UVMap_Light")
    mesh.uv_layers.active = uv_light
    uv_light.active_render = True

    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)

    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_mode(type="FACE")
    bpy.ops.mesh.select_all(action="SELECT")
    t_uv = time.time()
    print(f"[bake] Smart UV Projecting {len(mesh.polygons)} welded opaque faces (smart_margin={island_margin}, pack_margin={pack_margin})...")
    bpy.ops.uv.smart_project(
        angle_limit=math.radians(75.0),
        margin_method="SCALED",
        island_margin=island_margin,
        area_weight=0.0,
        correct_aspect=True,
        scale_to_bounds=True,
    )

    area = next((a for a in bpy.context.screen.areas if a.type != "PROPERTIES"), bpy.context.screen.areas[0])
    old_ui = area.ui_type
    area.ui_type = "UV"
    win_reg = next(r for r in area.regions if r.type == "WINDOW")
    with bpy.context.temp_override(area=area, region=win_reg):
        bpy.context.scene.tool_settings.use_uv_select_sync = True
        bpy.ops.uv.pack_islands(
            rotate=True,
            rotate_method="ANY",
            margin_method="FRACTION",
            margin=pack_margin,
            shape_method="CONCAVE",
        )
    area.ui_type = old_ui
    bpy.ops.object.mode_set(mode="OBJECT")

    mesh = obj.data
    uv_light = mesh.uv_layers["UVMap_Light"]
    min_u, max_u, min_v, max_v = 9.0, -9.0, 9.0, -9.0
    total_area = 0.0
    for p in mesh.polygons:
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
        f"[bake] UVMap_Light packed in {time.time() - t_uv:.1f}s: u=[{min_u:.4f}, {max_u:.4f}], v=[{min_v:.4f}, {max_v:.4f}], coverage={total_area * 100:.1f}%"
    )
    if max_u > 1.01 or min_u < -0.01 or total_area < 0.05:
        raise RuntimeError(f"UVMap_Light packing collapsed or overflowed: u=[{min_u:.4f},{max_u:.4f}], cov={total_area*100:.1f}%")
    return uv_light


def export_uv1_data(bake_opaque, prefix, node_name, opaque_by_name, orig_tri_counts, kept_pre_weld, world_scale):
    mesh = bake_opaque.data
    uv_light = mesh.uv_layers["UVMap_Light"]
    mat_attr = mesh.attributes.get("orig_mat_idx")
    tri_attr = mesh.attributes.get("orig_tri_idx")
    if mat_attr is None or tri_attr is None:
        raise RuntimeError("Missing orig_mat_idx / orig_tri_idx face attributes on Bake_Opaque")

    # Initialize full-size loop UV buffers (0.0 for pruned/degenerate faces -> zero extra seam splits)
    buffers_by_mat_idx = {}
    for mat_name, mat_idx in opaque_by_name.items():
        tc = orig_tri_counts[mat_name]
        buffers_by_mat_idx[mat_idx] = [0.0] * (tc * 6)

    inv_scale = 1.0 / world_scale
    surviving_tri_keys = {}
    surviving_ids = set()
    mapped_counts = {mat_idx: 0 for mat_idx in opaque_by_name.values()}

    for fi, p in enumerate(mesh.polygons):
        if len(p.loop_indices) != 3:
            raise RuntimeError(f"Expected triangles on Bake_Opaque, got {len(p.loop_indices)}-gon")
        mi = mat_attr.data[fi].value
        ti = tri_attr.data[fi].value
        surviving_ids.add((mi, ti))
        buf = buffers_by_mat_idx[mi]
        base = ti * 6
        pt_to_uv = {}
        for k, li in enumerate(p.loop_indices):
            uv = uv_light.data[li].uv
            u_clamped = min(1.0, max(0.0, float(uv.x)))
            v_clamped = min(1.0, max(0.0, 1.0 - float(uv.y)))
            buf[base + k * 2] = u_clamped
            buf[base + k * 2 + 1] = v_clamped
            co = mesh.vertices[p.vertices[k]].co
            pt = (round(co.x * inv_scale, 4), round(co.y * inv_scale, 4), round(co.z * inv_scale, 4))
            pt_to_uv[pt] = (u_clamped, v_clamped)
        tri_key = tuple(sorted(pt_to_uv.keys()))
        if tri_key not in surviving_tri_keys:
            surviving_tri_keys[tri_key] = pt_to_uv
        mapped_counts[mi] += 1

    # Propagate UV1 to any overlapping twin faces collapsed by remove_doubles
    twin_copied = 0
    for mi, ti, pts3 in kept_pre_weld:
        if (mi, ti) in surviving_ids:
            continue
        tri_key = tuple(sorted(pts3))
        pt_to_uv = surviving_tri_keys.get(tri_key)
        if not pt_to_uv:
            continue
        buf = buffers_by_mat_idx[mi]
        base = ti * 6
        for k, pt in enumerate(pts3):
            u_c, v_c = pt_to_uv.get(pt, (0.0, 0.0))
            buf[base + k * 2] = u_c
            buf[base + k * 2 + 1] = v_c
        mapped_counts[mi] += 1
        twin_copied += 1

    print(f"[bake:{node_name}] UV1 mapped: surviving={len(surviving_ids)}, twin_copied={twin_copied}")

    os.makedirs(OUT_DIR, exist_ok=True)
    bin_path = os.path.join(OUT_DIR, f"{prefix}-uv1.bin")
    json_path = os.path.join(OUT_DIR, f"{prefix}-uv1.json")

    meta = {"variant": node_name, "primitives": []}
    offset = 0
    with open(bin_path, "wb") as bf:
        for mat_name, mat_idx in opaque_by_name.items():
            tc = orig_tri_counts[mat_name]
            arr = buffers_by_mat_idx[mat_idx]
            packed = struct.pack(f"<{len(arr)}f", *arr)
            bf.write(packed)
            meta["primitives"].append(
                {
                    "material": mat_name,
                    "triCount": tc,
                    "mappedTris": mapped_counts[mat_idx],
                    "loopCount": tc * 3,
                    "byteOffset": offset,
                    "byteLength": len(packed),
                }
            )
            offset += len(packed)

    with open(json_path, "w", encoding="utf-8") as jf:
        json.dump(meta, jf, indent=2)
    print(f"[bake:{node_name}] Exported UV1 stream ({offset} bytes) to {bin_path}")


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


def make_textured_emissive_material(src_mat, uv_name, color_attr_name, strength):
    """Build an Emission material using the source material's atlas image & vertex color on UV0."""
    img = None
    if src_mat and src_mat.use_nodes:
        for n in src_mat.node_tree.nodes:
            if n.type == "TEX_IMAGE" and n.image is not None:
                img = n.image
                break

    mat = bpy.data.materials.new(f"Bake_Emit_{src_mat.name if src_mat else 'Default'}")
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    emit = nt.nodes.new("ShaderNodeEmission")
    emit.inputs["Strength"].default_value = strength
    nt.links.new(emit.outputs["Emission"], out.inputs["Surface"])

    tint = nt.nodes.new("ShaderNodeMix")
    tint.data_type = "RGBA"
    tint.blend_type = "MULTIPLY"
    tint.inputs["Factor"].default_value = 1.0
    tint.inputs[7].default_value = (0.90, 0.97, 1.0, 1.0)

    if img is not None:
        uv_node = nt.nodes.new("ShaderNodeUVMap")
        uv_node.uv_map = uv_name
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.image = img
        nt.links.new(uv_node.outputs["UV"], tex.inputs["Vector"])

        if color_attr_name:
            vc = nt.nodes.new("ShaderNodeAttribute")
            vc.attribute_name = color_attr_name
            mul_vc = nt.nodes.new("ShaderNodeMix")
            mul_vc.data_type = "RGBA"
            mul_vc.blend_type = "MULTIPLY"
            mul_vc.inputs["Factor"].default_value = 1.0
            nt.links.new(tex.outputs["Color"], mul_vc.inputs[6])
            nt.links.new(vc.outputs["Color"], mul_vc.inputs[7])
            nt.links.new(mul_vc.outputs[2], tint.inputs[6])
        else:
            nt.links.new(tex.outputs["Color"], tint.inputs[6])
        nt.links.new(tint.outputs[2], emit.inputs["Color"])
    else:
        emit.inputs["Color"].default_value = (0.90, 0.97, 1.0, 1.0)
    return mat


def setup_world_and_sun(scene, sun_dir, ao_distance, cove_fill_energy):
    world = bpy.data.worlds.new("SpaceCityHallBakeWorld")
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
    cr.elements[0].color = (0.08, 0.11, 0.16, 1.0)
    e_mid = cr.elements.new(0.48)
    e_mid.color = (0.42, 0.60, 0.86, 1.0)
    cr.elements[-1].position = 0.85
    cr.elements[-1].color = (0.26, 0.50, 0.90, 1.0)

    map_z = nt.nodes.new("ShaderNodeMapRange")
    map_z.inputs["From Min"].default_value = -1.0
    map_z.inputs["From Max"].default_value = 1.0
    nt.links.new(sep.outputs["Z"], map_z.inputs["Value"])
    nt.links.new(map_z.outputs["Result"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], bg.inputs["Color"])
    nt.links.new(bg.outputs["Background"], out.inputs["Surface"])

    world.light_settings.distance = ao_distance

    sun_data = bpy.data.lights.new("HallSun", type="SUN")
    sun_data.color = SUN_COLOR_LINEAR
    sun_data.energy = SUN_ENERGY
    sun_data.angle = math.radians(SUN_ANGLE_DEG)
    sun_obj = bpy.data.objects.new("HallSun", sun_data)
    scene.collection.objects.link(sun_obj)
    sun_obj.rotation_euler = sun_dir.to_track_quat("Z", "Y").to_euler()

    # Subtle cool-sky indirect skylight fill matching Space City atrium bounce
    if cove_fill_energy > 0:
        fill_data = bpy.data.lights.new("HallSkyBounce", type="SUN")
        fill_data.color = (0.52, 0.74, 0.98)
        fill_data.energy = cove_fill_energy
        fill_data.angle = math.radians(45.0)
        fill_obj = bpy.data.objects.new("HallSkyBounce", fill_data)
        scene.collection.objects.link(fill_obj)
        fill_obj.rotation_euler = mathutils.Vector((-0.35, -0.45, 0.82)).normalized().to_track_quat("Z", "Y").to_euler()

    return sun_obj


def configure_cycles(scene):
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.adaptive_threshold = 0.012
    scene.cycles.use_denoising = True
    scene.cycles.denoiser = "OPENIMAGEDENOISE"
    scene.cycles.denoising_input_passes = "RGB_ALBEDO_NORMAL"
    scene.cycles.max_bounces = 6
    scene.cycles.diffuse_bounces = 4
    scene.cycles.glossy_bounces = 2
    scene.cycles.transmission_bounces = 4
    scene.cycles.transparent_max_bounces = 8
    scene.cycles.sample_clamp_indirect = 5.0

    scene.view_settings.view_transform = "Standard"
    scene.view_settings.look = "None"
    scene.view_settings.exposure = 0.0
    scene.view_settings.gamma = 1.0

    scene.render.bake.use_selected_to_active = False
    scene.render.bake.use_clear = False
    scene.render.bake.margin = 16
    scene.render.bake.margin_type = "EXTEND"


def log_image_stats(label, img):
    px = list(img.pixels)
    # Stride sampling on large images keeps stat reporting instant while remaining exact for distribution
    stride = 16 if len(px) > 4_000_000 else 4
    rgb = []
    for i in range(0, len(px), stride):
        rgb.append((px[i] + px[i + 1] + px[i + 2]) / 3.0)
    rgb.sort()
    n = len(rgb)
    mean_v = sum(rgb) / max(1, n)
    p10 = rgb[int(n * 0.10)]
    p50 = rgb[n // 2]
    p90 = rgb[int(n * 0.90)]
    p95 = rgb[int(n * 0.95)]
    p99 = rgb[int(n * 0.99)]
    mx = rgb[-1]
    clipped = sum(1 for v in rgb if v > 0.999)
    print(
        f"[bake] {label} stats: min={rgb[0]:.4f}, p10={p10:.4f}, p50={p50:.4f}, mean={mean_v:.4f}, p90={p90:.4f}, p95={p95:.4f}, p99={p99:.4f}, max={mx:.4f}, clipped={clipped}/{n}"
    )


def save_image(img, out_path):
    img.file_format = "PNG"
    img.filepath_raw = out_path
    img.save()
    print(f"[bake] Saved {out_path}")


def bake_variant(spec, opts):
    t0 = time.time()
    ensure_clean_scene()
    if not os.path.exists(ORIG_GLB):
        raise FileNotFoundError(f"Missing {ORIG_GLB}")

    bpy.ops.import_scene.gltf(filepath=ORIG_GLB)
    node_name = spec["node_name"]
    prefix = spec["prefix"]
    tex_size = opts["res"] if opts["res"] > 0 else spec["tex_size"]
    lm_samples = opts["samples"] if opts["samples"] > 0 else spec["lm_samples"]
    ao_samples = opts["samples"] if opts["samples"] > 0 else spec["ao_samples"]

    src_obj = bpy.data.objects.get(node_name)
    if src_obj is None:
        raise RuntimeError(f"{node_name} not found in {ORIG_GLB}")

    bake_opaque, bake_emissive, opaque_by_name, orig_tri_counts, emissive_by_name, kept_pre_weld = build_pruned_bake_objects(
        src_obj, node_name, spec["world_scale"]
    )

    # Remove all other imported objects so BVH stays lean
    for obj in list(bpy.data.objects):
        if obj not in (bake_opaque, bake_emissive):
            bpy.data.objects.remove(obj, do_unlink=True)

    # Unwrap UVMap_Light across all opaque interior polygons of this hall variant
    uv_light = unwrap_opaque_uv1(bake_opaque, spec["island_margin"], spec["pack_margin"])
    export_uv1_data(
        bake_opaque, prefix, node_name, opaque_by_name, orig_tri_counts, kept_pre_weld, spec["world_scale"]
    )

    # Create bake images with pre-filled neutral gutters (avoids black bleed on mipmaps/downscales)
    lm_img = bpy.data.images.new(f"{prefix}_lm", width=tex_size, height=tex_size, alpha=False, float_buffer=True)
    lm_img.colorspace_settings.name = "sRGB"
    lm_img.pixels.foreach_set([0.22, 0.30, 0.44, 1.0] * (tex_size * tex_size))

    ao_img = bpy.data.images.new(f"{prefix}_ao", width=tex_size, height=tex_size, alpha=False, float_buffer=False)
    ao_img.colorspace_settings.name = "Non-Color"
    ao_img.pixels.foreach_set([1.0, 1.0, 1.0, 1.0] * (tex_size * tex_size))

    proxy_target_mat = make_proxy_material("Proxy_Target", target_image=lm_img)
    bake_opaque.data.materials.clear()
    bake_opaque.data.materials.append(proxy_target_mat)
    for p in bake_opaque.data.polygons:
        p.material_index = 0

    # Replace emissive materials with textured UV0 emission shaders
    uv0_name = bake_emissive.data.uv_layers[0].name if bake_emissive.data.uv_layers else "UVMap"
    color_attr_name = bake_emissive.data.color_attributes[0].name if bake_emissive.data.color_attributes else ""
    new_em_mats = {}
    for idx, src_mat in enumerate(list(bake_emissive.data.materials)):
        if src_mat and src_mat.name in emissive_by_name:
            if src_mat.name not in new_em_mats:
                new_em_mats[src_mat.name] = make_textured_emissive_material(
                    src_mat, uv0_name, color_attr_name, LED_STRENGTH
                )
            bake_emissive.data.materials[idx] = new_em_mats[src_mat.name]

    # Add subtle interior ceiling soft bounce / cove emissive cards so enclosed atrium & side rooms
    # retain realistic Space City interior illumination without crushing corners
    scene = bpy.context.scene
    setup_world_and_sun(scene, spec["sun_dir_blender"], spec["ao_distance"], spec["cove_fill_energy"])
    configure_cycles(scene)

    # Ensure UVMap_Light is active render target on bake_opaque
    bake_opaque.data.uv_layers.active = uv_light
    uv_light.active_render = True

    bpy.context.view_layer.objects.active = bake_opaque
    bpy.ops.object.select_all(action="DESELECT")
    bake_opaque.select_set(True)

    os.makedirs(OUT_DIR, exist_ok=True)

    # 1) Lightmap Bake (Direct + Indirect irradiance)
    scene.cycles.samples = lm_samples
    t_lm = time.time()
    print(f"[bake:{node_name}] Baking {tex_size}x{tex_size} lightmap ({lm_samples} samples, OIDN)...")
    bpy.ops.object.bake(type="DIFFUSE", pass_filter={"DIRECT", "INDIRECT"})
    print(f"[bake:{node_name}] Lightmap baked in {time.time() - t_lm:.1f}s")
    log_image_stats(f"{prefix}-lm", lm_img)
    save_image(lm_img, os.path.join(OUT_DIR, f"{prefix}-lm-{tex_size}.png"))

    # 2) AO Bake
    tex_node = next(n for n in proxy_target_mat.node_tree.nodes if n.type == "TEX_IMAGE")
    tex_node.image = ao_img
    scene.cycles.samples = ao_samples
    t_ao = time.time()
    print(f"[bake:{node_name}] Baking {tex_size}x{tex_size} AO ({ao_samples} samples, dist={spec['ao_distance']}m)...")
    bpy.ops.object.bake(type="AO")
    print(f"[bake:{node_name}] AO baked in {time.time() - t_ao:.1f}s")
    log_image_stats(f"{prefix}-ao", ao_img)
    save_image(ao_img, os.path.join(OUT_DIR, f"{prefix}-ao-{tex_size}.png"))

    print(f"[bake:{node_name}] Variant finished in {time.time() - t0:.1f}s")


def main():
    opts = parse_args()
    for spec in HALL_SPECS:
        if opts["only"] != "all" and spec["key"] != opts["only"]:
            continue
        bake_variant(spec, opts)


if __name__ == "__main__":
    main()
