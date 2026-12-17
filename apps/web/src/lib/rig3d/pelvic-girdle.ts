import * as THREE from 'three';

// Closed, rounded sections in hip space. Share vertices at the poles and
// across the wrap so the crest has continuous normals in oblique views.
export function pelvicGirdle(left: THREE.Vector3, right: THREE.Vector3, xz: number, sy: number) {
  const positions: number[] = [],
    faces: number[] = [];
  function surface(cols: number, rows: number, point: (x: number, y: number, z: number) => number[]) {
    const start = positions.length / 3;
    const at = (i: number, j: number) => start + (i === 0 ? 0 : i === rows ? 1 + (rows - 1) * cols : 1 + (i - 1) * cols + (j % cols));
    for (let i = 0; i <= rows; i++) {
      const phi = (Math.PI * i) / rows;
      for (let j = 0; j < (i === 0 || i === rows ? 1 : cols); j++) {
        const theta = (2 * Math.PI * j) / cols;
        positions.push(...point(Math.sin(phi) * Math.cos(theta), Math.cos(phi), Math.sin(phi) * Math.sin(theta)));
      }
    }
    for (let i = 0; i < rows; i++)
      for (let j = 0; j < cols; j++) {
        const a = at(i, j),
          b = at(i, j + 1),
          c = at(i + 1, j),
          d = at(i + 1, j + 1);
        if (i > 0) faces.push(a, b, c);
        if (i + 1 < rows) faces.push(b, d, c);
      }
  }
  // Sacrum tapers below the lumbar junction.
  surface(16, 10, (x, y, z) => [xz * x * (0.038 + 0.016 * y), sy * (0.022 + 0.054 * y), xz * (-0.035 + 0.023 * z + 0.012 * y * y)]);
  for (const hip of [left, right]) {
    const side = Math.sign(hip.x);
    // Each wing flares above its own socket and wraps toward the front.
    // Reverse the lateral parameter on the right to keep outward winding.
    surface(28, 16, (x, y, z) => {
      const u = side * x;
      const rise = y + 0.18 * y * (1 - y * y);
      const depth = 0.5 + 0.5 * u;
      const crest = THREE.MathUtils.smoothstep(y, 0.48, 0.94);
      const lateral = 0.748 + 0.15 * y * y + 0.055 * y + u * (0.465 + 0.18 * y) - 0.033 * z;
      const thickness = 0.012 - 0.004 * y + 0.009 * crest;
      // The medial edge meets the sacrum even when the sockets are asymmetric.
      const medial = THREE.MathUtils.smoothstep(-u, 0.45, 1);
      const socketX = hip.x * lateral;
      const socketZ = hip.z + xz * (-0.042 + 0.084 * depth * depth + thickness * z + 0.014 * y * y);
      return [
        THREE.MathUtils.lerp(socketX, side * xz * 0.018, medial * 0.83),
        hip.y + sy * (0.053 + 0.051 * rise + 0.009 * y * u - 0.009 * u * u + 0.004 * Math.sin(4 * u) * crest),
        THREE.MathUtils.lerp(socketZ, xz * (-0.034 + 0.012 * z), medial * 0.84),
      ];
    });
    // Sweep a continuous oval around the opening between pubis and
    // ischium. The hip offset sets its width and tilt independently per side.
    const origin = new THREE.Vector3(hip.x * 0.51, hip.y - 0.034 * sy, hip.z + 0.031 * xz);
    const lateral = new THREE.Vector3(hip.x * 0.425, 0.014 * sy, -0.033 * xz);
    const vertical = new THREE.Vector3(hip.x * 0.068, 0.027 * sy, 0.022 * xz);
    const normal = new THREE.Vector3().crossVectors(lateral, vertical).normalize();
    const start = positions.length / 3;
    const steps = 40,
      sides = 12;
    const id = (i: number, j: number) => start + (i % steps) * sides + (j % sides);
    for (let i = 0; i < steps; i++) {
      const phase = (2 * Math.PI * i) / steps,
        c = Math.cos(phase),
        s = Math.sin(phase);
      const center = origin.clone().addScaledVector(lateral, c).addScaledVector(vertical, s);
      const tangent = lateral.clone().multiplyScalar(-s).addScaledVector(vertical, c);
      const radial = tangent.cross(normal).normalize();
      const radius = xz * (0.009 + 0.004 * Math.max(0, c) + 0.0015 * s);
      for (let j = 0; j < sides; j++) {
        const a = (2 * Math.PI * j) / sides;
        const v = center
          .clone()
          .addScaledVector(radial, radius * Math.cos(a))
          .addScaledVector(normal, radius * 1.12 * Math.sin(a));
        positions.push(v.x, v.y, v.z);
        faces.push(id(i, j), id(i + 1, j), id(i, j + 1), id(i, j + 1), id(i + 1, j), id(i + 1, j + 1));
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(faces);
  geometry.computeVertexNormals();
  return geometry;
}
