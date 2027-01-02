import * as THREE from 'three';

/** Something lower than this on screen, in pixels, cannot be told from a speck. */
const LEAST = 2.5;

/** What of a model one sees, to leave out the rest. */
export class View {
  private frustum = new THREE.Frustum();
  private matrix = new THREE.Matrix4();
  private sphere = new THREE.Sphere();
  /** Pixels a metre is high, times how far away it is. */
  private pixels = 1;

  /** `pixels` is how high a metre is in the middle of the map, where the camera looks. */
  from(camera: THREE.Camera, body: THREE.Object3D, pixels: number): this {
    body.updateMatrix();
    this.pixels = pixels * camera.projectionMatrix.elements[15];
    this.frustum.setFromProjectionMatrix(this.matrix.multiplyMatrices(camera.projectionMatrix, body.matrix));
    return this;
  }

  /** Is something so many metres around this place in view, and large enough to make out? */
  sees(x: number, y: number, z: number, around: number): boolean {
    this.sphere.center.set(x, y, z);
    this.sphere.radius = around;
    if (!this.frustum.intersectsSphere(this.sphere)) return false;
    const e = this.matrix.elements;
    const away = e[3] * x + e[7] * y + e[11] * z + e[15];
    return 2 * around * this.pixels > LEAST * away;
  }
}

/** Metres from side to side of the blocks that a model is cut into. */
const BLOCK = 45;
/** Fewer triangles than these are not worth a block of their own. */
const FEW = 1500;

/** Cuts a large mesh, whose file has y up, into blocks with bounds of their own, so that those out of view need not be drawn. They share all corners. */
export function inBlocks(mesh: THREE.Mesh): THREE.Mesh[] {
  const { index, attributes: { position } } = mesh.geometry;
  if (!index || index.count < FEW * 6) return [mesh];
  const blocks = new Map<string, number[]>();
  for (let i = 0; i < index.count; i += 3) {
    const [a, b, c] = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
    const at = (k: 'getX' | 'getZ') => Math.floor((position[k](a) + position[k](b) + position[k](c)) / 3 / BLOCK);
    const key = `${at('getX')} ${at('getZ')}`;
    const block = blocks.get(key);
    if (block) block.push(a, b, c);
    else blocks.set(key, [a, b, c]);
  }
  const all: number[][] = [];
  let rest: number[] = [];
  for (const block of blocks.values()) {
    if (block.length >= FEW * 3) all.push(block);
    else if ((rest = rest.concat(block)).length >= FEW * 3) {
      all.push(rest);
      rest = [];
    }
  }
  if (rest.length) all.push(rest);
  if (all.length < 2) return [mesh];
  const corner = new THREE.Vector3();
  return all.map((corners) => {
    const geometry = new THREE.BufferGeometry();
    for (const [name, attribute] of Object.entries(mesh.geometry.attributes)) geometry.setAttribute(name, attribute);
    geometry.setIndex(corners);
    const box = new THREE.Box3();
    for (const i of corners) box.expandByPoint(corner.fromBufferAttribute(position, i));
    geometry.boundingBox = box;
    geometry.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
    const part = new THREE.Mesh(geometry, mesh.material);
    part.name = mesh.name;
    part.position.copy(mesh.position);
    part.quaternion.copy(mesh.quaternion);
    part.scale.copy(mesh.scale);
    part.renderOrder = mesh.renderOrder;
    return part;
  });
}
