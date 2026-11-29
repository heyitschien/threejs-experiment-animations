"""Convert verified LW-SHADE-002 STL components to a named GLB and render hero, closeup, and exploded views."""

import hashlib
import json
import math
from pathlib import Path
import sys

import bpy
from mathutils import Vector


def require(condition, message):
    if not condition:
        raise ValueError(message)


def sha256(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def clear_scene():
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)
    for datablocks in (bpy.data.meshes, bpy.data.materials, bpy.data.cameras, bpy.data.lights):
        for block in list(datablocks):
            if block.users == 0:
                datablocks.remove(block)


def make_material(name, color, metallic=0.0, roughness=0.38, alpha=1.0):
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = (*color, alpha)
    mat.use_nodes = True
    shader = mat.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = (*color, 1.0)
    shader.inputs["Roughness"].default_value = roughness
    shader.inputs["Metallic"].default_value = metallic
    shader.inputs["Alpha"].default_value = alpha
    if alpha < 0.99:
        mat.blend_method = "BLEND" if hasattr(mat, "blend_method") else "OPAQUE"
    return mat


def load_part(out, part, digest, parent, mat, pivot_y_m):
    path = out / f"{part['file']}.stl"
    require(path.is_file() and sha256(path) == digest, f"{part['id']}: stale STL")
    bpy.ops.object.select_all(action="DESELECT")
    result = bpy.ops.wm.stl_import(
        filepath=str(path),
        global_scale=0.001,
        forward_axis="Y",
        up_axis="Z",
        use_scene_unit=False,
        use_facet_normal=False,
        use_mesh_validate=True,
    )
    require(result == {"FINISHED"}, f"{part['id']}: STL import failed")
    (mesh,) = [obj for obj in bpy.context.selected_objects if obj.type == "MESH"]
    bpy.context.view_layer.objects.active = mesh
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    mesh.name = part["id"]
    mesh.data.name = part["id"] + ".mesh"
    mesh["part_id"] = part["id"]
    mesh["role"] = part["role"]
    mesh["group"] = part["group"]
    mesh["label"] = part["label"]
    mesh["axis_z_mm"] = float(part.get("axis_z_mm", 0.0))
    mesh.parent = parent
    mesh.data.materials.append(mat)
    if part["role"] in ("rotor", "washer"):
        mesh.location = (0.0, pivot_y_m, part["axis_z_mm"] / 1000.0)
    elif part["role"] in ("coupler", "handle"):
        mesh.location = (0.0, pivot_y_m, 0.0)
    else:
        mesh.location = (0.0, 0.0, 0.0)
    for polygon in mesh.data.polygons:
        polygon.use_smooth = False
    return mesh


def measure(obj):
    points = [obj.matrix_world @ vertex.co for vertex in obj.data.vertices]
    low = [min(point[i] for point in points) for i in range(3)]
    high = [max(point[i] for point in points) for i in range(3)]
    require(all(math.isfinite(value) for value in low + high), "nonfinite Blender geometry")
    return {
        "bounds_blender_m": [low, high],
        "vertices": len(obj.data.vertices),
        "triangles": len(obj.data.polygons),
    }


