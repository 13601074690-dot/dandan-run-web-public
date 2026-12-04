"""Headless Blender 5.2 LTS Cycles Lightmap + AO Baker for OriginalApproachE & OriginalApproachF (W4b).

Run:
  "G:\\Blender\\blender.exe" --background --python tools/bake/blender_bake_approaches.py
"""

import json
import math
import os
import struct
import time
import bmesh
import bpy
import mathutils

ROOT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
ORIG_GLB = os.path.join(ROOT_DIR, "assets-src", "original-approaches.orig.glb")
HALLS_GLB = os.path.join(ROOT_DIR, "public", "assets", "architecture", "halls.glb")
DOOR_GLB = os.path.join(ROOT_DIR, "public", "assets", "architecture", "side-room-door-leaf.glb")
OUT_DIR = os.path.join(os.path.dirname(__file__), "_out_approaches")

HALL_UNIFORM_SCALE = 2.13724065
WALKWAY_SOFFIT_WORLD = 5.32 + 1.8  # 7.12m world -> ~3.3314m in local hall coords

TEX_SIZE = 1024
LM_SAMPLES = 96
AO_SAMPLES = 96
AO_DISTANCE = 2.0
SUN_ENERGY = 2.15
SUN_ANGLE_DEG = 0.65
WORLD_STRENGTH = 0.24
LED_STRENGTH = 1.15
SUN_COLOR_LINEAR = (1.0, 0.863, 0.644)  # #ffefd2 sRGB -> linear

OPAQUE_MAT_NAMES = ("MI_NRMAC_ATLAS_000SC2", "MI_NRMAC_ATLAS_001SC2")
LED_MAT_NAME = "MI_Emission_ATLAS_000SC2 2"

APPROACH_SPECS = [
    {
        "root_name": "OriginalApproachE",
        "key": "approach-e",
        # Glass at x = -23.52 (+X side of walkway). Matches runtime outgoing sun (+0.88, +0.42, +0.22) in glTF Y-up:
        # Blender Z-up (x_b = x_g, y_b = -z_g, z_b = y_g) -> (+0.88, -0.22, +0.42)
        "sun_dir_blender": mathutils.Vector((0.88, -0.22, 0.42)).normalized(),
        "sign_z_blender_y": 1.0,  # E spans y_b in [+10.26, +32.50]
    },
    {
        "root_name": "OriginalApproachF",
        "key": "approach-f",
        # Glass at x = +23.52 (-X side of walkway). Matches runtime outgoing sun (-0.88, +0.42, -0.22) in glTF Y-up:
        # Blender Z-up -> (-0.88, +0.22, +0.42)
        "sun_dir_blender": mathutils.Vector((-0.88, 0.22, 0.42)).normalized(),
        "sign_z_blender_y": -1.0,  # F spans y_b in [-32.50, -10.27]
    },
]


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


def get_material_name(obj):
    if obj.type != "MESH" or not obj.data.materials:
        return ""
    mat = obj.data.materials[0]
    return mat.name if mat else ""


def is_coffee_machine(obj):
    src = str(obj.get("sourceObject", obj.name))
    return src.lower().startswith("sm-h-government-office-coffeemachine-01")


