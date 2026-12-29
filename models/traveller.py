"""The Traveller: a cartoon figure with a big head, big hands and a watch that is far too large.

Every part is a node with its origin at its joint, so that src/client/traveller.ts can move it. Metres; +X is forward,
+Y left, +Z up. He stands with his arms hanging down.
"""
import math

import bpy

SHOULDER, ELBOW, WRIST = 1.24, 1.00, 0.78
HIP, KNEE, ANKLE = 0.78, 0.45, 0.13


class Part:
    def __init__(self, name, at, parent, material):
        self.name, self.at, self.parent, self.material, self.pieces = name, at, parent, material, []

    def _keep(self, mat, smooth=True):
        o = bpy.context.object
        o.data.materials.append(self.material(mat))
        for p in o.data.polygons:
            p.use_smooth = smooth
        self.pieces.append(o)
        return o

    def ball(self, at, size, mat, turn=(0, 0, 0), n=20):
        bpy.ops.mesh.primitive_uv_sphere_add(segments=n, ring_count=max(8, n * 2 // 3), location=at, rotation=turn)
        bpy.context.object.scale = size
        return self._keep(mat)

    def limb(self, a, b, r0, r1, mat, n=14):
        """A round limb from a to b, with rounded ends."""
        d = [b[i] - a[i] for i in range(3)]
        length = math.sqrt(sum(x * x for x in d))
        turn = (0, math.acos(d[2] / length), math.atan2(d[1], d[0]))
        mid = [(a[i] + b[i]) / 2 for i in range(3)]
        bpy.ops.mesh.primitive_cone_add(vertices=n, radius1=r0, radius2=r1, depth=length, location=mid, rotation=turn)
        self._keep(mat)
        self.ball(a, (r0,) * 3, mat, n=n)
        self.ball(b, (r1,) * 3, mat, n=n)

    def ring(self, at, r, thick, mat, turn=(0, 0, 0)):
        bpy.ops.mesh.primitive_torus_add(major_radius=r, minor_radius=thick, major_segments=20, minor_segments=8, location=at, rotation=turn)
        self._keep(mat)

    def disc(self, at, r, depth, mat, turn=(0, 0, 0)):
        bpy.ops.mesh.primitive_cylinder_add(radius=r, depth=depth, vertices=24, location=at, rotation=turn)
        self._keep(mat, False)

    def block(self, at, size, mat, round_by=0.03, turn=(0, 0, 0)):
        bpy.ops.mesh.primitive_cube_add(size=1, location=at, rotation=turn)
        o = bpy.context.object
        o.scale = size
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
        m = o.modifiers.new("round", "BEVEL")
        m.width, m.segments = round_by, 3
        bpy.ops.object.modifier_apply(modifier="round")
        self._keep(mat)

    def finish(self):
        bpy.ops.object.select_all(action="DESELECT")
        for o in self.pieces:
            o.select_set(True)
        bpy.context.view_layer.objects.active = self.pieces[0]
        if len(self.pieces) > 1:
            bpy.ops.object.join()
        o = bpy.context.object
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
        bpy.context.scene.cursor.location = self.at
        bpy.ops.object.origin_set(type="ORIGIN_CURSOR")
        o.name = o.data.name = self.name
        o.select_set(False)
        if self.parent:
            bpy.context.view_layer.update()
            o.parent = self.parent
            o.matrix_parent_inverse = self.parent.matrix_world.inverted()
            # Plain offsets from the parent, so that a part at rest is not turned at all.
            o.matrix_parent_inverse.identity()
            o.location = [self.at[i] - self.parent.matrix_world.translation[i] for i in range(3)]
        return o


def build_traveller(material):
    part = lambda name, at, parent=None: Part(name, at, parent, material)

    p = part("hips", (0, 0, HIP))
    p.ball((0, 0, HIP + 0.03), (0.15, 0.19, 0.13), "trousers")
    hips = p.finish()

    p = part("torso", (0, 0, HIP + 0.06), hips)
    p.ball((0, 0, 1.06), (0.185, 0.235, 0.27), "jacket", n=24)
    p.ring((0, 0, 0.86), 0.178, 0.034, "jacketdark")
    p.ring((0.01, 0, 1.29), 0.10, 0.04, "jacketdark")
    p.limb((0.176, 0, 0.90), (0.150, 0, 1.22), 0.012, 0.012, "sole", 8)  # zip
    p.limb((0, 0, 1.25), (0, 0, 1.36), 0.07, 0.07, "skin")
    p.block((-0.235, 0, 1.06), (0.19, 0.33, 0.42), "pack", 0.06)
    p.block((-0.335, 0, 0.98), (0.09, 0.24, 0.20), "packdark", 0.03)
    for y in (0.115, -0.115):
        p.limb((0.135, y, 1.20), (0.165, y * 1.1, 1.00), 0.024, 0.024, "packdark", 8)
        p.limb((0.135, y, 1.20), (-0.13, y, 1.27), 0.024, 0.024, "packdark", 8)
    torso = p.finish()

    p = part("head", (0, 0, 1.33), torso)
    c = 1.58
    p.ball((0, 0, c), (0.235, 0.245, 0.265), "skin", n=28)
    p.ball((-0.045, 0, c + 0.075), (0.235, 0.262, 0.225), "hair", n=24)
    for y, z, s in ((0.09, 0.225, 0.085), (0.0, 0.25, 0.10), (-0.09, 0.225, 0.085), (0.16, 0.17, 0.07), (-0.16, 0.17, 0.07)):
        p.ball((0.105, y, c + z), (s, s, s * 0.8), "hair", n=12)
    p.ball((0.245, 0, c - 0.03), (0.055, 0.045, 0.045), "cheek", n=14)
    for e in (1, -1):
        p.ball((0.0, e * 0.245, c - 0.02), (0.045, 0.035, 0.06), "skin", n=12)
        p.ball((0.198, e * 0.088, c + 0.045), (0.045, 0.060, 0.076), "eye", n=18)
        p.ball((0.236, e * 0.080, c + 0.040), (0.016, 0.028, 0.036), "pupil", n=12)
        p.ball((0.165, e * 0.150, c - 0.075), (0.045, 0.045, 0.032), "cheek", n=12)
        p.limb((0.222, e * 0.040, c + 0.145), (0.195, e * 0.135, c + 0.150), 0.016, 0.013, "hair", 8)
    # A smile, wider than it is high.
    arc = [(0.222 - 0.05 * abs(k / 3) ** 2, 0.095 * k / 3, c - 0.125 + 0.035 * (k / 3) ** 2) for k in range(-3, 4)]
    for a, b in zip(arc, arc[1:]):
        p.limb(a, b, 0.013, 0.013, "mouth", 8)
    p.finish()

    for name, e in (("left", 1), ("right", -1)):
        y = e * 0.255
        p = part(name + "Arm", (0, y, SHOULDER), torso)
        p.limb((0, y, SHOULDER), (0, y, ELBOW), 0.080, 0.066, "jacket")
        arm = p.finish()
        p = part(name + "Fore", (0, y, ELBOW), arm)
        p.limb((0, y, ELBOW), (0, y, WRIST + 0.05), 0.066, 0.058, "jacket")
        p.ring((0, y, WRIST + 0.03), 0.050, 0.020, "jacketdark")
        if e > 0:
            # On the outside of the wrist, and as big as a saucer.
            p.ring((0, y, WRIST + 0.075), 0.062, 0.022, "shoe")
            p.disc((0, y + 0.082, WRIST + 0.075), 0.082, 0.035, "brass", (math.pi / 2, 0, 0))
            p.disc((0, y + 0.092, WRIST + 0.075), 0.068, 0.030, "eye", (math.pi / 2, 0, 0))
            p.block((0.012, y + 0.108, WRIST + 0.095), (0.010, 0.006, 0.048), "pupil", 0.002, (0, 0.5, 0))
            p.block((0.018, y + 0.108, WRIST + 0.070), (0.040, 0.006, 0.010), "pupil", 0.002)
        fore = p.finish()
        p = part(name + "Hand", (0, y, WRIST), fore)
        p.ball((0, y, WRIST - 0.065), (0.078, 0.058, 0.082), "skin", n=16)
        for k in range(4):
            p.ball((0.045 - 0.030 * k, y - e * 0.030, WRIST - 0.118), (0.021, 0.036, 0.030), "skin", n=10)
        hand = p.finish()
        p = part(name + "Thumb", (0.055, y, WRIST - 0.055), hand)
        p.limb((0.055, y, WRIST - 0.055), (0.125, y, WRIST - 0.060), 0.030, 0.027, "skin", 12)
        p.finish()

        y = e * 0.098
        p = part(name + "Leg", (0, y, HIP), hips)
        p.limb((0, y, HIP), (0, y, KNEE), 0.092, 0.076, "trousers")
        leg = p.finish()
        p = part(name + "Shin", (0, y, KNEE), leg)
        p.limb((0, y, KNEE), (0, y, ANKLE + 0.03), 0.076, 0.068, "trousers")
        shin = p.finish()
        p = part(name + "Foot", (0, y, ANKLE), shin)
        p.ball((0.060, y, 0.090), (0.165, 0.083, 0.082), "shoe", n=18)
        p.block((0.060, y, 0.022), (0.32, 0.165, 0.044), "sole", 0.02)
        p.ball((-0.01, y, 0.135), (0.075, 0.072, 0.05), "eye", n=12)
        p.finish()
    return [hips]