def apply_pose(objects, spec, theta, exploded=False):
    angle = math.radians(theta)
    py = spec["motion"]["pivot_y_mm"] / 1000.0
    cr = spec["motion"]["crank_length_mm"] / 1000.0
    dy = cr * math.cos(angle) - cr
    dz = -cr * math.sin(angle)

    for part in spec["parts"]:
        obj = objects[part["id"]]
        role = part["role"]
        if role in ("rotor", "washer"):
            obj.rotation_euler = (-angle, 0.0, 0.0)
            base_x = 0.0
            base_y = py
            base_z = part["axis_z_mm"] / 1000.0
            if exploded:
                if role == "rotor":
                    base_y -= 0.14
                else:
                    base_x += 0.18
                    base_y -= 0.14
            obj.location = (base_x, base_y, base_z)
        elif role in ("coupler", "handle"):
            obj.rotation_euler = (0.0, 0.0, 0.0)
            base_x = 0.0
            base_y = py + dy
            base_z = dz
            if exploded:
                base_x += 0.10 if role == "coupler" else 0.24
                base_y -= 0.14
            obj.location = (base_x, base_y, base_z)
        else:
            obj.rotation_euler = (0.0, 0.0, 0.0)
            if not exploded:
                obj.location = (0.0, 0.0, 0.0)
            else:
                if role == "timber":
                    obj.location = (0.0, 0.18, 0.0)
                elif role in ("glass", "gasket"):
                    obj.location = (0.0, 0.09, 0.0)
                elif role == "vent":
                    z_off = -0.10 if "lower" in part["id"] else 0.10
                    obj.location = (0.0, 0.04, z_off)
                elif part["id"] == "shade.support_left":
                    obj.location = (-0.12, -0.07, 0.0)
                elif part["id"] == "shade.support_right":
                    obj.location = (0.05, -0.07, 0.0)
                elif role == "stop":
                    obj.location = (0.08, -0.07, 0.0)
                elif role == "mount":
                    obj.location = (-0.12 if part["side"] == "left" else 0.05, -0.17, 0.0)
                else:
                    obj.location = (0.0, 0.0, 0.0)
    bpy.context.view_layer.update()


def point_camera(camera, target):
    camera.rotation_euler = (Vector(target) - camera.location).to_track_quat("-Z", "Y").to_euler()


def setup_studio():
    floor_mat = make_material("studio.floor", (0.025, 0.036, 0.046), metallic=0.0, roughness=0.88)
    bpy.ops.mesh.primitive_plane_add(size=10.0, location=(0.6, 0.0, -0.002))
    floor = bpy.context.object
    floor.name = "studio.floor"
    floor.data.materials.append(floor_mat)

    world = bpy.context.scene.world
    world.use_nodes = False
    world.color = (0.015, 0.024, 0.034)

    lights = [
        ("sun_key", "AREA", 420.0, (1.8, -2.4, 2.7), 1.4, (0.6, -0.05, 0.75)),
        ("sky_fill", "AREA", 140.0, (-1.6, -1.5, 1.8), 1.8, (0.6, 0.0, 0.75)),
        ("interior_rim", "AREA", 180.0, (0.6, 1.9, 1.5), 1.5, (0.6, 0.0, 0.75)),
        ("linkage_accent", "AREA", 24.0, (1.55, -0.55, 0.75), 0.45, (1.15, -0.09, 0.55)),
    ]
    for name, kind, energy, pos, size, target in lights:
        data = bpy.data.lights.new(name, kind)
        data.energy = energy
        data.shape = "DISK"
        data.size = size
        light = bpy.data.objects.new(name, data)
        light.location = pos
        point_camera(light, target)
        bpy.context.collection.objects.link(light)

    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE_NEXT"
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.film_transparent = False
    scene.view_settings.look = "AgX - Medium High Contrast"


def render_view(out_file, location, target, lens, width, height):
    cam_data = bpy.data.cameras.new(out_file.stem + ".cam")
    cam_data.lens = lens
    cam = bpy.data.objects.new(out_file.stem + ".cam", cam_data)
    bpy.context.collection.objects.link(cam)
    cam.location = location
    point_camera(cam, target)
    scene = bpy.context.scene
    scene.camera = cam
    scene.render.resolution_x = width
    scene.render.resolution_y = height
    scene.render.filepath = str(out_file)
    bpy.ops.render.render(write_still=True)
    bpy.data.objects.remove(cam, do_unlink=True)