def unwrap_group_band(objs, u0, u1, v0, v1, angle_deg, margin, shape_method):
    """Weld a temporary bmesh copy of `objs`, smart-project + pack into [u0,u1]x[v0,v1],
    and transfer exact loop UVs back onto each original object's `UVMap_Light`."""
    if not objs:
        return 0.0

    # Ensure each original object has UVMap_Light
    for o in objs:
        uv_layer = o.data.uv_layers.get("UVMap_Light")
        if uv_layer is None:
            uv_layer = o.data.uv_layers.new(name="UVMap_Light")
        o.data.uv_layers.active = uv_layer
        uv_layer.active_render = True

    bm = bmesh.new()
    obj_layer = bm.faces.layers.int.new("orig_obj")
    poly_layer = bm.faces.layers.int.new("orig_poly")
    orig_tri_cos = {}

    for obj_idx, o in enumerate(objs):
        mw = o.matrix_world
        mesh = o.data
        for p_idx, p in enumerate(mesh.polygons):
            if len(p.loop_indices) != 3:
                raise RuntimeError(f"Expected triangles in {o.name}, got {len(p.loop_indices)}-gon")
            cos = [mw @ mesh.vertices[mesh.loops[li].vertex_index].co for li in p.loop_indices]
            verts = [bm.verts.new(co) for co in cos]
            try:
                f = bm.faces.new(verts)
            except ValueError:
                continue
            f[obj_layer] = obj_idx
            f[poly_layer] = p_idx
            orig_tri_cos[(obj_idx, p_idx)] = cos

    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)

    helper_mesh = bpy.data.meshes.new("_uv_helper_mesh")
    bm.to_mesh(helper_mesh)
    bm.free()

    helper_obj = bpy.data.objects.new("_uv_helper_obj", helper_mesh)
    bpy.context.collection.objects.link(helper_obj)
    helper_mesh.uv_layers.new(name="UVMap_Light")
    helper_mesh.uv_layers.active = helper_mesh.uv_layers["UVMap_Light"]

    bpy.context.view_layer.objects.active = helper_obj
    bpy.ops.object.select_all(action="DESELECT")
    helper_obj.select_set(True)

    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_mode(type="FACE")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(
        angle_limit=math.radians(angle_deg),
        margin_method="FRACTION",
        island_margin=margin,
        area_weight=0.0,
        correct_aspect=True,
        scale_to_bounds=False,
    )
    area = next((a for a in bpy.context.screen.areas if a.type != "PROPERTIES"), bpy.context.screen.areas[0])
    old_ui = area.ui_type
    area.ui_type = "UV"
    win_reg = next(r for r in area.regions if r.type == "WINDOW")
    with bpy.context.temp_override(area=area, region=win_reg):
        bpy.context.scene.tool_settings.use_uv_select_sync = True
        bpy.ops.uv.select_all(action="SELECT")
        bpy.ops.uv.pack_islands(
            rotate=True,
            rotate_method="ANY",
            margin_method="FRACTION",
            margin=margin,
            shape_method=shape_method,
        )
    area.ui_type = old_ui
    bpy.ops.object.mode_set(mode="OBJECT")

    # Rescale from [0,1]^2 into [u0,u1] x [v0,v1] and read back via bmesh tags
    bm_out = bmesh.new()
    bm_out.from_mesh(helper_mesh)
    obj_layer_out = bm_out.faces.layers.int.get("orig_obj")
    poly_layer_out = bm_out.faces.layers.int.get("orig_poly")
    uv_layer_out = bm_out.loops.layers.uv.get("UVMap_Light")

    su = u1 - u0
    sv = v1 - v0
    mapped_faces = {}
    uv_area = 0.0

    for f in bm_out.faces:
        o_idx = f[obj_layer_out]
        p_idx = f[poly_layer_out]
        if len(f.loops) != 3:
            continue
        pairs = []
        tri_uvs = []
        for loop in f.loops:
            uv = loop[uv_layer_out].uv
            u = min(1.0, max(0.0, u0 + uv.x * su))
            v = min(1.0, max(0.0, v0 + uv.y * sv))
            pairs.append((loop.vert.co.copy(), (u, v)))
            tri_uvs.append((u, v))
        mapped_faces[(o_idx, p_idx)] = pairs
        uv_area += abs(
            sum(
                tri_uvs[i][0] * tri_uvs[(i + 1) % 3][1] - tri_uvs[(i + 1) % 3][0] * tri_uvs[i][1]
                for i in range(3)
            )
            * 0.5
        )

    bm_out.free()
    bpy.data.objects.remove(helper_obj, do_unlink=True)
    bpy.data.meshes.remove(helper_mesh)

    # Transfer corner UVs onto each original object by matching 3 triangle corners
    perms = ((0, 1, 2), (0, 2, 1), (1, 0, 2), (1, 2, 0), (2, 0, 1), (2, 1, 0))
    fallback_uv = (0.5 * (u0 + u1), 0.5 * (v0 + v1))
    collapsed_count = 0

    surviving_pts = []
    for pairs in mapped_faces.values():
        for co, uv in pairs:
            surviving_pts.append((co, uv))
    kd = mathutils.kdtree.KDTree(len(surviving_pts))
    for i, (co, _) in enumerate(surviving_pts):
        kd.insert(co, i)
    kd.balance()

    for obj_idx, o in enumerate(objs):
        mesh = o.data
        uv_layer = mesh.uv_layers["UVMap_Light"]
        for p_idx, p in enumerate(mesh.polygons):
            pairs = mapped_faces.get((obj_idx, p_idx))
            if pairs is None:
                collapsed_count += 1
                orig_cos = orig_tri_cos.get((obj_idx, p_idx))
                if orig_cos and surviving_pts:
                    _, idx, _ = kd.find(orig_cos[0])
                    pt_uv = surviving_pts[idx][1]
                else:
                    pt_uv = fallback_uv
                for li in p.loop_indices:
                    uv_layer.data[li].uv = pt_uv
                continue
            orig_cos = orig_tri_cos[(obj_idx, p_idx)]
            best_perm = perms[0]
            best_err = float("inf")
            for perm in perms:
                err = sum((orig_cos[i] - pairs[perm[i]][0]).length_squared for i in range(3))
                if err < best_err:
                    best_err = err
                    best_perm = perm
            for i, li in enumerate(p.loop_indices):
                uv_layer.data[li].uv = pairs[best_perm[i]][1]

    if collapsed_count > 0:
        print(f"[bake] Note: {collapsed_count} sub-0.01mm degenerate tris matched via KDTree nearest UV")
    return uv_area


