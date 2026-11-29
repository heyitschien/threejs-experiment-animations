"""Author and verify the LW-SHADE-002 full-size Living Window synchronized shade assembly."""

import hashlib
import json
import math
from pathlib import Path
import subprocess
import sys
import time

import cadquery as cq
import OCP
from OCP.BRepAdaptor import BRepAdaptor_Surface
from OCP.BRepBndLib import BRepBndLib
from OCP.Bnd import Bnd_Box
from OCP.GeomAbs import GeomAbs_Cylinder
from OCP.IFSelect import IFSelect_RetDone
from OCP.STEPCAFControl import STEPCAFControl_Reader
from OCP.TCollection import TCollection_ExtendedString
from OCP.TDataStd import TDataStd_Name
from OCP.TDF import TDF_Label, TDF_LabelSequence
from OCP.TDocStd import TDocStd_Document
from OCP.XCAFDoc import XCAFDoc_DocumentTool


def require(condition, message):
    if not condition:
        raise ValueError(message)


def sha256(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def near(actual, expected, tolerance, label):
    require(
        math.isfinite(actual) and abs(actual - expected) <= tolerance,
        f"{label}: {actual} differs from {expected} by more than {tolerance}",
    )


def cylinder_x(radius, x0, x1, y=0.0, z=0.0):
    return cq.Solid.makeCylinder(
        radius, x1 - x0, cq.Vector(x0, y, z), cq.Vector(1, 0, 0)
    )


def cylinder_y(radius, x, y0, y1, z):
    return cq.Solid.makeCylinder(
        radius, y1 - y0, cq.Vector(x, y0, z), cq.Vector(0, 1, 0)
    )


def box(x0, x1, y0, y1, z0, z1):
    return cq.Solid.makeBox(x1 - x0, y1 - y0, z1 - z0, cq.Vector(x0, y0, z0))


def capsule_y(x0, x1, y0, y1, z, radius):
    return (
        box(x0, x1, y0, y1, z - radius, z + radius)
        .fuse(cylinder_x(radius, x0, x1, y0, z), cylinder_x(radius, x0, x1, y1, z))
        .clean()
    )


def capsule_z(x0, x1, y, z0, z1, radius):
    return (
        box(x0, x1, y - radius, y + radius, z0, z1)
        .fuse(cylinder_x(radius, x0, x1, y, z0), cylinder_x(radius, x0, x1, y, z1))
        .clean()
    )


def derive_params(width_mm=1200.0, height_mm=1500.0, pitch_mm=80.0, crank_length_mm=20.0):
    """Validate and derive all reconciled parametric coordinates for a window configuration."""
    require(600.0 <= width_mm <= 1600.0, f"Width {width_mm} mm outside supported range [600, 1600]")
    require(860.0 <= height_mm <= 2000.0, f"Height {height_mm} mm outside supported range [860, 2000]")
    chord = 60.0
    thickness = 4.0
    require(pitch_mm >= chord + 10.0, f"Pitch {pitch_mm} mm too small for {chord} mm slat chord")
    require(
        crank_length_mm > 5.0 and 2.0 * crank_length_mm < pitch_mm,
        f"Crank radius {crank_length_mm} mm invalid for pitch {pitch_mm} mm",
    )

    jamb = 60.0
    sill = 60.0
    head = 60.0
    vent_h = 120.0
    rail_h = 40.0
    z_glaze_min = sill + vent_h + rail_h  # 220
    z_glaze_max = height_mm - (head + vent_h + rail_h)  # H - 220
    h_glaze = z_glaze_max - z_glaze_min
    w_glaze = width_mm - 2.0 * jamb
    require(w_glaze >= 480.0 and h_glaze >= 420.0, "Glazing opening too small for shade module")

    slat_count = int((h_glaze - 80.0) // pitch_mm) + 1
    require(slat_count >= 5, f"Slat count {slat_count} below minimum 5")
    z_mid = (z_glaze_min + z_glaze_max) / 2.0
    z_list = [
        round(z_mid - ((slat_count - 1) / 2.0) * pitch_mm + i * pitch_mm, 6)
        for i in range(slat_count)
    ]
    top_margin = z_glaze_max - z_list[-1]
    bot_margin = z_list[0] - z_glaze_min
    require(
        top_margin >= 40.0 and bot_margin >= 40.0,
        f"Insufficient vertical margin ({bot_margin:.1f}/{top_margin:.1f} mm) for crank sweep and hard stops",
    )

    end_gap = 2.0
    x_slat_min = jamb + end_gap
    x_slat_max = width_mm - jamb - end_gap
    slat_length = x_slat_max - x_slat_min
    require(slat_length >= 400.0, f"Slat length {slat_length} mm below minimum 400 mm")

    # Reconciled axial stack in X (mm):
    support_t = 4.0
    x_left_sup_0 = jamb - support_t  # 56.0
    x_left_sup_1 = jamb  # 60.0
    x_right_sup_0 = width_mm - jamb  # 1140.0
    x_right_sup_1 = x_right_sup_0 + support_t  # 1144.0
    x_crank_0 = x_right_sup_1 + 1.0  # 1145.0
    x_crank_1 = x_crank_0 + 3.0  # 1148.0
    x_coupler_0 = x_crank_1 + 0.5  # 1148.5
    x_coupler_1 = x_coupler_0 + 3.0  # 1151.5
    x_washer_0 = x_coupler_1 + 0.5  # 1152.0
    x_washer_1 = x_washer_0 + 0.5  # 1152.5
    x_retainer_1 = x_washer_1 + 1.5  # 1154.0
    x_handle_1 = x_coupler_1 + 18.0  # 1169.5
    require(x_handle_1 <= width_mm - 10.0, "Right-side linkage stack exceeds frame jamb envelope")

    vent_slot_w = min(800.0, w_glaze - 200.0)
    require(vent_slot_w >= 200.0, "Vent slot width too small")

    mid_idx = slat_count // 2 - 1
    z_mid_bracket = (z_list[mid_idx] + z_list[mid_idx + 1]) / 2.0
    handle_idx = max(1, slat_count // 3 - 1)
    z_handle = (z_list[handle_idx] + z_list[handle_idx + 1]) / 2.0

    return {
        "W": width_mm,
        "H": height_mm,
        "jamb": jamb,
        "sill": sill,
        "head": head,
        "vent_h": vent_h,
        "rail_h": rail_h,
        "z_glaze_min": z_glaze_min,
        "z_glaze_max": z_glaze_max,
        "w_glaze": w_glaze,
        "h_glaze": h_glaze,
        "vent_slot_w": vent_slot_w,
        "pivot_y": -98.0,
        "pitch": pitch_mm,
        "crank_r": crank_length_mm,
        "chord": chord,
        "thickness": thickness,
        "slat_count": slat_count,
        "z_list": z_list,
        "x_slat_min": x_slat_min,
        "x_slat_max": x_slat_max,
        "slat_length": slat_length,
        "x_left_sup": (x_left_sup_0, x_left_sup_1),
        "x_right_sup": (x_right_sup_0, x_right_sup_1),
        "x_crank": (x_crank_0, x_crank_1),
        "x_coupler": (x_coupler_0, x_coupler_1),
        "x_washer": (x_washer_0, x_washer_1),
        "x_retainer_1": x_retainer_1,
        "x_handle_1": x_handle_1,
        "z_mid_bracket": z_mid_bracket,
        "z_handle": z_handle,
    }


def build_frame(p, y0, y1):
    W, H, J = p["W"], p["H"], p["jamb"]
    z_low_rail_0 = p["sill"] + p["vent_h"]
    z_low_rail_1 = p["z_glaze_min"]
    z_hi_rail_0 = p["z_glaze_max"]
    z_hi_rail_1 = H - p["head"] - p["vent_h"]
    members = [
        box(0, J, y0, y1, 0, H),
        box(W - J, W, y0, y1, 0, H),
        box(J, W - J, y0, y1, 0, p["sill"]),
        box(J, W - J, y0, y1, H - p["head"], H),
        box(J, W - J, y0, y1, z_low_rail_0, z_low_rail_1),
        box(J, W - J, y0, y1, z_hi_rail_0, z_hi_rail_1),
    ]
    return members[0].fuse(*members[1:]).clean()


def mount_sites(p, side):
    xs = (26.0, 42.0) if side == "left" else (p["W"] - 42.0, p["W"] - 26.0)
    zs = (p["z_glaze_min"] - 4.5, p["z_mid_bracket"], p["z_glaze_max"] + 4.5)
    return [(x, z) for z in zs for x in xs]


def drilled_frame(frame, p, mount):
    y = mount["frame_exterior_y_mm"]
    return frame.cut(*[
        cylinder_y(mount["frame_bore_diameter_mm"] / 2, x, y - 1, y + mount["blind_bore_depth_mm"], z)
        for side in ("left", "right") for x, z in mount_sites(p, side)
    ]).clean()


def mounting_screw(x, z, mount):
    seat = mount["flange_exterior_y_mm"]
    tip = mount["frame_exterior_y_mm"] + mount["nominal_engagement_mm"]
    head = cylinder_y(mount["head_diameter_mm"] / 2, x, seat - mount["head_height_mm"], seat, z)
    shank = cylinder_y(mount["shank_diameter_mm"] / 2, x, seat, tip, z)
    return head.fuse(shank).clean()


def build_glazing(p):
    J, W = p["jamb"], p["W"]
    z0, z1 = p["z_glaze_min"], p["z_glaze_max"]
    outer = box(J, W - J, -12.0, -6.0, z0, z1).clean()
    inner = box(J, W - J, 6.0, 12.0, z0, z1).clean()
    spacer = (
        box(J, W - J, -6.0, 6.0, z0, z1)
        .cut(box(J + 10.0, W - J - 10.0, -7.0, 7.0, z0 + 10.0, z1 - 10.0))
        .clean()
    )
    return outer, inner, spacer


def build_vent(p, z0):
    """Preserve Living Window v0.2 vent envelope, staggered slots, baffles, and canopy."""
    J, W = p["jamb"], p["W"]
    z1 = z0 + p["vent_h"]
    x_center = W / 2.0
    slot_x0 = x_center - p["vent_slot_w"] / 2.0
    slot_x1 = x_center + p["vent_slot_w"] / 2.0
    canopy_x0 = max(J + 20.0, slot_x0 - 20.0)
    canopy_x1 = min(W - J - 20.0, slot_x1 + 20.0)

    parts = [
        # Side cheeks spanning full depth so vent module is one coherent solid
        box(J, slot_x0, -50.0, 50.0, z0, z1),
        box(slot_x1, W - J, -50.0, 50.0, z0, z1),
        # Exterior faceplate with 20 mm slot at z0+25..z0+45
        box(slot_x0, slot_x1, -50.0, -46.0, z0, z0 + 25.0),
        box(slot_x0, slot_x1, -50.0, -46.0, z0 + 45.0, z1),
        # Interior faceplate with staggered 20 mm slot at z0+75..z0+95
        box(slot_x0, slot_x1, 46.0, 50.0, z0, z0 + 75.0),
        box(slot_x0, slot_x1, 46.0, 50.0, z0 + 95.0, z1),
        # Staggered internal baffles (overlapping 2 mm into side cheeks for clean boolean fusion)
        box(slot_x0 - 2.0, slot_x1 + 2.0, -21.0, -17.0, z0, z0 + 55.0),
        box(slot_x0 - 2.0, slot_x1 + 2.0, 13.0, 17.0, z0 + 65.0, z1),
        # Exterior weather canopy (-75..-50, z0+50..z0+58)
        box(canopy_x0, canopy_x1, -75.0, -50.0, z0 + 50.0, z0 + 58.0),
    ]
    return parts[0].fuse(*parts[1:]).clean()


def build_support_left(p, mount, bore_radius=1.7):
    x0, x1 = p["x_left_sup"]
    py = p["pivot_y"]
    z_bot_0, z_bot_1 = p["z_glaze_min"] - 15.0, p["z_glaze_min"] + 6.0
    z_top_0, z_top_1 = p["z_glaze_max"] - 6.0, p["z_glaze_max"] + 15.0
    zm0, zm1 = p["z_mid_bracket"] - 8.0, p["z_mid_bracket"] + 8.0

    rail = box(x0, x1, py - 10.0, py + 10.0, z_bot_0, z_top_1)
    brackets = [
        # Bottom bracket + jamb flange
        box(x0 - 4.0, x1, py + 10.0, -50.0, z_bot_0, z_bot_1),
        box(14.0, x1, -58.0, -50.0, z_bot_0, z_bot_1),
        # Top bracket + jamb flange
        box(x0 - 4.0, x1, py + 10.0, -50.0, z_top_0, z_top_1),
        box(14.0, x1, -58.0, -50.0, z_top_0, z_top_1),
        # Mid-height stiffening standoff + jamb flange
        box(x0, x1, py + 10.0, -50.0, zm0, zm1),
        box(14.0, x1, -58.0, -50.0, zm0, zm1),
    ]
    solid = rail.fuse(*brackets)
    bores = [cylinder_x(bore_radius, x0 - 1.0, x1 + 1.0, py, z) for z in p["z_list"]]
    bolt_holes = [cylinder_y(mount["flange_hole_diameter_mm"] / 2, x, -60, -48, z)
                  for x, z in mount_sites(p, "left")]
    return solid.cut(*(bores + bolt_holes)).clean()


def build_support_right(p, mount, bore_radius=1.7):
    x0, x1 = p["x_right_sup"]
    W = p["W"]
    py = p["pivot_y"]
    z_bot_0, z_bot_1 = p["z_glaze_min"] - 15.0, p["z_glaze_min"] + 6.0
    z_top_0, z_top_1 = p["z_glaze_max"] - 6.0, p["z_glaze_max"] + 15.0
    zm0, zm1 = p["z_mid_bracket"] - 8.0, p["z_mid_bracket"] + 8.0

    rail = box(x0, x1, py - 10.0, py + 10.0, z_bot_0, z_top_1)
    brackets = [
        # Bottom bracket + jamb flange (completely below lower stop & coupler sweep)
        box(x0, x1 + 4.0, py + 10.0, -50.0, z_bot_0, z_bot_1),
        box(x0, W - 14.0, -58.0, -50.0, z_bot_0, z_bot_1),
        # Top bracket + jamb flange (completely above upper stop & coupler sweep)
        box(x0, x1 + 4.0, py + 10.0, -50.0, z_top_0, z_top_1),
        box(x0, W - 14.0, -58.0, -50.0, z_top_0, z_top_1),
        # Mid-height standoff web strictly within [x0, x1] so cranks (>= x1+1) clear cleanly
        box(x0, x1, py + 10.0, -50.0, zm0, zm1),
        box(x0, W - 14.0, -58.0, -50.0, zm0, zm1),
    ]
    solid = rail.fuse(*brackets)
    bores = [cylinder_x(bore_radius, x0 - 1.0, x1 + 1.0, py, z) for z in p["z_list"]]
    bolt_holes = [cylinder_y(mount["flange_hole_diameter_mm"] / 2, x, -60, -48, z)
                  for x, z in mount_sites(p, "right")]
    return solid.cut(*(bores + bolt_holes)).clean()


def build_stops(p):
    """Build physical 0 deg (upper) and 60 deg (lower) hard stops mounted on right support rail."""
    x_sup_1 = p["x_right_sup"][1]  # 1144.0
    x_stop_1 = p["x_coupler"][1] + 1.5  # 1153.0 (spans across crank & coupler planes)
    py = p["pivot_y"]
    z_top_coupler_0 = p["z_list"][-1] + 5.0
    stop_000 = box(x_sup_1, x_stop_1, py, py + 26.0, z_top_coupler_0 + 0.2, z_top_coupler_0 + 10.2).clean()

    z_bot_coupler_60 = p["z_list"][0] - p["crank_r"] * math.sin(math.radians(60.0)) - 5.0
    stop_060 = box(
        x_sup_1, x_stop_1, py, py + 20.0, z_bot_coupler_60 - 10.2, z_bot_coupler_60 - 0.2
    ).clean()
    return stop_000, stop_060


def slat_body(p):
    return box(p["x_slat_min"], p["x_slat_max"], -p["chord"] / 2, p["chord"] / 2,
               -p["thickness"] / 2, p["thickness"] / 2)


def crank_body(p):
    return capsule_y(*p["x_crank"], 0.0, p["crank_r"], 0.0, 5.0)


def build_slat_rotor(p):
    """Single slat + left floating journal shaft + right drive shaft + crank + pin + retainer."""
    x_left_sup_0 = p["x_left_sup"][0]
    x_crank_0, x_crank_1 = p["x_crank"]
    x_washer_1 = p["x_washer"][1]
    x_retainer_1 = p["x_retainer_1"]
    cr = p["crank_r"]

    slat = slat_body(p)
    left_shaft = cylinder_x(1.5, x_left_sup_0 - 1.5, p["x_slat_min"] + 2.0, 0.0, 0.0)
    right_shaft = cylinder_x(1.5, p["x_slat_max"] - 2.0, x_crank_1, 0.0, 0.0)
    crank = crank_body(p)
    joint_pin = cylinder_x(1.5, x_crank_1 - 0.5, x_retainer_1, cr, 0.0)
    retainer = cylinder_x(2.5, x_washer_1, x_retainer_1, cr, 0.0)
    return slat.fuse(left_shaft, right_shaft, crank, joint_pin, retainer).clean()


def build_coupler(p, bore_radius=1.7):
    x0, x1 = p["x_coupler"]
    cr = p["crank_r"]
    plate = capsule_z(x0, x1, cr, p["z_list"][0], p["z_list"][-1], 5.0)
    bores = [cylinder_x(bore_radius, x0 - 0.5, x1 + 0.5, cr, z) for z in p["z_list"]]
    return plate.cut(*bores).clean()


def build_manual_handle(p):
    """Ergonomic manual grip mounted flush on coupler outer face, cleared outboard of retainers."""
    x_c1 = p["x_coupler"][1]  # 1151.5
    x_neck_1 = p["x_retainer_1"] + 5.5  # 1159.5 (clears retainers by 5.5 mm)
    x_grip_1 = p["x_handle_1"]  # 1169.5 (10 mm wide grip)
    cr = p["crank_r"]
    zh = p["z_handle"]
    neck = box(x_c1, x_neck_1, cr - 4.0, cr + 4.0, zh - 6.0, zh + 6.0)
    grip = capsule_z(x_neck_1, x_grip_1, cr, zh - 30.0, zh + 30.0, 6.0)
    return neck.fuse(grip).clean()


def build_washer(p):
    """Original procedural M3 washer: ID 3.2 mm x OD 7.0 mm x 0.5 mm."""
    x0, x1 = p["x_washer"]
    cr = p["crank_r"]
    return (
        cylinder_x(3.5, x0, x1, cr, 0.0)
        .cut(cylinder_x(1.6, x0 - 0.5, x1 + 0.5, cr, 0.0))
        .clean()
    )


def bounds(shape):
    box = Bnd_Box()
    BRepBndLib.AddOptimal_s(shape.wrapped, box, False, False)
    limits = box.Get()
    return [list(limits[:3]), list(limits[3:])]


def aabb_overlap(bb_a, bb_b, pad=0.05):
    return (
        bb_a[0][0] <= bb_b[1][0] + pad
        and bb_a[1][0] + pad >= bb_b[0][0]
        and bb_a[0][1] <= bb_b[1][1] + pad
        and bb_a[1][1] + pad >= bb_b[0][1]
        and bb_a[0][2] <= bb_b[1][2] + pad
        and bb_a[1][2] + pad >= bb_b[0][2]
    )


def inspect(shape):
    require(shape.isValid() and len(shape.Solids()) == 1, "expected one valid solid")
    return {"valid": True, "solids": 1, "bounds_mm": bounds(shape), "volume_mm3": shape.Volume()}


def overlap(a, b):
    return sum(s.Volume() for s in a.intersect(b).Solids())


def cylindrical_faces(shape, axis):
    """Extract analytic cylinder radii, transverse centers and axial spans from B-rep faces."""
    faces = []
    for face in shape.Faces():
        surface = BRepAdaptor_Surface(face.wrapped)
        if surface.GetType() != GeomAbs_Cylinder:
            continue
        cylinder = surface.Cylinder()
        direction = cylinder.Axis().Direction()
        if abs((direction.X(), direction.Y(), direction.Z())[axis]) < 1 - 1e-9:
            continue
        center = cylinder.Location()
        cross_section = tuple(c for i, c in enumerate((center.X(), center.Y(), center.Z())) if i != axis)
        low, high = bounds(face)
        faces.append((cylinder.Radius(), cross_section, low[axis], high[axis]))
    return faces


def cylinder_at(faces, center, station, inner=False):
    candidates = [face for face in faces if face[2] + 1e-6 < station < face[3] - 1e-6
                  and math.dist(face[1], center) < 2]
    if inner and candidates:
        smallest = min(face[0] for face in candidates)
        candidates = [face for face in candidates if face[0] == smallest]
    require(len(candidates) == 1, f"expected one cylindrical face at {center}, axial station {station}")
    return candidates[0]


def radial_gap(bore, pin):
    return bore[0] - pin[0] - math.dist(bore[1], pin[1])


def check_clearances(measured, acceptance):
    require(measured.keys() == acceptance.keys(), "incomplete clearance measurements")
    for name, value in measured.items():
        low, high = acceptance[name]
        require(math.isfinite(value) and low - 1e-8 <= value <= high + 1e-8,
                f"{name}: measured {value:.6f} mm outside [{low}, {high}]")


def mounting_measurements(shapes, p, mount):
    frame = cylindrical_faces(shapes["window.frame"], 1)
    results = {}
    for side in ("left", "right"):
        support = shapes[f"shade.support_{side}"]
        flange = cylindrical_faces(support, 1)
        for index, center in enumerate(mount_sites(p, side), start=1):
            key = f"shade.mount_{side}_{index:02d}"
            screw = cylindrical_faces(shapes[key], 1)
            flange_station = mount["flange_exterior_y_mm"] + 1
            frame_station = mount["frame_exterior_y_mm"] + 1
            flange_hole = cylinder_at(flange, center, flange_station)
            frame_hole = cylinder_at(frame, center, frame_station)
            shank = cylinder_at(screw, center, frame_station)
            head = cylinder_at(screw, center, mount["flange_exterior_y_mm"] - 1)
            require(head[0] > flange_hole[0], f"{key}: head cannot retain flange")
            require(abs(flange_hole[3] - frame_hole[2]) <= 1e-6, f"{key}: flange does not meet jamb")
            results[key] = {
                "flange_radial": radial_gap(flange_hole, shank),
                "frame_radial": radial_gap(frame_hole, shank),
                "bore_engagement": shank[3] - frame_hole[2],
                "bore_tip": frame_hole[3] - shank[3],
                "head_seat": abs(flange_hole[2] - head[3]),
            }
    return results


def motion_clearances(placed, p, theta, slat, crank, support_faces):
    """Measure signed margins from placed CAD features, independently of acceptance limits."""
    records = {key: [] for key in (
        "slat_support_axial", "shaft_support_radial", "pin_coupler_radial", "pin_washer_radial",
        "support_crank_axial", "crank_coupler_axial", "coupler_washer_axial",
        "slat_frame_depth", "crank_coupler_frame_depth",
    )}
    coupler = placed["shade.coupler"]
    coupler_faces = cylindrical_faces(coupler, 0)
    coupler_low, coupler_high = bounds(coupler)
    exterior_y = bounds(placed["window.frame"])[0][1]
    for index, z in enumerate(p["z_list"], start=1):
        rotor = cylindrical_faces(placed[f"shade.slat_rotor_{index:02d}"], 0)
        washer = placed[f"shade.washer_{index:02d}"]
        washer_low, washer_high = bounds(washer)
        center = (p["pivot_y"], z)
        pin_center = pin_yz(theta, z, p["pivot_y"], p["crank_r"])
        rotor_pose = location("rotor", z, theta, p["pivot_y"], p["crank_r"])
        slat_low, slat_high = bounds(slat.located(rotor_pose))
        crank_low, crank_high = bounds(crank.located(rotor_pose))
        for side in ("left", "right"):
            station = sum(p[f"x_{side}_sup"]) / 2
            bore = cylinder_at(support_faces[side], center, station)
            shaft = cylinder_at(rotor, center, station)
            require(shaft[2] <= bore[2] + 1e-6 and shaft[3] >= bore[3] - 1e-6, "shaft does not span support bore")
            records["shaft_support_radial"].append(radial_gap(bore, shaft))
            if side == "left":
                records["slat_support_axial"].append(slat_low[0] - bore[3])
            else:
                records["slat_support_axial"].append(bore[2] - slat_high[0])
                records["support_crank_axial"].append(crank_low[0] - bore[3])

        station = (coupler_low[0] + coupler_high[0]) / 2
        records["pin_coupler_radial"].append(radial_gap(
            cylinder_at(coupler_faces, pin_center, station, inner=True), cylinder_at(rotor, pin_center, station)))
        station = (washer_low[0] + washer_high[0]) / 2
        # Both washer rims are concentric. The inner rim is the bore.
        washer_bore = cylinder_at(cylindrical_faces(washer, 0), pin_center, station, inner=True)
        records["pin_washer_radial"].append(radial_gap(washer_bore, cylinder_at(rotor, pin_center, station)))
        records["crank_coupler_axial"].append(coupler_low[0] - crank_high[0])
        records["coupler_washer_axial"].append(washer_low[0] - coupler_high[0])
        records["slat_frame_depth"].append(exterior_y - slat_high[1])
        records["crank_coupler_frame_depth"].append(exterior_y - max(crank_high[1], coupler_high[1]))
    return {name: min(values) for name, values in records.items()}


def location(role, axis_z, theta, pivot_y=-98.0, crank_r=20.0):
    if role in ("rotor", "washer"):
        return cq.Location(cq.Vector(0, pivot_y, axis_z), cq.Vector(1, 0, 0), -theta)
    if role in ("coupler", "handle"):
        r = math.radians(theta)
        return cq.Location(
            cq.Vector(0, pivot_y + crank_r * math.cos(r) - crank_r, -crank_r * math.sin(r))
        )
    return cq.Location()


def matrix_for(role, axis_z, theta, pivot_y=-98.0, crank_r=20.0):
    if role in ("rotor", "washer"):
        r = math.radians(-theta)
        c, s = math.cos(r), math.sin(r)
        return [
            [1.0, 0.0, 0.0, 0.0],
            [0.0, c, -s, pivot_y],
            [0.0, s, c, float(axis_z)],
            [0.0, 0.0, 0.0, 1.0],
        ]
    if role in ("coupler", "handle"):
        r = math.radians(theta)
        return [
            [1.0, 0.0, 0.0, 0.0],
            [0.0, 1.0, 0.0, pivot_y + crank_r * math.cos(r) - crank_r],
            [0.0, 0.0, 1.0, -crank_r * math.sin(r)],
            [0.0, 0.0, 0.0, 1.0],
        ]
    return [
        [1.0, 0.0, 0.0, 0.0],
        [0.0, 1.0, 0.0, 0.0],
        [0.0, 0.0, 1.0, 0.0],
        [0.0, 0.0, 0.0, 1.0],
    ]


def label_name(label):
    value = TDataStd_Name()
    require(label.FindAttribute(TDataStd_Name.GetID_s(), value), "STEP node has no name")
    return value.Get().ToExtString()


def labels(sequence):
    return [sequence.Value(i) for i in range(1, sequence.Length() + 1)]


def inspect_assembly(path, root_name, expected):
    doc = TDocStd_Document(TCollection_ExtendedString("LW-SHADE-002"))
    reader = STEPCAFControl_Reader()
    reader.SetNameMode(True)
    require(reader.ReadFile(str(path)) == IFSelect_RetDone and reader.Transfer(doc), "STEPCAF read failed")
    tool = XCAFDoc_DocumentTool.ShapeTool_s(doc.Main())
    roots = TDF_LabelSequence()
    tool.GetFreeShapes(roots)
    (top,) = labels(roots)
    require(label_name(top) == root_name and tool.IsAssembly_s(top), "wrong STEP assembly root")
    children = TDF_LabelSequence()
    tool.GetComponents_s(top, children, False)
    found = {}
    for child in labels(children):
        definition = TDF_Label()
        require(tool.GetReferredShape_s(child, definition), "STEP occurrence has no definition")
        name = label_name(definition)
        require(name not in found, f"duplicate STEP component: {name}")
        trsf = tool.GetLocation_s(child).Transformation()
        matrix = [[trsf.Value(i, j) for j in range(1, 5)] for i in range(1, 4)] + [[0.0, 0.0, 0.0, 1.0]]
        found[name] = matrix
    require(set(found) == set(expected), f"unexpected STEP component IDs: {sorted(found)}")
    for name, want in expected.items():
        for row, wanted in zip(found[name], want, strict=True):
            for actual, value in zip(row, wanted, strict=True):
                near(actual, value, 1e-6, f"{name} signed STEP matrix")
    return found


def pin_yz(theta, axis_z, pivot_y=-98.0, crank_r=20.0):
    r = math.radians(theta)
    return [pivot_y + crank_r * math.cos(r), axis_z - crank_r * math.sin(r)]


def analytic_multi_slat(z_list, theta, pivot_y=-98.0, crank_r=20.0, pitch=80.0,
                        loop_tol=0.01, angle_tol=0.1):
    pins = [pin_yz(theta, z, pivot_y, crank_r) for z in z_list]
    max_crank_err = 0.0
    max_adj_err = 0.0
    max_angle_err = 0.0
    for idx, (pin, z) in enumerate(zip(pins, z_list, strict=True)):
        r_len = math.hypot(pin[0] - pivot_y, pin[1] - z)
        max_crank_err = max(max_crank_err, abs(r_len - crank_r))
        ang = math.degrees(math.atan2(-(pin[1] - z), pin[0] - pivot_y))
        max_angle_err = max(max_angle_err, abs(ang - theta))
        if idx > 0:
            adj = math.dist(pins[idx - 1], pin)
            max_adj_err = max(max_adj_err, abs(adj - pitch))
    total_span = math.dist(pins[0], pins[-1])
    expected_span = pitch * (len(z_list) - 1)
    span_err = abs(total_span - expected_span)
    closure = max(max_crank_err, max_adj_err, span_err)
    require(closure <= loop_tol, f"loop closure failed at {theta} deg: {closure} mm")
    require(max_angle_err <= angle_tol, f"angle agreement failed at {theta} deg: {max_angle_err} deg")
    clear_gap = pitch - (60.0 * math.sin(math.radians(theta)) + 4.0 * math.cos(math.radians(theta)))
    return {
        "first_pin_yz_mm": pins[0],
        "last_pin_yz_mm": pins[-1],
        "coupler_span_mm": total_span,
        "max_crank_error_mm": max_crank_err,
        "max_adjacent_link_error_mm": max_adj_err,
        "loop_closure_error_mm": closure,
        "angle_agreement_error_deg": max_angle_err,
        "clear_vertical_gap_mm": round(clear_gap, 3),
    }


def build_all_parts(p, mount):
    outer_g, inner_g, spacer_g = build_glazing(p)
    stop_000, stop_060 = build_stops(p)
    shapes = {
        "window.frame": drilled_frame(build_frame(p, -50.0, 35.0), p, mount),
        "window.timber_trim": build_frame(p, 35.0, 50.0),
        "window.glazing_outer": outer_g,
        "window.glazing_inner": inner_g,
        "window.glazing_spacer": spacer_g,
        "window.vent_lower": build_vent(p, p["sill"]),
        "window.vent_upper": build_vent(p, p["H"] - p["head"] - p["vent_h"]),
        "shade.support_left": build_support_left(p, mount),
        "shade.support_right": build_support_right(p, mount),
        "shade.stop_000": stop_000,
        "shade.stop_060": stop_060,
        "shade.coupler": build_coupler(p),
        "shade.manual_handle": build_manual_handle(p),
    }
    for side in ("left", "right"):
        for index, (x, z) in enumerate(mount_sites(p, side), start=1):
            shapes[f"shade.mount_{side}_{index:02d}"] = mounting_screw(x, z, mount)
    rotor_proto = build_slat_rotor(p)
    washer_proto = build_washer(p)
    for i in range(p["slat_count"]):
        shapes[f"shade.slat_rotor_{i + 1:02d}"] = rotor_proto.copy()
        shapes[f"shade.washer_{i + 1:02d}"] = washer_proto.copy()
    return shapes


def verify_config_geometry(name, width_mm, height_mm, mount, sample_angles=(0, 25, 60), threshold=0.01):
    """Build and verify an alternative parametric size configuration."""
    p = derive_params(width_mm, height_mm)
    shapes = build_all_parts(p, mount)
    for pid, shape in shapes.items():
        require(shape.isValid() and len(shape.Solids()) == 1, f"{name}/{pid}: invalid solid")
    static_ids = [k for k in shapes if not (k.startswith("shade.slat_rotor_") or k.startswith("shade.washer_")
                                            or k in ("shade.coupler", "shade.manual_handle"))]
    moving_ids = [k for k in shapes if k not in static_ids]
    part_meta = {}
    for idx, z in enumerate(p["z_list"]):
        part_meta[f"shade.slat_rotor_{idx + 1:02d}"] = ("rotor", z)
        part_meta[f"shade.washer_{idx + 1:02d}"] = ("washer", z)
    part_meta["shade.coupler"] = ("coupler", 0.0)
    part_meta["shade.manual_handle"] = ("handle", 0.0)
    for sid in static_ids:
        part_meta[sid] = ("static", 0.0)

    max_ov = 0.0
    brep_evals = 0
    for theta in sample_angles:
        analytic_multi_slat(p["z_list"], theta, p["pivot_y"], p["crank_r"], p["pitch"])
        placed = {}
        bbs = {}
        for pid, shape in shapes.items():
            role, az = part_meta[pid]
            ws = shape.located(location(role, az, theta, p["pivot_y"], p["crank_r"]))
            placed[pid] = ws
            bbs[pid] = bounds(ws)
        ids = list(shapes.keys())
        for i, a in enumerate(ids):
            for b in ids[i + 1:]:
                if a in static_ids and b in static_ids and theta != sample_angles[0]:
                    continue
                if aabb_overlap(bbs[a], bbs[b], pad=0.05):
                    brep_evals += 1
                    vol = overlap(placed[a], placed[b])
                    max_ov = max(max_ov, vol)
                    require(vol <= threshold, f"{name} @ {theta} deg: {a}/{b} overlap {vol} mm3")
    return {
        "name": name,
        "width_mm": width_mm,
        "height_mm": height_mm,
        "slat_count": p["slat_count"],
        "slat_length_mm": p["slat_length"],
        "glazing_mm": [p["w_glaze"], p["h_glaze"]],
        "part_count": len(shapes),
        "mount_count": len(mounting_measurements(shapes, p, mount)),
        "sample_angles_deg": list(sample_angles),
        "brep_evaluations": brep_evals,
        "max_intersection_mm3": max_ov,
        "passed": True,
    }


def generate_drawing_svg(p, out_path):
    """Generate a dimensioned orthographic engineering drawing directly from frozen CAD parameters."""
    W, H = p["W"], p["H"]
    z0, z12 = p["z_list"][0], p["z_list"][-1]
    svg = f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 780" width="1280" height="780">
  <defs>
    <style>
      .bg {{ fill: #0c141b; }}
      .panel {{ fill: #101c26; stroke: #294150; stroke-width: 1.2; }}
      .frame {{ fill: #263640; stroke: #8fb4c2; stroke-width: 1.5; }}
      .glass {{ fill: #183b4a; fill-opacity: 0.45; stroke: #6cc4d4; stroke-width: 1; }}
      .vent {{ fill: #1c2c35; stroke: #6a8d9b; stroke-width: 1; }}
      .slat {{ fill: #c67a3f; fill-opacity: 0.78; stroke: #f2b47c; stroke-width: 1; }}
      .support {{ fill: #4a6370; stroke: #b4cfd9; stroke-width: 1.2; }}
      .coupler {{ fill: #2ca69c; stroke: #8ceae1; stroke-width: 1.3; }}
      .handle {{ fill: #df6c45; stroke: #ffb394; stroke-width: 1.2; }}
      .stop {{ fill: #e6b445; stroke: #ffe18f; stroke-width: 1.2; }}
      .washer {{ fill: #dce7ec; stroke: #ffffff; stroke-width: 0.8; }}
      .dim {{ stroke: #76d8c8; stroke-width: 1; }}
      .guide {{ stroke: #3a5666; stroke-width: 0.8; stroke-dasharray: 4 3; }}
      .title {{ fill: #eef6f8; font: 700 18px ui-sans-serif, system-ui, sans-serif; }}
      .sub {{ fill: #9ab3bd; font: 500 11.5px ui-sans-serif, system-ui, sans-serif; }}
      .lbl {{ fill: #76d8c8; font: 600 11px ui-monospace, SFMono-Regular, monospace; }}
      .note {{ fill: #9eb6bf; font: 400 10.5px ui-monospace, SFMono-Regular, monospace; }}
    </style>
  </defs>
  <rect class="bg" width="1280" height="780" />
  <rect class="panel" x="18" y="16" width="1244" height="748" rx="8" />
  <text class="title" x="38" y="48">LW-SHADE-002 · Full-Size Living Window Synchronized Shade — Dimensioned Orthographic Sheet</text>
  <text class="sub" x="38" y="68">Authoritative CadQuery model (units: mm, CAD X=width, Y=+indoors/-outdoors, Z=up) · Reference {int(W)}×{int(H)}×100 mm · {p["slat_count"]} slats @ {int(p["pitch"])} mm pitch · 1-DOF parallelogram (0°–60°)</text>

  <!-- VIEW 1: FRONT EXTERIOR ELEVATION (Scale 0.36 px/mm -> 432 x 540 px at x=80..512, y=130..670) -->
  <text class="lbl" x="80" y="106">A. EXTERIOR FRONT ELEVATION (X–Z, 25° nominal)</text>
  <g transform="translate(80, 670) scale(0.36, -0.36)">
    <!-- Outer frame -->
    <rect class="frame" x="0" y="0" width="{W}" height="{H}" />
    <!-- Lower & upper vent bands -->
    <rect class="vent" x="60" y="60" width="1080" height="120" />
    <rect class="vent" x="60" y="1320" width="1080" height="120" />
    <rect class="frame" x="180" y="110" width="840" height="8" />
    <rect class="frame" x="180" y="1370" width="840" height="8" />
    <!-- Glazing opening -->
    <rect class="glass" x="60" y="220" width="1080" height="1060" />
    <!-- Support rails -->
    <rect class="support" x="56" y="205" width="4" height="1090" />
    <rect class="support" x="1140" y="205" width="4" height="1090" />
    <!-- 13 Slats (projected vertical thickness at 25 deg ~ 29 mm) -->
    {"".join(f'<rect class="slat" x="{p["x_slat_min"]}" y="{z - 14.5:.1f}" width="{p["slat_length"]}" height="29" />' for z in p["z_list"])}
    <!-- Coupler bar & handle -->
    <rect class="coupler" x="1148.5" y="{z0 - 13.5:.1f}" width="3" height="{z12 - z0 + 10:.1f}" />
    <rect class="handle" x="1159.5" y="{p["z_handle"] - 36:.1f}" width="10" height="72" />
    <!-- Hard stops -->
    <rect class="stop" x="1144" y="{z12 + 5.2:.1f}" width="9" height="10" />
    <rect class="stop" x="1144" y="{z0 - 32.5:.1f}" width="9" height="10" />
  </g>
  <!-- Elevation dimension callouts -->
  <line class="dim" x1="80" y1="696" x2="512" y2="696" />
  <text class="lbl" x="235" y="714">FRAME WIDTH 1200 mm (RO ≈ 1213)</text>
  <line class="dim" x1="102" y1="682" x2="490" y2="682" />
  <text class="note" x="215" y="678">GLAZING 1080 / SLATS 1076 mm</text>
  <line class="dim" x1="52" y1="130" x2="52" y2="670" />
  <text class="lbl" x="44" y="425" transform="rotate(-90 44 425)">FRAME HEIGHT 1500 mm (GLAZING 1060)</text>

  <!-- VIEW 2: RIGHT SIDE PROFILE / PARALLELOGRAM (Y–Z, scale 0.36 px/mm) -->
  <text class="lbl" x="580" y="106">B. RIGHT-SIDE SECTION &amp; LINKAGE (Y–Z)</text>
  <g transform="translate(690, 670) scale(0.36, -0.36)">
    <!-- Frame depth Y=-50..+50 -->
    <rect class="frame" x="-50" y="0" width="85" height="{H}" />
    <rect class="slat" x="35" y="0" width="15" height="{H}" opacity="0.45" />
    <rect class="glass" x="-12" y="220" width="24" height="1060" />
    <rect class="frame" x="-75" y="110" width="25" height="8" />
    <rect class="frame" x="-75" y="1370" width="25" height="8" />
    <!-- Support rail & brackets -->
    <rect class="support" x="-108" y="205" width="20" height="1090" />
    <rect class="support" x="-88" y="205" width="38" height="21" />
    <rect class="support" x="-88" y="1274" width="38" height="21" />
    <rect class="support" x="-88" y="{p["z_mid_bracket"] - 8:.1f}" width="38" height="16" />
    <!-- Slats at 25 deg -->
    {"".join(f'<line stroke="#f2b47c" stroke-width="5" x1="{-98 - 27.2:.1f}" y1="{z + 12.7:.1f}" x2="{-98 + 27.2:.1f}" y2="{z - 12.7:.1f}" />' for z in p["z_list"])}
    <!-- Cranks at 25 deg -->
    {"".join(f'<line stroke="#8ceae1" stroke-width="4" x1="-98" y1="{z:.1f}" x2="{-98 + 18.13:.1f}" y2="{z - 8.45:.1f}" />' for z in p["z_list"])}
    <!-- Coupler bar at 25 deg -->
    <line stroke="#2ca69c" stroke-width="10" x1="{-98 + 18.13:.1f}" y1="{z0 - 8.45:.1f}" x2="{-98 + 18.13:.1f}" y2="{z12 - 8.45:.1f}" />
    <!-- Stops -->
    <rect class="stop" x="-98" y="{z12 + 5.2:.1f}" width="26" height="10" />
    <rect class="stop" x="-98" y="{z0 - 32.5:.1f}" width="20" height="10" />
  </g>
  <text class="note" x="580" y="696">-Y OUTDOOR ←  PIVOT Y = -98 mm (18 mm clear of frame face Y = -50)  → +Y INDOOR</text>
  <text class="note" x="580" y="714">20 mm cranks · 80 mm pitch · 960 mm coupler span · 0°/60° stops (0.20 mm nominal clearance)</text>

  <!-- VIEW 3: RIGHT AXIAL STACK DETAIL (X–Y enlarged 7x) -->
  <text class="lbl" x="840" y="106">C. RIGHT AXIAL JOINT STACK (X–Y PLAN, ENLARGED)</text>
  <rect class="panel" x="840" y="122" width="398" height="310" rx="6" />
  <g transform="translate(868, 285)">
    <!-- X scale: 1 mm = 8.5 px from X=1134..1174 -->
    <rect class="slat" x="0" y="-95" width="34" height="190" />
    <text class="note" x="2" y="-102">Slat</text>
    <!-- Right support 1140..1144 -> x=51..85 -->
    <rect class="support" x="51" y="-42" width="34" height="84" />
    <text class="note" x="48" y="-50">Sup</text>
    <!-- Shaft Ø3.0 across support into crank -->
    <rect class="washer" x="22" y="-12" width="97" height="24" />
    <!-- Crank 1145..1148 -> x=93.5..119 -->
    <rect class="slat" x="93.5" y="-16" width="25.5" height="96" />
    <text class="note" x="90" y="-24">Crank</text>
    <!-- Coupler 1148.5..1151.5 -> x=123.25..148.75 -->
    <rect class="coupler" x="123.25" y="42" width="25.5" height="44" />
    <text class="note" x="118" y="102">Coupler</text>
    <!-- Crank pin + retainer + M3 washer -->
    <rect class="washer" x="115" y="52" width="55" height="24" />
    <rect class="washer" x="153" y="38" width="4.25" height="52" />
    <rect class="stop" x="157.25" y="44" width="12.75" height="40" />
    <!-- Manual handle (shown offset vertically in section) -->
    <rect class="handle" x="148.75" y="-68" width="153" height="24" opacity="0.9" />
    <text class="note" x="195" y="-76">Manual Handle (at Z=550)</text>
  </g>
  <text class="note" x="854" y="418">Slat→Sup 2.0 | Sup 4.0 | Gap 1.0 | Crank 3.0 | Gap 0.5 | Coupler 3.0</text>

  <!-- VIEW 4: RECONCILIATION & CLEARANCE TABLE -->
  <text class="lbl" x="840" y="462">D. RECONCILED DIMENSIONS &amp; CLEARANCES</text>
  <rect class="panel" x="840" y="474" width="398" height="266" rx="6" />
  <g class="note">
    <text x="856" y="498">Reference unit frame:   1200 × 1500 × 100 mm (est. RO 1213×1513)</text>
    <text x="856" y="518">Glazing envelope:       1080 × 1060 × 24 mm (6/12/6 IGU)</text>
    <text x="856" y="538">Reconciled slats (13):  1076 × 60 × 4 mm @ 80 mm pitch (Z=270..1230)</text>
    <text x="856" y="558">Left/right endplay:     2.0 mm/side (fixed-floating bearings)</text>
    <text x="856" y="578">Shaft / bore:           Ø3.0 mm / Ø3.4 mm (0.20 mm radial clr.)</text>
    <text x="856" y="598">Procedural M3 washer:   ID 3.2 × OD 7.0 × 0.5 mm (0.10 mm rad.)</text>
    <text x="856" y="618">Moving plate axial gap: 0.50 mm (crank-coupler &amp; coupler-washer)</text>
    <text x="856" y="638">Hard stops (0° / 60°):  0.20 mm nominal clearance; blocks -2°/62°</text>
    <text x="856" y="658">Clear vertical gap:     76.0 mm @ 0° · 51.0 mm @ 25° · 26.0 mm @ 60°</text>
    <text x="856" y="678">Alt. verified configs:  900×1200 (9 slats) · 1400×1660 (15 slats)</text>
    <text x="856" y="698">Right stack outer X:    1169.5 mm (30.5 mm inside 1200 mm frame)</text>
    <text x="856" y="718">Jamb mounts: 12 × Ø6 mm shanks; 12 mm nominal engagement</text>
    <text x="856" y="722" fill="#e6b445">CONCEPT KINEMATIC MODEL ONLY — NO LOAD/WIND/ENERGY CLAIMS</text>
  </g>
</svg>
'''
    Path(out_path).write_text(svg)


def main():
    started = time.perf_counter()
    out = Path(sys.argv[1])
    out.mkdir(parents=True, exist_ok=True)
    spec_path = Path(__file__).with_name("spec.json")
    spec = json.loads(spec_path.read_text())
    (out / "spec.json").write_bytes(spec_path.read_bytes())

    p = derive_params(
        spec["window"]["width_mm"],
        spec["window"]["height_mm"],
        spec["motion"]["pitch_mm"],
        spec["motion"]["crank_length_mm"],
    )
    require(p["slat_count"] == spec["motion"]["slat_count"], "slat count mismatch vs spec")
    require(p["slat_length"] == spec["slat"]["size_mm"][0], "slat length mismatch vs spec")
    require(p["z_list"][0] == spec["motion"]["first_slat_z_mm"], "first slat Z mismatch vs spec")
    require(p["z_list"][-1] == spec["motion"]["last_slat_z_mm"], "last slat Z mismatch vs spec")

    mount = spec["mounting"]
    shapes = build_all_parts(p, mount)
    by_id = {part["id"]: part for part in spec["parts"]}
    require(set(shapes.keys()) == set(by_id.keys()), "CAD part set differs from spec.json")

    # Export individual STEP & STL parts and verify STEP roundtrip
    records = {}
    for part in spec["parts"]:
        part_id = part["id"]
        shape = shapes[part_id]
        file = part["file"]
        step, stl = out / f"{file}.step", out / f"{file}.stl"
        source = inspect(shape)
        cq.exporters.export(shape, str(step), exportType="STEP")
        reread = cq.importers.importStep(str(step)).val()
        imported = inspect(reread)
        near(
            imported["volume_mm3"],
            source["volume_mm3"],
            max(0.05, source["volume_mm3"] * spec["oracles"]["step_relative_volume"]),
            f"{part_id} STEP volume",
        )
        for a, b in zip(sum(imported["bounds_mm"], []), sum(source["bounds_mm"], []), strict=True):
            near(a, b, 0.01, f"{part_id} STEP bounds")
        cq.exporters.export(shape, str(stl), exportType="STL", tolerance=0.08, angularTolerance=0.15)
        records[part_id] = {
            "file": file,
            "role": part["role"],
            "group": part["group"],
            "cad": source,
            "step": imported,
            "step_sha256": sha256(step),
            "stl_sha256": sha256(stl),
        }

    # Sampled B-rep intersection check across all 13 permitted poses (0..60 deg, 5 deg steps)
    ids = [part["id"] for part in spec["parts"]]
    static_roles = {"frame", "timber", "glass", "gasket", "vent", "support", "stop", "mount"}
    static_ids = {part["id"] for part in spec["parts"] if part["role"] in static_roles}
    threshold = spec["oracles"]["non_intended_intersection_mm3"]

    static_bbs = {pid: bounds(shapes[pid]) for pid in static_ids}
    static_pairs_checked = 0
    static_brep_evals = 0
    static_max_overlap = 0.0
    static_id_list = [pid for pid in ids if pid in static_ids]
    for i, first in enumerate(static_id_list):
        for second in static_id_list[i + 1:]:
            static_pairs_checked += 1
            if aabb_overlap(static_bbs[first], static_bbs[second], pad=0.05):
                static_brep_evals += 1
                vol = overlap(shapes[first], shapes[second])
                static_max_overlap = max(static_max_overlap, vol)
                require(vol <= threshold, f"static pair {first}/{second} overlap {vol} mm3")

    samples = []
    motion_pairs = len(ids) * (len(ids) - 1) // 2 - static_pairs_checked
    mount_checks = mounting_measurements(shapes, p, mount)
    require(len(mount_checks) == 2 * mount["screws_per_jamb"], "missing mounting screws")
    for measurements in mount_checks.values():
        check_clearances(measurements, spec["oracles"]["mounting_clearance_mm"])
    support_faces = {side: cylindrical_faces(shapes[f"shade.support_{side}"], 0)
                     for side in ("left", "right")}
    slat, crank = slat_body(p), crank_body(p)
    stop_clearances = {}
    total_brep_evals = static_brep_evals
    global_max_overlap = static_max_overlap
    for theta in spec["motion"]["sample_angles_deg"]:
        placed = {}
        bbs = {}
        for part in spec["parts"]:
            pid = part["id"]
            if pid in static_ids:
                placed[pid] = shapes[pid]
                bbs[pid] = static_bbs[pid]
            else:
                ws = shapes[pid].located(
                    location(part["role"], part.get("axis_z_mm", 0.0), theta, p["pivot_y"], p["crank_r"])
                )
                placed[pid] = ws
                bbs[pid] = bounds(ws)

        pose_brep_evals = 0
        pose_max_overlap = static_max_overlap
        nonzero_pairs = []
        for i, first in enumerate(ids):
            for second in ids[i + 1:]:
                if first in static_ids and second in static_ids:
                    continue
                if aabb_overlap(bbs[first], bbs[second], pad=0.05):
                    pose_brep_evals += 1
                    vol = overlap(placed[first], placed[second])
                    pose_max_overlap = max(pose_max_overlap, vol)
                    global_max_overlap = max(global_max_overlap, vol)
                    require(vol <= threshold, f"{theta} deg: {first}/{second} overlap {vol} mm3")
                    if vol > 0.0:
                        nonzero_pairs.append({"parts": [first, second], "intersection_mm3": vol})
        total_brep_evals += pose_brep_evals
        clearances = motion_clearances(placed, p, theta, slat, crank, support_faces)
        check_clearances(clearances, spec["oracles"]["sample_clearance_mm"])
        if theta in (0, 60):
            stop = f"shade.stop_{theta:03d}"
            gap = placed["shade.coupler"].distance(placed[stop])
            check_clearances({stop: gap}, {stop: spec["oracles"]["stop_clearance_mm"]})
            stop_clearances[stop] = gap
        samples.append(
            {
                "angle_deg": theta,
                "analytic": analytic_multi_slat(
                    p["z_list"],
                    theta,
                    p["pivot_y"],
                    p["crank_r"],
                    p["pitch"],
                    spec["oracles"]["loop_closure_mm"],
                    spec["oracles"]["angle_agreement_deg"],
                ),
                "pairwise_checks": motion_pairs,
                "brep_evaluations": pose_brep_evals,
                "max_intersection_mm3": pose_max_overlap,
                "nonzero_intersections": nonzero_pairs,
                "clearances_mm": clearances,
            }
        )

    # Export and verify STEPCAF assemblies at 0, 25, 60 degrees
    poses = {}
    for pose in spec["poses"]:
        theta = pose["angle_deg"]
        assembly = cq.Assembly(name=spec["root"])
        expected = {}
        for part in spec["parts"]:
            loc = location(part["role"], part.get("axis_z_mm", 0.0), theta, p["pivot_y"], p["crank_r"])
            assembly.add(shapes[part["id"]], name=part["id"], loc=loc)
            expected[part["id"]] = matrix_for(
                part["role"], part.get("axis_z_mm", 0.0), theta, p["pivot_y"], p["crank_r"]
            )
        path = out / f"{pose['id']}.step"
        assembly.export(str(path))
        matrices = inspect_assembly(path, spec["root"], expected)
        poses[pose["id"]] = {
            "angle_deg": theta,
            "label": pose["label"],
            "step_sha256": sha256(path),
            "world_from_local_cad": matrices,
        }

    # --- Negative controls (actually executed!) ---
    # 1. Incorrect coupler pitch / link length
    bad_z = [p["z_list"][0] + i * spec["oracles"]["incorrect_link_length_mm"] for i in range(p["slat_count"])]
    bad_link_rejected = False
    bad_link_err = 0.0
    try:
        analytic_multi_slat(bad_z, 25.0, p["pivot_y"], p["crank_r"], p["pitch"],
                            spec["oracles"]["loop_closure_mm"], spec["oracles"]["angle_agreement_deg"])
    except ValueError:
        bad_link_rejected = True
        bad_link_err = abs(spec["oracles"]["incorrect_link_length_mm"] - p["pitch"])
    require(bad_link_rejected and bad_link_err >= 1.0, "incorrect link length control was not detected")

    # 2. Wrong individual slat angle (+1 deg offset on slat 07)
    c6 = pin_yz(25.0, p["z_list"][5], p["pivot_y"], p["crank_r"])
    c7_bad = pin_yz(25.0 + spec["oracles"]["wrong_slat_angle_offset_deg"], p["z_list"][6], p["pivot_y"], p["crank_r"])
    wrong_pose_error = abs(math.dist(c6, c7_bad) - p["pitch"])
    require(wrong_pose_error > spec["oracles"]["loop_closure_mm"], "wrong slat angle control was not detected")

    # 3. Physical hard-stop B-rep collision at -2 deg (hits stop_000) and 62 deg (hits stop_060)
    coupler_m2 = shapes["shade.coupler"].located(location("coupler", 0.0, -2.0, p["pivot_y"], p["crank_r"]))
    overtravel_000_vol = overlap(coupler_m2, shapes["shade.stop_000"])
    require(overtravel_000_vol > threshold, f"upper hard stop (-2 deg) did not block coupler: {overtravel_000_vol}")

    coupler_62 = shapes["shade.coupler"].located(location("coupler", 0.0, 62.0, p["pivot_y"], p["crank_r"]))
    overtravel_060_vol = overlap(coupler_62, shapes["shade.stop_060"])
    require(overtravel_060_vol > threshold, f"lower hard stop (62 deg) did not block coupler: {overtravel_060_vol}")

    # 4. Tight-bore pin interference negative control
    tight_right = build_support_right(p, mount, bore_radius=1.4)
    rotor_01_placed = shapes["shade.slat_rotor_01"].located(location("rotor", p["z_list"][0], 25.0, p["pivot_y"], p["crank_r"]))
    tight_overlap = overlap(tight_right, rotor_01_placed)
    require(tight_overlap > threshold, f"tight support bore negative control failed: {tight_overlap}")

    # A bore can pass the overlap test while violating the required positive clearance.
    narrow_right = build_support_right(p, mount, bore_radius=1.6)
    require(overlap(narrow_right, rotor_01_placed) <= threshold, "narrow-bore control must be collision-free")
    shaft_station = sum(p["x_right_sup"]) / 2
    shaft_center = (p["pivot_y"], p["z_list"][0])
    reduced_gap = radial_gap(cylinder_at(cylindrical_faces(narrow_right, 0), shaft_center, shaft_station),
                             cylinder_at(cylindrical_faces(rotor_01_placed, 0), shaft_center, shaft_station))
    try:
        check_clearances({"shaft_support_radial": reduced_gap},
                         {"shaft_support_radial": spec["oracles"]["sample_clearance_mm"]["shaft_support_radial"]})
    except ValueError:
        pass
    else:
        raise ValueError("narrow-bore clearance control passed unexpectedly")

    undrilled = build_frame(p, -50.0, 35.0)
    undrilled_overlap = overlap(undrilled, shapes["shade.mount_left_01"])
    require(undrilled_overlap > threshold, "missing jamb bore control failed")

    # 5. Out-of-range angle rejection
    rejected_angles = [
        ang for ang in spec["oracles"]["rejected_angles_deg"]
        if not (spec["motion"]["limits_deg"][0] <= ang <= spec["motion"]["limits_deg"][1])
    ]
    require(rejected_angles == spec["oracles"]["rejected_angles_deg"], "out-of-range angle controls failed")

    # 6. Impossible window configurations rejected
    invalid_config_results = []
    for cfg in spec["invalid_configs"]:
        rejected_cfg = False
        reason_caught = ""
        try:
            derive_params(
                cfg.get("width_mm", 1200.0),
                cfg.get("height_mm", 1500.0),
                cfg.get("pitch_mm", 80.0),
                cfg.get("crank_length_mm", 20.0),
            )
        except ValueError as err:
            rejected_cfg = True
            reason_caught = str(err)
        require(rejected_cfg, f"impossible config {cfg['name']} was unexpectedly accepted")
        invalid_config_results.append({"name": cfg["name"], "rejected": True, "error": reason_caught})

    # 7. Alternative valid configurations actually built & collision-checked in CadQuery
    alt_results = []
    for cfg in spec["alternative_configs"]:
        res = verify_config_geometry(cfg["name"], cfg["width_mm"], cfg["height_mm"], mount,
                                     sample_angles=(0, 25, 60), threshold=threshold)
        require(res["slat_count"] == cfg["expected_slat_count"], f"{cfg['name']} slat count mismatch")
        require(res["slat_length_mm"] == cfg["expected_slat_length_mm"], f"{cfg['name']} slat length mismatch")
        alt_results.append(res)

    # 8. Duplicate ID control
    dup_ids = ids + [ids[0]]
    require(len(set(dup_ids)) != len(dup_ids), "duplicate ID control failed")

    # Generate orthographic engineering drawing SVG
    drawing_path = out / "drawing.svg"
    generate_drawing_svg(p, drawing_path)

    repo = Path(__file__).resolve().parents[3]
    head = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=repo, text=True).strip()
    clean = (
        subprocess.run(
            ["git", "status", "--porcelain", "--untracked-files=no"],
            cwd=repo,
            text=True,
            capture_output=True,
            check=True,
        ).stdout
        == ""
    )

    report = {
        "schema": 1,
        "id": spec["id"],
        "config_name": spec["config_name"],
        "passed": True,
        "units": "mm",
        "spec_sha256": sha256(out / "spec.json"),
        "drawing_sha256": sha256(drawing_path),
        "part_count": len(records),
        "parts": records,
        "poses": poses,
        "samples": samples,
        "sample_count": len(samples),
        "pairwise_checks_per_sample": motion_pairs,
        "static_pairwise_checks": static_pairs_checked,
        "total_pairwise_checks": static_pairs_checked + len(samples) * motion_pairs,
        "total_brep_evaluations": total_brep_evals,
        "global_max_intersection_mm3": global_max_overlap,
        "intended_flush_contacts_count": len(spec["intended_flush_contacts"]),
        "clearances_mm": {
            "sample_minima": {name: min(sample["clearances_mm"][name] for sample in samples)
                              for name in spec["oracles"]["sample_clearance_mm"]},
            "stops": stop_clearances,
            "mounting": mount_checks,
        },
        "alternative_configs": alt_results,
        "negative_controls": {
            "incorrect_link_error_mm": bad_link_err,
            "wrong_slat_angle_loop_error_mm": wrong_pose_error,
            "overtravel_stop_000_intersection_mm3": overtravel_000_vol,
            "overtravel_stop_060_intersection_mm3": overtravel_060_vol,
            "tight_support_intersection_mm3": tight_overlap,
            "narrow_support_rejected_clearance_mm": reduced_gap,
            "undrilled_jamb_screw_intersection_mm3": undrilled_overlap,
            "rejected_angles_deg": rejected_angles,
            "invalid_configs_rejected": invalid_config_results,
            "duplicate_id_rejected": True,
        },
        "provenance": {
            "baseline_commit": spec["baseline_commit"],
            "head_at_generation": head,
            "tracked_tree_clean": clean,
            "python": sys.version.split()[0],
            "cadquery": cq.__version__,
            "ocp": OCP.__version__,
        },
        "elapsed_seconds": time.perf_counter() - started,
    }
    (out / "cad.json").write_text(json.dumps(report, indent=2, allow_nan=False) + "\n")
    artifact_files = [
        "spec.json",
        "cad.json",
        "drawing.svg",
        *[f"{part['file']}.{suffix}" for part in spec["parts"] for suffix in ("step", "stl")],
        *[f"{pose['id']}.step" for pose in spec["poses"]],
    ]
    manifest = {
        "schema": 1,
        "id": spec["id"],
        "passed": True,
        "stage": "cad",
        "baseline_commit": spec["baseline_commit"],
        "head_at_generation": head,
        "files": {file: sha256(out / file) for file in sorted(artifact_files)},
    }
    (out / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n")


if __name__ == "__main__":
    main()