def main():
    args = sys.argv[sys.argv.index("--") + 1:]
    out = Path(args[0])
    spec = json.loads((out / "spec.json").read_text())
    cad = json.loads((out / "cad.json").read_text())
    require(cad["passed"] is True and cad["spec_sha256"] == sha256(out / "spec.json"), "stale CAD receipt")

    clear_scene()
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.scale_length = 1.0

    root = bpy.data.objects.new(spec["root"], None)
    bpy.context.collection.objects.link(root)
    root["assembly_id"] = spec["root"]
    root["motion_id"] = spec["motion"]["id"]
    root["cad_to_glb"] = spec["coordinate_mapping"]["cad_to_glb"]

    palette = {
        "frame": make_material("frame.material", (0.11, 0.15, 0.18), metallic=0.62, roughness=0.40),
        "timber": make_material("timber.material", (0.58, 0.39, 0.22), metallic=0.0, roughness=0.56),
        "glass": make_material("glass.material", (0.48, 0.78, 0.86), metallic=0.05, roughness=0.06, alpha=0.28),
        "gasket": make_material("gasket.material", (0.05, 0.06, 0.07), metallic=0.0, roughness=0.78),
        "vent": make_material("vent.material", (0.18, 0.24, 0.27), metallic=0.48, roughness=0.45),
        "support": make_material("support.material", (0.28, 0.35, 0.40), metallic=0.75, roughness=0.32),
        "mount": make_material("mount.material", (0.70, 0.74, 0.78), metallic=0.75, roughness=0.32),
        "stop": make_material("stop.material", (0.86, 0.62, 0.14), metallic=0.55, roughness=0.28),
        "rotor": make_material("slat.material", (0.74, 0.44, 0.20), metallic=0.35, roughness=0.36),
        "coupler": make_material("coupler.material", (0.12, 0.58, 0.56), metallic=0.60, roughness=0.28),
        "handle": make_material("handle.material", (0.82, 0.30, 0.16), metallic=0.35, roughness=0.34),
        "washer": make_material("washer.material", (0.80, 0.84, 0.88), metallic=0.90, roughness=0.20),
    }

    pivot_y_m = spec["motion"]["pivot_y_mm"] / 1000.0
    objects = {}
    for part in spec["parts"]:
        digest = cad["parts"][part["id"]]["stl_sha256"]
        objects[part["id"]] = load_part(out, part, digest, root, palette[part["role"]], pivot_y_m)

    bpy.context.view_layer.update()
    measured = {part_id: measure(obj) for part_id, obj in objects.items()}

    glb = out / "shade_full.glb"
    result = bpy.ops.export_scene.gltf(
        filepath=str(glb),
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_materials="EXPORT",
        export_extras=True,
        export_cameras=False,
        export_lights=False,
    )
    require(result == {"FINISHED"} and glb.is_file(), "GLB export failed")

    # Render hero, linkage closeup, and exploded inspection views
    setup_studio()
    apply_pose(objects, spec, 25.0, exploded=False)
    render_view(out / "hero.png", (2.48, -2.48, 1.30), (0.60, -0.04, 0.75), 44, 1440, 1000)
    render_view(out / "closeup.png", (1.46, -0.34, 0.56), (1.145, -0.092, 0.48), 58, 1280, 900)
    apply_pose(objects, spec, 25.0, exploded=True)
    render_view(out / "exploded.png", (2.78, -2.62, 1.42), (0.66, -0.02, 0.75), 42, 1440, 1000)

    receipt = {
        "schema": 1,
        "id": spec["id"],
        "passed": True,
        "blender": bpy.app.version_string,
        "build": bpy.app.build_hash.decode(),
        "python": sys.version.split()[0],
        "cad_sha256": sha256(out / "cad.json"),
        "scene_units": "m",
        "axes": "[X,Z,-Y]/1000",
        "part_count": len(measured),
        "parts": measured,
        "glb_sha256": sha256(glb),
        "hero_sha256": sha256(out / "hero.png"),
        "closeup_sha256": sha256(out / "closeup.png"),
        "exploded_sha256": sha256(out / "exploded.png"),
    }
    (out / "blender.json").write_text(json.dumps(receipt, indent=2, allow_nan=False) + "\n")


if __name__ == "__main__":
    main()