def unwrap_approach_uv1(approach_key, opaque_objs):
    if approach_key == "approach-e":
        main_and_props = [o for o in opaque_objs if "Line" not in o.name]
        line_objs = [o for o in opaque_objs if "Line" in o.name]
        cov1 = unwrap_group_band(main_and_props, 0.0, 1.0, 0.24, 1.0, 78.0, 0.011, "CONCAVE")
        cov2 = unwrap_group_band(line_objs, 0.0, 1.0, 0.0, 0.22, 78.0, 0.006, "CONVEX")
        cov = cov1 + cov2
    else:
        main_arch = [o for o in opaque_objs if o.get("structural", False) and "Line" not in o.name]
        line_objs = [o for o in opaque_objs if "Line" in o.name]
        props = [o for o in opaque_objs if not o.get("structural", False)]
        cov1 = unwrap_group_band(main_arch, 0.0, 1.0, 0.32, 1.0, 78.0, 0.012, "CONCAVE")
        cov2 = unwrap_group_band(line_objs, 0.0, 0.42, 0.0, 0.30, 78.0, 0.005, "CONVEX")
        cov3 = unwrap_group_band(props, 0.44, 1.0, 0.0, 0.30, 86.0, 0.004, "CONVEX")
        cov = cov1 + cov2 + cov3

    min_u, max_u, min_v, max_v = 9.0, -9.0, 9.0, -9.0
    for o in opaque_objs:
        uv_layer = o.data.uv_layers["UVMap_Light"]
        for d in uv_layer.data:
            u, v = float(d.uv.x), float(d.uv.y)
            if math.isnan(u) or math.isnan(v):
                raise RuntimeError(f"NaN UV detected in {o.name}")
            min_u = min(min_u, u)
            max_u = max(max_u, u)
            min_v = min(min_v, v)
            max_v = max(max_v, v)

    print(
        f"[bake] {approach_key} UVMap_Light ({len(opaque_objs)} meshes): bounds=([{min_u:.4f},{max_u:.4f}], [{min_v:.4f},{max_v:.4f}]), coverage={cov * 100:.1f}%"
    )


