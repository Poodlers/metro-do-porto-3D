"""The Avatars the Traveller can wear: a cartoon figure, a small blue alien and a dragon in stripes.

Every part is a node with its origin at its joint, so that src/client/traveller.ts can move it. Metres; +X is forward,
+Y left, +Z up. They stand with their arms hanging down, palms to their sides, and fingers straight.

All have the joints in JOINTS, so every movement works with each. Anything named "sway..." swings along by itself.
To add one, build it here from the same joints, and add it to src/client/avatars.ts.
"""
import math

import bpy

JOINTS = ["hips", "torso", "head"] + [side + joint for side in ("left", "right") for joint in ("Arm", "Fore", "Hand", "Fingers", "Tips", "Thumb", "Leg", "Shin", "Foot")]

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
        bpy.ops.mesh.primitive_cone_add(vertices=n, radius1=r0, radius2=r1, depth=length, location=mid, rotation=turn, end_fill_type="NOTHING")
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

    def stripes(self, at, size, mats, each=2, n=32):
        """A ball in upright stripes, each some segments wide."""
        self.ball(at, size, mats[0], n=n)
        o = self.pieces[-1]
        o.data.materials.append(self.material(mats[1]))
        for p in o.data.polygons:
            turn = math.atan2(p.center.y, p.center.x) / (2 * math.pi) * n + each / 2
            p.material_index = int(math.floor(turn / each)) % 2

    def spike(self, a, b, r, mat, n=12):
        """A cone from a to a rounded point at b."""
        self.limb(a, b, r, r * 0.22, mat, n)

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


def hand(part, fore, name, e, at, mat, k):
    """
    A palm, three chunky fingers side by side and a thumb. The fingers have two joints, so that they close into a real fist:
    rolled up against the palm, with the thumb standing clear of them. `k` is its size.
    """
    x, y, z = at
    p = part(name + "Hand", at, fore)
    p.ball((x, y, z - 0.055 * k), (0.074 * k, 0.046 * k, 0.070 * k), mat, n=18)
    palm = p.finish()
    knuckle, middle = z - 0.098 * k, z - 0.162 * k
    p = part(name + "Fingers", (x, y - e * 0.012 * k, knuckle), palm)
    rows = [(x + d * k, length * k) for d, length in ((0.050, 0.94), (0.0, 1.0), (-0.050, 0.90))]
    for fx, _ in rows:
        p.limb((fx, y - e * 0.012 * k, knuckle), (fx, y - e * 0.012 * k, middle), 0.0285 * k, 0.0275 * k, mat, 12)
    fingers = p.finish()
    p = part(name + "Tips", (x, y - e * 0.012 * k, middle), fingers)
    for fx, length in rows:
        p.limb((fx, y - e * 0.012 * k, middle), (fx, y - e * 0.012 * k, middle - 0.046 * length), 0.0275 * k, 0.0265 * k, mat, 12)
    p.finish()
    # Short, broad and flat at its end, and bent back a little like a real one.
    root = (x + 0.050 * k, y, z - 0.040 * k)
    p = part(name + "Thumb", root, palm)
    bend = (root[0] + 0.040 * k, y, root[2] - 0.036 * k)
    end = (bend[0] + 0.036 * k, y, bend[2] - 0.020 * k)
    p.limb(root, bend, 0.034 * k, 0.029 * k, mat, 12)
    p.limb(bend, end, 0.029 * k, 0.025 * k, mat, 12)
    p.finish()


