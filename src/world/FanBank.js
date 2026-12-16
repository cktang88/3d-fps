import * as THREE from 'three';
import { detailMaterial } from './DetailLayer.js';

const pi = Math.PI, sides = [-1, 1], caution = 0xf2ad30;

// One rotating part per shaft. All the vanes in a bank share one draw.
// Sweep the blades and roll their pitch off toward the tips. Leave a
// contrasting tip on the index blade so slow sampling still reads as spin.
// Each mount maps the shaft at the local origin and its outward +Z
// normal into world space. Allow 30 mm either side of the rotor plane.
export function fanBank(level, name, mounts, blades, radius, rpm) {
  const positions = [], colors = [], uvs = [], indices = [];
  const tint = new THREE.Color();
  // Radius fraction, angular sweep, half chord angle, axial offset (metres).
  const profile = [
    [0.21, 0, 0.29, 0.023], [0.52, 0.032, 0.305, 0.029],
    [0.79, 0.123, 0.269, 0.027], [0.84, 0.15, 0.258, 0.026],
    [1, 0.263, 0.205, 0.02],
  ];
  for (let i = 0; i < blades; i++) {
    const base = 2 * pi * i / blades;
    for (const [r, sweep, half, pitch] of profile) {
      const k = positions.length / 3;
      tint.set(i === 0 && r >= 0.84 ? caution : 0xc0c9c8);
      for (const s of sides) {
        const a = base + sweep + s * half;
        const x = radius * r * Math.cos(a), y = radius * r * Math.sin(a);
        positions.push(x, y, -s * pitch);
        uvs.push(x / 0.86, y / 0.86);
        colors.push(tint.r, tint.g, tint.b);
      }
      if (r > profile[0][0]) indices.push(k-2, k, k+1, k-2, k+1, k-1);
    }
  }
  const rotor = new THREE.BufferGeometry();
  rotor.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  rotor.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  rotor.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  rotor.setIndex(indices);
  rotor.computeVertexNormals();
  rotor.boundingSphere = new THREE.Sphere(new THREE.Vector3(), Math.hypot(radius, 0.03));
  const fans = new THREE.InstancedMesh(rotor, detailMaterial(level, 'metal'), mounts.length);
  fans.material.side = THREE.DoubleSide;
  fans.name = name;
  fans.receiveShadow = true;
  fans.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const spin = new THREE.Matrix4();
  function turn(time) {
    for (let i = 0; i < mounts.length; i++) {
      // Keep adjacent motors just out of step without tying them to wind.
      spin.makeRotationZ(i * 1.37 + time * (rpm + i * 2) * pi / 30);
      fans.setMatrixAt(i, spin.premultiply(mounts[i]));
    }
    fans.instanceMatrix.needsUpdate = true;
  }
  turn(0);
  fans.computeBoundingSphere();
  level.addMotion(fans, turn);
}