def make_proxy_material(name, base_color=(0.85, 0.85, 0.85, 1.0), target_image=None):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Base Color"].default_value = base_color
    bsdf.inputs["Roughness"].default_value = 0.9
    bsdf.inputs["Specular IOR Level"].default_value = 0.0
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    if target_image is not None:
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.image = target_image
        nt.nodes.active = tex
    return mat


def make_emissive_material(name, strength=LED_STRENGTH):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    emit = nt.nodes.new("ShaderNodeEmission")
    emit.inputs["Color"].default_value = (0.90, 0.97, 1.0, 1.0)
    emit.inputs["Strength"].default_value = strength
    nt.links.new(emit.outputs["Emission"], out.inputs["Surface"])
    return mat


def setup_world_and_sun(scene, sun_dir_blender):
    world = scene.world
    if world is None:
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

    for obj in list(bpy.data.objects):
        if obj.type == "LIGHT":
            bpy.data.objects.remove(obj, do_unlink=True)

    sun_data = bpy.data.lights.new("ApproachSun", type="SUN")
    sun_data.color = SUN_COLOR_LINEAR
    sun_data.energy = SUN_ENERGY
    sun_data.angle = math.radians(SUN_ANGLE_DEG)
    sun_obj = bpy.data.objects.new("ApproachSun", sun_data)
    scene.collection.objects.link(sun_obj)
    sun_obj.rotation_euler = sun_dir_blender.to_track_quat("Z", "Y").to_euler()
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


def log_image_stats(label, img):
    px = list(img.pixels)
    rgb = [px[i] for i in range(len(px)) if (i % 4) < 3]
    rgb.sort()
    n = len(rgb)
    mean_v = sum(rgb) / max(1, n)
    p50 = rgb[n // 2]
    p95 = rgb[int(n * 0.95)]
    p99 = rgb[int(n * 0.99)]
    mx = rgb[-1]
    clipped = sum(1 for v in rgb if v > 0.999)
    print(
        f"[bake] {label} linear stats: min={rgb[0]:.4f}, mean={mean_v:.4f}, p50={p50:.4f}, p95={p95:.4f}, p99={p99:.4f}, max={mx:.4f}, clipped={clipped}/{n}"
    )


def save_image(img, out_path):
    img.file_format = "PNG"
    img.filepath_raw = out_path
    img.save()
    print(f"[bake] Saved {out_path}")


def add_proxy_box(name, cx, cy, cz, sx, sy, sz, mat):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co.x = cx + v.co.x * sx
        v.co.y = cy + v.co.y * sy
        v.co.z = cz + v.co.z * sz
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    obj.data.materials.append(mat)
    bpy.context.collection.objects.link(obj)
    return obj


def build_hall_port_proxy(proxy_mat):
    """Extract interior opaque hall faces (|y| <= 10.24) + closed side room door as Proxy_Neighbor."""
    created = []
    if os.path.exists(HALLS_GLB):
        before = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=HALLS_GLB)
        imported = [o for o in bpy.data.objects if o not in before]
        hall = bpy.data.objects.get("NativeHallMatched")
        if hall is not None:
            keep_mats = {
                i
                for i, m in enumerate(hall.data.materials)
                if m and m.name in ("MI_NRMAC_ATLAS_000SC2", "MI_NRMAC_ATLAS_001SC2", "MI_Emission_ATLAS_000SC2")
            }
            mw = hall.matrix_world
            bm = bmesh.new()
            src = hall.data
            for p in src.polygons:
                if p.material_index not in keep_mats:
                    continue
                c = mw @ p.center
                if abs(c.x) <= 33.5 and abs(c.y) <= 10.24 and -0.6 <= c.z <= 7.0:
                    verts = [bm.verts.new(mw @ src.vertices[vi].co) for vi in p.vertices]
                    try:
                        bm.faces.new(verts)
                    except ValueError:
                        pass
            bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
            mesh = bpy.data.meshes.new("Proxy_HallInterior")
            bm.to_mesh(mesh)
            bm.free()
            obj = bpy.data.objects.new("Proxy_HallInterior", mesh)
            obj.data.materials.append(proxy_mat)
            bpy.context.collection.objects.link(obj)
            created.append(obj)
        for o in imported:
            bpy.data.objects.remove(o, do_unlink=True)

    if os.path.exists(DOOR_GLB):
        before = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=DOOR_GLB)
        imported = [o for o in bpy.data.objects if o not in before]
        for o in imported:
            if o.type == "MESH":
                dup = o.copy()
                dup.data = o.data.copy()
                dup.name = "Proxy_SideRoomDoor"
                dup.matrix_world = o.matrix_world.copy()
                dup.data.materials.clear()
                dup.data.materials.append(proxy_mat)
                bpy.context.collection.objects.link(dup)
                created.append(dup)
        for o in imported:
            bpy.data.objects.remove(o, do_unlink=True)

    # Interior far hall cap at y = 0 so sky never enters from opposite side of hall
    created.append(add_proxy_box("Proxy_HallCoreCap", 0.0, 0.0, 3.0, 68.0, 0.5, 7.0, proxy_mat))
    return created