def watch(p, y, z, k=1.0, out=0.0):
    """As big as a saucer, on the outside of the left wrist."""
    p.ring((0, y, z), 0.062 * k + out, 0.022 * k, "shoe")
    face = y + 0.062 * k + out
    p.disc((0, face + 0.020 * k, z), 0.082 * k, 0.035 * k, "brass", (math.pi / 2, 0, 0))
    p.disc((0, face + 0.030 * k, z), 0.068 * k, 0.030 * k, "eye", (math.pi / 2, 0, 0))
    p.block((0.012 * k, face + 0.046 * k, z + 0.020 * k), (0.010 * k, 0.006 * k, 0.048 * k), "pupil", 0.002 * k, (0, 0.5, 0))
    p.block((0.018 * k, face + 0.046 * k, z - 0.005 * k), (0.040 * k, 0.006 * k, 0.010 * k), "pupil", 0.002 * k)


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
            watch(p, y, WRIST + 0.075)
        fore = p.finish()
        hand(part, fore, name, e, (0, y, WRIST), "skin", 1.0)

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


def limbs(part, hips, torso, size, colours, sizes):
    """Arms and legs for the short ones. `size` has the heights of the joints and how far out they are."""
    skin, sleeve, leg_mat, foot_mat = colours
    shoulder, elbow, wrist, arm_y, hip, knee, ankle, leg_y = size
    upper, lower, thigh, shin_r, k = sizes
    for name, e in (("left", 1), ("right", -1)):
        y = e * arm_y
        p = part(name + "Arm", (0, y, shoulder), torso)
        p.limb((0, y, shoulder), (0, y, elbow), upper, (upper + lower) / 2, skin)
        if sleeve:
            p.limb((0, y, shoulder), (0, y, shoulder - (shoulder - elbow) * 0.62), upper * 1.22, upper * 1.25, sleeve)
        arm = p.finish()
        p = part(name + "Fore", (0, y, elbow), arm)
        p.limb((0, y, elbow), (0, y, wrist), (upper + lower) / 2, lower, skin)
        if e > 0:
            watch(p, y, wrist + 0.055 * k, k * 0.95, lower - 0.050 * k)
        fore = p.finish()
        yield name, e, y, fore, (0, y, wrist)
        y = e * leg_y
        p = part(name + "Leg", (0, y, hip), hips)
        p.limb((0, y, hip), (0, y, knee), thigh, (thigh + shin_r) / 2, leg_mat)
        leg = p.finish()
        p = part(name + "Shin", (0, y, knee), leg)
        p.limb((0, y, knee), (0, y, ankle + 0.02), (thigh + shin_r) / 2 * 0.97, shin_r, skin)
        shin = p.finish()
        p = part(name + "Foot", (0, y, ankle), shin)
        foot_mat(p, y)
        p.finish()


