"""
Procedural Blender model of a 3-tier wire storage rack
(tube frame + wire baskets), exported to public/models/shelf.glb.

Run headless:
    blender -b -P blender/build_shelf.py -- [--preview out.png]

Units: metres. Blender is Z-up; the glTF exporter converts to Y-up.
Axes: X = width (left/right), Y = depth (-Y = front), Z = height.
"""
import bpy
import math
import os
import sys
from mathutils import Vector

# ---------------------------------------------------------------- params
W = 0.36          # post centre-to-centre width
D = 0.30          # post centre-to-centre depth
H = 1.00          # back frame height
H_FRONT = 0.80    # height of the front arms (front posts bend back into back posts)
TUBE_R = 0.0095   # 19 mm tube
BEND_R = 0.045    # tube bend radius
FOOT_H = 0.010    # rubber foot height (frame sits on it)

WIRE_R = 0.0024   # basket wire (4.8 mm)
RIM_R = 0.0032    # basket rim wire
BASKET_H = 0.085  # wall height of a basket
BASKET_Z = [0.10, 0.36, 0.62]   # basket bottom heights
WIRE_PITCH = 0.024              # spacing between U-wires (along depth)
BASKET_CORNER_R = 0.018         # bend radius at the U-wire bottom corners

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.normpath(os.path.join(HERE, "..", "public", "models", "shelf.glb"))

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
PREVIEW = argv[argv.index("--preview") + 1] if "--preview" in argv else None


# ---------------------------------------------------------------- helpers
def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def arc(center, r, a0, a1, plane="YZ", n=10):
    """Points on an arc in a plane through `center` (angles in radians)."""
    pts = []
    for i in range(n + 1):
        a = a0 + (a1 - a0) * i / n
        c, s = math.cos(a) * r, math.sin(a) * r
        if plane == "YZ":
            pts.append(Vector((center[0], center[1] + c, center[2] + s)))
        elif plane == "XZ":
            pts.append(Vector((center[0] + c, center[1], center[2] + s)))
        else:  # XY
            pts.append(Vector((center[0] + c, center[1] + s, center[2])))
    return pts


def dedupe(pts, eps=1e-6):
    out = []
    for p in pts:
        if not out or (p - out[-1]).length > eps:
            out.append(p)
    return out


def tube_object(name, paths, radius, material, cyclic=None, res=4):
    """Create one mesh object from several polyline paths swept by a circle."""
    cu = bpy.data.curves.new(name, "CURVE")
    cu.dimensions = "3D"
    cu.bevel_mode = "ROUND"
    cu.bevel_depth = radius
    cu.bevel_resolution = res
    cu.use_fill_caps = True
    for i, path in enumerate(paths):
        path = dedupe(path)
        sp = cu.splines.new("POLY")
        sp.points.add(len(path) - 1)
        for p, co in zip(sp.points, path):
            p.co = (co.x, co.y, co.z, 1.0)
        sp.use_cyclic_u = bool(cyclic and cyclic[i])
    ob = bpy.data.objects.new(name, cu)
    bpy.context.collection.objects.link(ob)
    # convert to mesh
    bpy.context.view_layer.objects.active = ob
    for o in bpy.context.selected_objects:
        o.select_set(False)
    ob.select_set(True)
    bpy.ops.object.convert(target="MESH")
    ob = bpy.context.view_layer.objects.active
    ob.name = name
    ob.data.materials.append(material)
    bpy.ops.object.shade_smooth()
    return ob


def make_material(name, color, metallic, roughness):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    return m


def set_origin(ob, point):
    """Move object origin to `point` (world) without moving geometry."""
    offset = Vector(point) - ob.location
    ob.data.transform(__import__("mathutils").Matrix.Translation(-offset))
    ob.location += offset


# ---------------------------------------------------------------- geometry
def build_frame(mat):
    z0 = FOOT_H
    xl, xr = -W / 2, W / 2
    yf, yb = -D / 2, D / 2
    paths = []

    # Back frame: inverted U across the width, in the XZ plane at y = yb.
    back = [Vector((xl, yb, z0))]
    back += arc((xl + BEND_R, yb, H - BEND_R), BEND_R, math.pi, math.pi / 2, "XZ")
    back += arc((xr - BEND_R, yb, H - BEND_R), BEND_R, math.pi / 2, 0, "XZ")
    back += [Vector((xr, yb, z0))]
    paths.append(back)

    # Front posts: up, bend backwards, horizontal arm welded to back post.
    for x in (xl, xr):
        p = [Vector((x, yf, z0))]
        p += arc((x, yf + BEND_R, H_FRONT - BEND_R), BEND_R, math.pi, math.pi / 2, "YZ")
        p += [Vector((x, yb - TUBE_R * 0.6, H_FRONT))]
        paths.append(p)

    # Low side stretchers (front post -> back post) for stiffness.
    zs = z0 + 0.045
    for x in (xl, xr):
        paths.append([Vector((x, yf + TUBE_R * 0.6, zs)), Vector((x, yb - TUBE_R * 0.6, zs))])

    return tube_object("Frame", paths, TUBE_R, mat, res=6)