def build_approach_proxies(approach_key, proxy_mat, glass_backing_mat):
    """Build non-baked occluders matching runtime connectors & outer wall backing."""
    proxies = []
    soffit_local = WALKWAY_SOFFIT_WORLD / HALL_UNIFORM_SCALE  # ~3.3314m

    if approach_key == "approach-e":
        # E: x in [-32.42..-23.35], walkway center x=-25.54, glass at x=-23.52, far end y_b=+32.50
        # 1) Upper bulkhead closure at y_b = +32.50 (hall-port--1-upper-closure)
        proxies.append(add_proxy_box("Proxy_E_Bulkhead", -25.54, 32.55, (soffit_local + 5.7) * 0.5, 4.6, 0.25, 5.7 - soffit_local, proxy_mat))
        # 2) Corridor continuation (y_b = +32.55 .. +46.55): floor, ceiling, solid outer wall, far cap, glass-side curb + mullions
        proxies.append(add_proxy_box("Proxy_E_CorrFloor", -25.54, 39.55, -0.1, 4.5, 14.0, 0.2, proxy_mat))
        proxies.append(add_proxy_box("Proxy_E_CorrCeil", -25.54, 39.55, soffit_local + 0.15, 4.5, 14.0, 0.3, proxy_mat))
        proxies.append(add_proxy_box("Proxy_E_CorrBackWall", -27.68, 39.55, soffit_local * 0.5, 0.25, 14.0, soffit_local, proxy_mat))
        proxies.append(add_proxy_box("Proxy_E_CorrFarCap", -25.54, 46.45, soffit_local * 0.5, 4.5, 0.3, soffit_local, proxy_mat))
        proxies.append(add_proxy_box("Proxy_E_CorrCurb", -23.52, 39.55, 0.28, 0.2, 14.0, 0.56, proxy_mat))
        for my in (35.5, 40.0, 44.5):
            proxies.append(add_proxy_box(f"Proxy_E_CorrMullion_{my:.0f}", -23.52, my, soffit_local * 0.5, 0.16, 0.16, soffit_local, proxy_mat))
    else:
        # F: x in [+23.35..+32.40], walkway center x=+25.54, glass at x=+23.52, far end y_b=-32.50
        # 1) Patterned glass backing closing the broken outer wall breach at x=32.52, y_b=-16.5, z_b=3.2
        proxies.append(add_proxy_box("Proxy_F_PatternedGlassBacking", 32.52, -16.5, 3.2, 0.12, 16.0, 7.0, glass_backing_mat))
        # 2) Upper bulkhead closure at y_b = -32.50 (hall-port-1-upper-closure)
        proxies.append(add_proxy_box("Proxy_F_Bulkhead", 25.54, -32.55, (soffit_local + 5.7) * 0.5, 4.6, 0.25, 5.7 - soffit_local, proxy_mat))
        # 3) Corridor continuation (y_b = -32.55 .. -46.55)
        proxies.append(add_proxy_box("Proxy_F_CorrFloor", 25.54, -39.55, -0.1, 4.5, 14.0, 0.2, proxy_mat))
        proxies.append(add_proxy_box("Proxy_F_CorrCeil", 25.54, -39.55, soffit_local + 0.15, 4.5, 14.0, 0.3, proxy_mat))
        proxies.append(add_proxy_box("Proxy_F_CorrBackWall", 27.68, -39.55, soffit_local * 0.5, 0.25, 14.0, soffit_local, proxy_mat))
        proxies.append(add_proxy_box("Proxy_F_CorrFarCap", 25.54, -46.45, soffit_local * 0.5, 4.5, 0.3, soffit_local, proxy_mat))
        proxies.append(add_proxy_box("Proxy_F_CorrCurb", 23.52, -39.55, 0.28, 0.2, 14.0, 0.56, proxy_mat))
        for my in (-35.5, -40.0, -44.5):
            proxies.append(add_proxy_box(f"Proxy_F_CorrMullion_{abs(my):.0f}", 23.52, my, soffit_local * 0.5, 0.16, 0.16, soffit_local, proxy_mat))

    return proxies