def build_alien(material):
    """Small and blue, with a dome for a head that floats a little above its body, two antennae and a tile of the city on its chest."""
    part = lambda name, at, parent=None: Part(name, at, parent, material)
    hip = 0.40
    p = part("hips", (0, 0, hip))
    p.ball((0, 0, hip + 0.03), (0.195, 0.225, 0.13), "alien", n=28)
    hips = p.finish()

    p = part("torso", (0, 0, hip + 0.04), hips)
    p.limb((0, 0, 0.50), (0, 0, 0.72), 0.222, 0.206, "alien", 32)
    p.ball((0.100, 0, 0.61), (0.140, 0.150, 0.165), "alienpale", n=40)
    # A tile: a square on its corner, with another in it.
    p.block((0.226, 0, 0.635), (0.020, 0.088, 0.088), "eye", 0.008, (math.pi / 4, -0.06, 0))
    p.block((0.236, 0, 0.635), (0.016, 0.050, 0.050), "alien", 0.006, (math.pi / 4, -0.06, 0))
    p.ball((0.243, 0, 0.635), (0.009, 0.013, 0.013), "eye", n=10)
    p.block((-0.245, 0, 0.62), (0.16, 0.29, 0.31), "pack", 0.06)
    p.block((-0.330, 0, 0.57), (0.07, 0.20, 0.14), "packdark", 0.03)
    for y in (0.115, -0.115):
        p.limb((0.150, y, 0.80), (0.205, y * 1.05, 0.60), 0.020, 0.020, "packdark", 8)
        p.limb((0.150, y, 0.80), (-0.16, y, 0.80), 0.020, 0.020, "packdark", 8)
    torso = p.finish()

    p = part("head", (0, 0, 0.905), torso)
    c = 0.985
    # The dome, closed underneath.
    p.ball((0, 0, c), (0.250, 0.262, 0.245), "alien", n=36)
    for e in (1, -1):
        p.ball((0.176, e * 0.102, c + 0.045), (0.060, 0.074, 0.088), "eye", n=22)
        p.ball((0.228, e * 0.094, c + 0.043), (0.018, 0.038, 0.048), "pupil", n=16)
        p.ball((0.243, e * 0.084, c + 0.062), (0.006, 0.013, 0.015), "eye", n=10)
        p.ball((0.190, e * 0.168, c - 0.052), (0.030, 0.036, 0.022), "aliencheek", n=12)
    arc = [(0.241 - 0.030 * abs(k / 3) ** 2, 0.062 * k / 3, c - 0.082 + 0.026 * (k / 3) ** 2) for k in range(-3, 4)]
    for a, b in zip(arc, arc[1:]):
        p.limb(a, b, 0.0095, 0.0095, "pupil", 8)
    head = p.finish()
    for name, e in (("swayLeft", 1), ("swayRight", -1)):
        root = (0.0, e * 0.105, c + 0.215)
        p = part(name, root, head)
        top = (0.012, e * 0.185, c + 0.365)
        p.limb(root, top, 0.015, 0.012, "aliendark", 10)
        p.ball(top, (0.034, 0.034, 0.034), "alienglow", n=16)
        p.finish()

    def foot(p, y):
        p.ball((0.040, y, 0.062), (0.125, 0.088, 0.062), "aliendark", n=20)

    for name, e, y, fore, at in limbs(part, hips, torso, (0.745, 0.605, 0.475, 0.283, hip, 0.235, 0.085, 0.105), ("alien", None, "alien", foot), (0.062, 0.056, 0.080, 0.070, 0.92)):
        hand(part, fore, name, e, at, "alienpale", 1.02)
    return [hips]