def build_feet(mat):
    obs = []
    for x in (-W / 2, W / 2):
        for y in (-D / 2, D / 2):
            bpy.ops.mesh.primitive_cylinder_add(
                vertices=24, radius=TUBE_R * 1.12, depth=FOOT_H + 0.004,
                location=(x, y, (FOOT_H + 0.004) / 2))
            ob = bpy.context.active_object
            bpy.ops.object.shade_smooth()
            ob.data.materials.append(mat)
            obs.append(ob)
    for o in bpy.context.selected_objects:
        o.select_set(False)
    for o in obs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]
    bpy.ops.object.join()
    feet = bpy.context.active_object
    feet.name = "Feet"
    return feet


def build_basket(idx, z, mat):
    # inner extents: basket sits between the posts
    gap = TUBE_R + RIM_R
    x0, x1 = -W / 2 + gap, W / 2 - gap
    y0, y1 = -D / 2 + gap, D / 2 - gap
    zt = z + BASKET_H
    r = BASKET_CORNER_R
    paths, cyc = [], []

    # top rim (rounded rectangle) and a bottom frame
    def rrect(zz, inset, rr):
        a, b, c, d = x0 + inset, x1 - inset, y0 + inset, y1 - inset
        pts = []
        pts += arc((b - rr, c + rr, zz), rr, -math.pi / 2, 0, "XY", 6)
        pts += arc((b - rr, d - rr, zz), rr, 0, math.pi / 2, "XY", 6)
        pts += arc((a + rr, d - rr, zz), rr, math.pi / 2, math.pi, "XY", 6)
        pts += arc((a + rr, c + rr, zz), rr, math.pi, 1.5 * math.pi, "XY", 6)
        return pts

    paths.append(rrect(zt, 0.0, 0.012)); cyc.append(True)
    paths.append(rrect(z + WIRE_R, 0.012, 0.010)); cyc.append(True)

    # U-wires: up the left wall, across the bottom, up the right wall.
    n = int((y1 - y0 - 0.02) / WIRE_PITCH)
    span = n * WIRE_PITCH
    ystart = (y0 + y1) / 2 - span / 2
    xa, xb = x0 + 0.004, x1 - 0.004
    for i in range(n + 1):
        y = ystart + i * WIRE_PITCH
        p = [Vector((xa, y, zt - RIM_R))]
        p += arc((xa + r, y, z + r), r, math.pi, 1.5 * math.pi, "XZ", 6)
        p += arc((xb - r, y, z + r), r, 1.5 * math.pi, 2 * math.pi, "XZ", 6)
        p += [Vector((xb, y, zt - RIM_R))]
        paths.append(p); cyc.append(False)

    # under-bars along the depth (support the U-wires)
    for x in (-W / 6, W / 6):
        paths.append([Vector((x, y0 + 0.01, z - WIRE_R)), Vector((x, y1 - 0.01, z - WIRE_R))])
        cyc.append(False)

    ob = tube_object(f"Basket_{idx + 1}", paths, WIRE_R, mat, cyclic=cyc, res=3)
    set_origin(ob, (0, 0, z))
    return ob


# ---------------------------------------------------------------- preview
def setup_preview(path):
    scn = bpy.context.scene
    scn.render.engine = "CYCLES"
    scn.cycles.samples = 64
    scn.cycles.use_denoising = True
    scn.render.resolution_x, scn.render.resolution_y = 720, 960
    world = bpy.data.worlds.new("W"); scn.world = world
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (0.85, 0.85, 0.85, 1)
    world.node_tree.nodes["Background"].inputs[1].default_value = 0.6
    bpy.ops.mesh.primitive_plane_add(size=6)
    bpy.context.active_object.data.materials.append(
        make_material("Floor", (0.6, 0.57, 0.53), 0, 0.8))
    bpy.ops.object.light_add(type="AREA", location=(1.2, -1.5, 2.2))
    L = bpy.context.active_object; L.data.energy = 300; L.data.size = 1.5
    L.rotation_euler = (math.radians(45), 0, math.radians(38))
    bpy.ops.object.camera_add(location=(1.3, -1.9, 1.7))
    cam = bpy.context.active_object
    cam.data.lens = 50
    d = Vector((0, 0, 0.45)) - cam.location
    cam.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()
    scn.camera = cam
    scn.render.filepath = path
    bpy.ops.render.render(write_still=True)


# ---------------------------------------------------------------- main
def main():
    reset_scene()
    powder = make_material("PowderCoat", (0.105, 0.115, 0.13), 0.0, 0.42)
    rubber = make_material("Rubber", (0.02, 0.02, 0.02), 0.0, 0.8)

    build_frame(powder)
    build_feet(rubber)
    for i, z in enumerate(BASKET_Z):
        build_basket(i, z, powder)

    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=OUT, export_format="GLB", export_apply=True,
        export_yup=True, use_selection=False)
    print("EXPORTED", OUT)

    if PREVIEW:
        setup_preview(os.path.abspath(PREVIEW))


main()