def bake_single_approach(spec, uv1_meta, uv1_bin_file, hall_proxy_objs):
    root_name = spec["root_name"]
    key = spec["key"]
    sun_dir = spec["sun_dir_blender"]

    root = bpy.data.objects.get(root_name)
    if root is None:
        raise RuntimeError(f"Missing {root_name} in {ORIG_GLB}")

    # Hide the other approach & unrelated objects during this bake pass
    opaque_objs = []
    led_objs = []
    occluder_objs = []

    for ch in root.children:
        if ch.type != "MESH":
            continue
        mat_name = str(ch.get("sourceMaterial") or get_material_name(ch))
        if mat_name in OPAQUE_MAT_NAMES:
            opaque_objs.append(ch)
        elif mat_name == LED_MAT_NAME:
            led_objs.append(ch)
        elif mat_name in ("MI_Emission_ATLAS_000SC2", "MI_Emission_ATLAS_000SC2 1"):
            if is_coffee_machine(ch):
                continue  # Excluded: hidden on E, replaced by dynamic juice-vendor on F
            occluder_objs.append(ch)
        # Project CorridorGlass & MI_Decal_ATLAS_000SC2 are excluded from Cycles bake

    print(
        f"[bake] {root_name}: opaque={len(opaque_objs)}, leds={len(led_objs)}, extraOccluders={len(occluder_objs)}"
    )

    # 1) Generate UVMap_Light in unscaled local space and export UV1 binary stream
    unwrap_approach_uv1(key, opaque_objs)

    for o in opaque_objs:
        mesh = o.data
        uv_light = mesh.uv_layers["UVMap_Light"]
        uv_floats = []
        for p in mesh.polygons:
            if len(p.loop_indices) != 3:
                raise RuntimeError(f"Non-triangle in {o.name}")
            for li in p.loop_indices:
                uv = uv_light.data[li].uv
                u_clamped = min(1.0, max(0.0, float(uv.x)))
                v_clamped = min(1.0, max(0.0, 1.0 - float(uv.y)))
                uv_floats.append(u_clamped)
                uv_floats.append(v_clamped)
        packed = struct.pack(f"<{len(uv_floats)}f", *uv_floats)
        offset = uv1_bin_file.tell()
        uv1_bin_file.write(packed)
        uv1_meta["meshes"].append(
            {
                "approach": root_name,
                "nodeName": o.name,
                "material": str(o.get("sourceMaterial") or get_material_name(o)),
                "triCount": len(mesh.polygons),
                "loopCount": len(mesh.polygons) * 3,
                "byteOffset": offset,
                "byteLength": len(packed),
            }
        )

    # 2) Create isolated bake copies scaled to runtime world meters (2.13724x)
    lm_img = bpy.data.images.new(f"{key}_lm", width=TEX_SIZE, height=TEX_SIZE, alpha=False, float_buffer=True)
    lm_img.colorspace_settings.name = "sRGB"
    lm_img.pixels.foreach_set([0.22, 0.30, 0.44, 1.0] * (TEX_SIZE * TEX_SIZE))

    ao_img = bpy.data.images.new(f"{key}_ao", width=TEX_SIZE, height=TEX_SIZE, alpha=False, float_buffer=False)
    ao_img.colorspace_settings.name = "Non-Color"
    ao_img.pixels.foreach_set([1.0, 1.0, 1.0, 1.0] * (TEX_SIZE * TEX_SIZE))

    proxy_target_mat = make_proxy_material(f"{key}_ProxyTarget", (0.85, 0.85, 0.85, 1.0), target_image=lm_img)
    proxy_neighbor_mat = make_proxy_material(f"{key}_ProxyNeighbor", (0.72, 0.74, 0.78, 1.0))
    glass_backing_mat = make_proxy_material(f"{key}_PatternedBacking", (0.42, 0.48, 0.54, 1.0))
    led_mat = make_emissive_material(f"{key}_LED", strength=LED_STRENGTH)

    # Hide every existing object from Cycles raytracing first
    hidden_prev = []
    for o in bpy.data.objects:
        if not o.hide_render:
            o.hide_render = True
            hidden_prev.append(o)

    temp_objs = []
    bake_targets = []

    def spawn_scaled_copy(src_obj, mat, keep_uv1=False, track_temp=True):
        dup = src_obj.copy()
        dup.data = src_obj.data.copy()
        dup.name = f"_bake_{src_obj.name}"
        dup.parent = None
        scale_xf = mathutils.Matrix.Scale(HALL_UNIFORM_SCALE, 4) @ src_obj.matrix_world
        dup.data.transform(scale_xf)
        dup.matrix_world = mathutils.Matrix.Identity(4)
        dup.data.update()
        dup.data.materials.clear()
        dup.data.materials.append(mat)
        for p in dup.data.polygons:
            p.material_index = 0
        if keep_uv1:
            uv_l = dup.data.uv_layers["UVMap_Light"]
            dup.data.uv_layers.active = uv_l
            uv_l.active_render = True
        dup.hide_render = False
        bpy.context.collection.objects.link(dup)
        if track_temp:
            temp_objs.append(dup)
        return dup

    for o in opaque_objs:
        bake_targets.append(spawn_scaled_copy(o, proxy_target_mat, keep_uv1=True, track_temp=False))
    for o in led_objs:
        spawn_scaled_copy(o, led_mat)
    for o in occluder_objs:
        spawn_scaled_copy(o, proxy_neighbor_mat)
    for o in hall_proxy_objs:
        spawn_scaled_copy(o, proxy_neighbor_mat)

    local_proxies = build_approach_proxies(key, proxy_neighbor_mat, glass_backing_mat)
    scale_only = mathutils.Matrix.Scale(HALL_UNIFORM_SCALE, 4)
    for p in local_proxies:
        p.data.transform(scale_only)
        p.matrix_world = mathutils.Matrix.Identity(4)
        p.data.update()
        p.hide_render = False
        temp_objs.append(p)

    # Join bake_targets into a single mesh so Cycles runs one unified OIDN denoise and
    # one Voronoi-safe 16px EXTEND gutter dilation across all islands without inter-object overwrite.
    bpy.ops.object.select_all(action="DESELECT")
    for bt in bake_targets:
        bt.select_set(True)
    bpy.context.view_layer.objects.active = bake_targets[0]
    if len(bake_targets) > 1:
        bpy.ops.object.join()
    joined_target = bpy.context.view_layer.objects.active
    joined_target.name = f"_bake_joined_{key}"
    temp_objs.append(joined_target)

    scene = bpy.context.scene
    sun_obj = setup_world_and_sun(scene, sun_dir)
    configure_cycles(scene)

    bpy.ops.object.select_all(action="DESELECT")
    joined_target.select_set(True)
    bpy.context.view_layer.objects.active = joined_target

    # Bake 1: Lightmap (Direct + Indirect)
    scene.cycles.samples = LM_SAMPLES
    t_lm = time.time()
    print(f"[bake] Baking {key} {TEX_SIZE}x{TEX_SIZE} lightmap ({LM_SAMPLES} samples, OIDN)...")
    bpy.ops.object.bake(type="DIFFUSE", pass_filter={"DIRECT", "INDIRECT"})
    print(f"[bake] {key} lightmap baked in {time.time() - t_lm:.1f}s")
    log_image_stats(f"{key} Lightmap", lm_img)
    save_image(lm_img, os.path.join(OUT_DIR, f"{key}-lm-1024.png"))

    # Bake 2: AO (distance = 2.0m in world scale)
    tex_node = next(n for n in proxy_target_mat.node_tree.nodes if n.type == "TEX_IMAGE")
    tex_node.image = ao_img
    scene.cycles.samples = AO_SAMPLES
    t_ao = time.time()
    print(f"[bake] Baking {key} {TEX_SIZE}x{TEX_SIZE} AO ({AO_SAMPLES} samples, dist={AO_DISTANCE}m)...")
    bpy.ops.object.bake(type="AO")
    print(f"[bake] {key} AO baked in {time.time() - t_ao:.1f}s")
    log_image_stats(f"{key} AO", ao_img)
    save_image(ao_img, os.path.join(OUT_DIR, f"{key}-ao-1024.png"))

    # Cleanup pass objects
    bpy.data.objects.remove(sun_obj, do_unlink=True)
    for t in temp_objs:
        m = t.data
        bpy.data.objects.remove(t, do_unlink=True)
        if m.users == 0:
            bpy.data.meshes.remove(m)
    for mat in (proxy_target_mat, proxy_neighbor_mat, glass_backing_mat, led_mat):
        if mat.users == 0:
            bpy.data.materials.remove(mat)
    for img in (lm_img, ao_img):
        if img.users == 0:
            bpy.data.images.remove(img)
    for o in hidden_prev:
        o.hide_render = False