def build_dragon(material):
    """A dragon from the football ground: blue, with pale horns and a striped shirt."""
    part = lambda name, at, parent=None: Part(name, at, parent, material)
    hip = 0.62
    p = part("hips", (0, 0, hip))
    p.ball((0, 0, hip + 0.02), (0.185, 0.215, 0.145), "shorts", n=28)
    hips = p.finish()
    p = part("swayTail", (-0.13, 0, hip + 0.01), hips)
    curve = [((-0.13, 0, hip + 0.01), 0.095), ((-0.30, 0, hip - 0.12), 0.078), ((-0.47, 0, hip - 0.19), 0.058), ((-0.62, 0, hip - 0.17), 0.040), ((-0.73, 0, hip - 0.08), 0.022)]
    for (a, ra), (b, rb) in zip(curve, curve[1:]):
        p.limb(a, b, ra, rb, "dragon", 14)
    for (at, r) in curve[1:4]:
        p.spike((at[0], 0, at[2] + r * 0.7), (at[0] - 0.05, 0, at[2] + r + 0.055), 0.030, "horn", 8)
    x, _, z = curve[-1][0]
    p.spike((x + 0.01, 0, z - 0.01), (x - 0.055, 0, z + 0.11), 0.045, "horn", 10)
    p.finish()

    p = part("torso", (0, 0, hip + 0.06), hips)
    p.stripes((0, 0, 0.885), (0.212, 0.243, 0.262), ("shirtblue", "eye"), 2, 40)
    p.ring((0, 0, 0.690), 0.176, 0.026, "shirtblue")
    p.ring((0.008, 0, 1.105), 0.110, 0.026, "shirtblue")
    p.limb((0, 0, 1.06), (0, 0, 1.17), 0.092, 0.092, "dragon")
    for k in range(3):
        z = 0.80 + 0.12 * k
        back = -0.212 * math.sqrt(max(0.05, 1 - ((z - 0.885) / 0.262) ** 2))
        p.spike((back + 0.02, 0, z), (back - 0.075, 0, z + 0.05), 0.042, "horn", 8)
    torso = p.finish()

    p = part("head", (0, 0, 1.14), torso)
    c = 1.345
    p.ball((-0.015, 0, c), (0.215, 0.225, 0.205), "dragon", n=32)
    # A broad muzzle, paler below, with a smile along it.
    p.ball((0.165, 0, c - 0.045), (0.165, 0.150, 0.098), "dragon", n=28)
    p.ball((0.140, 0, c - 0.098), (0.158, 0.138, 0.070), "dragonpale", n=26)
    arc = [(0.292 - 0.118 * abs(k / 4) ** 1.8, 0.136 * math.sin(k / 4 * 1.35), c - 0.092 + 0.040 * abs(k / 4) ** 2) for k in range(-4, 5)]
    for a, b in zip(arc, arc[1:]):
        p.limb(a, b, 0.0095, 0.0095, "mouth", 8)
    for e in (1, -1):
        p.ball((0.302, e * 0.052, c + 0.002), (0.018, 0.018, 0.013), "shirtblue", n=10)
        p.ball((0.120, e * 0.102, c + 0.090), (0.062, 0.062, 0.078), "eye", n=20)
        p.ball((0.168, e * 0.108, c + 0.090), (0.022, 0.036, 0.050), "iris", n=16)
        p.ball((0.183, e * 0.109, c + 0.090), (0.012, 0.019, 0.032), "pupil", n=12)
        p.ball((0.193, e * 0.102, c + 0.108), (0.005, 0.009, 0.011), "eye", n=8)
        # Brows, raised in good cheer.
        p.limb((0.172, e * 0.058, c + 0.186), (0.112, e * 0.165, c + 0.172), 0.020, 0.013, "dragon", 10)
        # A tooth, a horn swept back, and a fin for an ear.
        p.spike((0.262, e * 0.088, c - 0.070), (0.270, e * 0.090, c - 0.112), 0.013, "eye", 8)
        p.limb((-0.030, e * 0.120, c + 0.150), (-0.115, e * 0.168, c + 0.270), 0.052, 0.038, "horn", 14)
        p.spike((-0.115, e * 0.168, c + 0.270), (-0.240, e * 0.178, c + 0.335), 0.038, "horn", 14)
        p.limb((-0.050, e * 0.195, c + 0.020), (-0.190, e * 0.310, c + 0.075), 0.050, 0.014, "dragon", 12)
        p.limb((-0.060, e * 0.195, c - 0.030), (-0.180, e * 0.275, c - 0.035), 0.040, 0.012, "dragonpale", 12)
    for k in range(3):
        a = 0.9 + 0.55 * k
        at = (-0.015 - 0.205 * math.sin(a - 0.9 + 0.12), 0, c + 0.195 * math.cos(a - 0.9 + 0.12))
        p.spike(at, (at[0] - 0.060, 0, at[2] + 0.062 - 0.030 * k), 0.036, "horn", 8)
    p.finish()

    def foot(p, y):
        p.ball((0.060, y, 0.080), (0.158, 0.088, 0.076), "eye", n=20)
        p.block((0.060, y, 0.020), (0.30, 0.160, 0.040), "shirtblue", 0.018)
        p.ring((-0.005, y, 0.150), 0.070, 0.024, "eye")

    for name, e, y, fore, at in limbs(part, hips, torso, (1.035, 0.845, 0.675, 0.262, hip, 0.375, 0.125, 0.110), ("dragon", "shirtblue", "shorts", foot), (0.062, 0.056, 0.098, 0.070, 0.98)):
        hand(part, fore, name, e, at, "dragonpale", 1.02)
    return [hips]
