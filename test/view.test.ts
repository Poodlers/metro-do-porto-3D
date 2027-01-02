import * as THREE from 'three';
import { expect, test } from 'vitest';
import { inBlocks, View } from '../src/client/view.ts';

test('Only what is before the camera and large enough to make out is seen', () => {
  // As the layer does it: the camera is all in its projection, which looks north from 50 m south of a place.
  const eye = new THREE.PerspectiveCamera(40, 1.6, 0.5, 5000);
  eye.position.set(0, -50, 20);
  eye.up.set(0, 0, 1);
  eye.lookAt(0, 0, 0);
  eye.updateMatrixWorld();
  const camera = new THREE.Camera();
  camera.projectionMatrix.multiplyMatrices(eye.projectionMatrix, eye.matrixWorldInverse);
  const body = new THREE.Group();
  body.position.set(100, 0, 0);
  const view = new View().from(camera, body, 18);
  // In the metres of the model, which stands 100 m to the east.
  expect(view.sees(-100, 0, 1, 1.3)).toBe(true);
  expect(view.sees(-100, -80, 1, 1.3)).toBe(false);
  expect(view.sees(0, 0, 1, 1.3)).toBe(false);
  expect(view.sees(-100, 400, 1, 1.3)).toBe(true);
  expect(view.sees(-100, 4000, 1, 1.3)).toBe(false);
});

test('A model in blocks keeps all its triangles, each within the bounds of its block', () => {
  const plane = new THREE.PlaneGeometry(200, 200, 80, 80).rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(plane, new THREE.MeshBasicMaterial());
  mesh.name = 'glass';
  const blocks = inBlocks(mesh);
  expect(blocks.length).toBeGreaterThan(3);
  const corners = (m: THREE.Mesh) => Array.from({ length: m.geometry.index!.count / 3 }, (_, i) => [0, 1, 2].map((k) => m.geometry.index!.getX(3 * i + k)).join());
  expect(blocks.flatMap(corners).sort()).toEqual(corners(mesh).sort());
  const p = new THREE.Vector3();
  for (const { name, geometry, material } of blocks) {
    expect([name, material]).toEqual(['glass', mesh.material]);
    for (let i = 0; i < geometry.index!.count; i++) expect(geometry.boundingSphere!.distanceToPoint(p.fromBufferAttribute(geometry.attributes.position as THREE.BufferAttribute, geometry.index!.getX(i)))).toBeLessThan(1e-3);
  }
  // A small one stays as it is.
  const small = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), mesh.material);
  expect(inBlocks(small)).toEqual([small]);
});