def main():
    t0 = time.time()
    ensure_clean_scene()
    if not os.path.exists(ORIG_GLB):
        raise FileNotFoundError(f"Missing {ORIG_GLB}")

    os.makedirs(OUT_DIR, exist_ok=True)
    bpy.ops.import_scene.gltf(filepath=ORIG_GLB)
    tmp_proxy_mat = make_proxy_material("_TmpHallProxy", (0.72, 0.74, 0.78, 1.0))
    hall_proxy_objs = build_hall_port_proxy(tmp_proxy_mat)

    uv1_meta = {"sourceGlb": os.path.relpath(ORIG_GLB, ROOT_DIR), "meshes": []}
    bin_path = os.path.join(OUT_DIR, "approaches-uv1.bin")
    json_path = os.path.join(OUT_DIR, "approaches-uv1.json")

    with open(bin_path, "wb") as bf:
        for spec in APPROACH_SPECS:
            bake_single_approach(spec, uv1_meta, bf, hall_proxy_objs)

    with open(json_path, "w", encoding="utf-8") as jf:
        json.dump(uv1_meta, jf, indent=2)

    print(f"[bake] Exported UV1 stream ({os.path.getsize(bin_path)} bytes) and metadata to {OUT_DIR}")
    print(f"[bake] Complete in {time.time() - t0:.1f}s")


if __name__ == "__main__":
    main()
