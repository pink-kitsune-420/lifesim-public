import * as THREE from 'three';
import type { BodyAnimationId } from './rig3d-types';

const tau = Math.PI * 2;
export function spellPhase(t: number) {
  const phase = THREE.MathUtils.euclideanModulo(t / 3.6, 1);
  const smooth = THREE.MathUtils.smoothstep;
  return {
    charge: 0.5 - 0.5 * Math.cos(tau * phase),
    turn: smooth(phase, 0.16, 0.7) * (1 - smooth(phase, 0.76, 1)),
    snap: smooth(phase, 0.32, 0.48) * (1 - smooth(phase, 0.62, 0.76)),
    phase,
  };
}

// Shared by the posed book and both wrist targets. The offset is in actor space.
export function bookOffset(loop: BodyAnimationId, t: number) {
  const { charge, snap } = spellPhase(t);
  return new THREE.Vector3(0, -0.145 + 0.065 * charge, 0.47 - (loop === 'mimic-surprise' ? 0.09 * snap : 0));
}

// Build only on demand. Each rig owns its own rigid props and resources.
function buildSpell(loop: BodyAnimationId) {
  const prop = new THREE.Group();
  prop.name = loop;
  const materials = new Map<string, THREE.Material>();
  function piece(parent: THREE.Object3D, g: THREE.BufferGeometry, paint: string, x = 0, y = 0, z = 0) {
    let material = materials.get(paint);
    if (!material) {
      material = paint.startsWith('+')
        ? new THREE.MeshBasicMaterial({ color: paint.slice(1), toneMapped: false })
        : new THREE.MeshStandardMaterial({ color: paint, roughness: 0.52, metalness: paint === gold ? 0.52 : 0.04 });
      materials.set(paint, material);
    }
    const mesh = new THREE.Mesh(g, material);
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  }
  const gold = '#eab459',
    leather = '#452550',
    vellum = '#ffdfa0',
    light = '+#95fff3',
    fire = '+#ffc869';
  const box = (x: number, y: number, z: number) => new THREE.BoxGeometry(x, y, z);
  const ring = (r: number, width: number) => new THREE.TorusGeometry(r, width, 6, 48);
  const moving = new THREE.Group();
  prop.add(moving);
  const blink = new THREE.Group();
  if (loop === 'mimic-surprise') {
    // A book mimic opens along its rear hinge, with teeth fixed to each jaw.
    moving.position.set(0, 0.024, -0.082);
    for (const side of [-1, 1]) {
      const jaw = side === 1 ? moving : prop;
      const z = side === 1 ? 0.082 : 0;
      const y = side === 1 ? 0 : 0.024;
      piece(jaw, box(0.24, 0.022, 0.171), leather, 0, y + side * 0.025, z);
      piece(jaw, box(0.223, 0.017, 0.155), vellum, 0, y + side * 0.014, z);
      piece(jaw, box(0.215, 0.008, 0.15), '#631c35', 0, y + side * 0.004, z);
      for (const x of [-0.095, 0.095]) piece(jaw, box(0.019, 0.026, 0.175), gold, x, y + side * 0.025, z);
      for (let k = -3; k <= 3; k++) {
        const tooth = piece(jaw, new THREE.ConeGeometry(0.009, 0.024, 8), '#fff3cf', k * 0.028 + side * 0.007, y - side * 0.009, z + 0.072);
        if (side === 1) tooth.rotation.z = Math.PI;
      }
    }
    moving.add(blink);
    blink.position.set(0, 0.042, 0.155);
    piece(blink, new THREE.SphereGeometry(0.041, 24, 16), gold).scale.set(1.1, 0.91, 0.56);
    piece(blink, new THREE.SphereGeometry(0.033, 24, 16), fire, 0, 0, 0.009).scale.set(1, 0.9, 0.54);
    piece(blink, new THREE.SphereGeometry(0.026, 18, 12), '#260e39', 0, 0, 0.022).scale.set(0.31, 1, 0.38);
    piece(blink, new THREE.SphereGeometry(0.005, 8, 6), '+#fff9da', -0.008, 0.013, 0.03);
  } else if (loop === 'grimoire') {
    const spine = piece(prop, new THREE.CylinderGeometry(0.019, 0.019, 0.24, 14), leather);
    spine.rotation.x = Math.PI / 2;
    for (const side of [-1, 1]) {
      const half = new THREE.Group();
      prop.add(half);
      half.rotation.z = side * 0.21;
      piece(half, box(0.172, 0.016, 0.244), leather, side * 0.087, -0.016);
      piece(half, box(0.161, 0.024, 0.226), vellum, side * 0.082, 0.003);
      for (const z of [-0.112, 0.112]) piece(half, box(0.038, 0.021, 0.024), gold, side * 0.154, -0.015, z);
      const seal = piece(half, ring(0.034, 0.0025), '#873d52', side * 0.082, 0.016, -0.042);
      seal.rotation.x = Math.PI / 2;
      piece(half, new THREE.OctahedronGeometry(0.026), gold, side * 0.082, 0.017, -0.042).scale.y = 0.08;
      for (let i = 0; i < 6; i++) piece(half, box(i % 3 === 2 ? 0.075 : 0.113, 0.0016, 0.004), '#76414a', side * 0.082, 0.0155, 0.018 + i * 0.013);
    }
    moving.position.y = 0.019;
    piece(moving, box(0.154, 0.002, 0.218), '#fff3d1', 0.078);
    for (const s of [-1, 1]) piece(moving, box(0.006, 0.003, 0.2), gold, 0.078 + s * 0.064);
    piece(moving, ring(0.04, 0.0026), '#854375', 0.078).rotation.x = Math.PI / 2;
    piece(moving, new THREE.OctahedronGeometry(0.028), light, 0.078).scale.y = 0.19;
  } else {
    piece(prop, ring(0.125, 0.003), light);
    piece(moving, ring(0.105, 0.0018), fire);
    for (let j = 0; j < 6; j++) {
      const a = (tau * j) / 6;
      const rune = piece(moving, box(0.138, 0.0026, 0.0026), light, 0.04 * Math.cos(a), 0.04 * Math.sin(a));
      rune.rotation.z = a + Math.PI / 2;
      piece(moving, new THREE.OctahedronGeometry(0.013), fire, 0.125 * Math.cos(a), 0.125 * Math.sin(a)).scale.y = 1.35;
    }
    piece(moving, new THREE.OctahedronGeometry(0.022), light).scale.y = 1.5;
  }
  const motes = Array.from({ length: 10 }, (_, i) => {
    const m = piece(prop, new THREE.OctahedronGeometry(0.006), i % 2 ? fire : light);
    m.userData.isNonStructural = true;
    return m;
  });
  return {
    prop,
    animate(t: number, amp: number) {
      const { charge, turn, snap, phase } = spellPhase(t);
      const angle = tau * phase;
      prop.userData.phase = phase;
      if (loop === 'mimic-surprise') {
        moving.rotation.x = -0.24 - 0.96 * snap;
        blink.rotation.x = -moving.rotation.x;
        blink.scale.y = 1 - 0.93 * Math.pow(Math.max(0, Math.cos(angle)), 40);
        prop.rotation.set(0.08, 0.18 * Math.sin(angle), 0.09 * Math.sin(2 * angle));
      } else if (loop === 'grimoire') {
        moving.rotation.z = 0.21 + turn * (Math.PI - 0.42);
        prop.rotation.set(0.17 + 0.08 * Math.sin(angle), 0.15 * Math.sin(angle), 0.03 * Math.cos(angle));
      } else {
        moving.rotation.z = angle;
        prop.rotation.y = -0.19 + 0.11 * Math.sin(angle);
        prop.scale.setScalar(0.56 + 0.52 * charge);
      }
      motes.forEach((m, i) => {
        const a = (tau * i) / motes.length + angle,
          r = 0.17 + 0.032 * Math.cos(a * 3);
        m.position.set(Math.sin(a) * r, (loop === 'cast-ward' ? 0 : 0.075) + Math.cos(a) * r, 0.025 * Math.sin(a * 2));
        m.scale.setScalar((0.15 + charge) * (0.8 + 0.4 * Math.sin(a * 4)) * amp);
      });
    },
    dispose() {
      prop.removeFromParent();
      prop.traverse((o) => {
        if (o instanceof THREE.Mesh) o.geometry.dispose();
      });
      materials.forEach((m) => m.dispose());
    },
  };
}

export function createSpellProps(root: THREE.Object3D, hand: THREE.Object3D, chest: THREE.Object3D) {
  let active: ReturnType<typeof buildSpell> | undefined;
  const anchor = new THREE.Vector3();
  function dispose() {
    active?.dispose();
    active = undefined;
  }
  return {
    dispose,
    update(loop: BodyAnimationId, t: number, amp: number) {
      if (active && active.prop.name !== loop) dispose();
      if (loop !== 'cast-ward' && loop !== 'grimoire' && loop !== 'mimic-surprise') return;
      if (!active) {
        active = buildSpell(loop);
        root.add(active.prop);
      }
      const ward = loop === 'cast-ward';
      (ward ? hand : chest).getWorldPosition(anchor);
      root.worldToLocal(anchor);
      if (ward) {
        anchor.y += 0.016;
        anchor.z += 0.142;
      } else anchor.add(bookOffset(loop, t));
      active.prop.position.copy(anchor);
      active.animate(t, amp);
    },
  };
}

// A single instanced ribbon follows the evaluated palms, even when either
// actor moves or changes scale. Pair preview owns permission and lifetime.
export function createSpellExchange(parent: THREE.Group) {
  const count = 48;
  const geometry = new THREE.OctahedronGeometry(1);
  const material = new THREE.MeshBasicMaterial({ toneMapped: false });
  const gems = new THREE.InstancedMesh(geometry, material, count);
  gems.name = 'spell-exchange';
  gems.userData.isNonStructural = true;
  gems.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const start = new THREE.Color('#6be8ff'),
    end = new THREE.Color('#ffc572');
  for (let i = 0; i < count; i++) gems.setColorAt(i, start.clone().lerp(end, i / (count - 1)));
  parent.add(gems);
  const a = new THREE.Vector3(),
    b = a.clone(),
    dir = a.clone(),
    radial = a.clone(),
    binormal = a.clone();
  const star = new THREE.Object3D();
  let time = 0;
  return {
    update(left: THREE.Vector3, right: THREE.Vector3, dt: number) {
      time += dt;
      parent.worldToLocal(a.copy(left));
      parent.worldToLocal(b.copy(right));
      dir.subVectors(b, a).normalize();
      radial.set(0, 1, 0);
      if (Math.abs(dir.y) > 0.98) radial.set(0, 0, 1);
      radial.cross(dir).normalize();
      binormal.crossVectors(dir, radial);
      const phase = 0.5 - 0.5 * Math.cos((time * tau) / 3.2);
      gems.userData.phase = phase;
      for (let i = 0; i < count; i++) {
        const u = i / (count - 1);
        const arc = Math.sin(u * Math.PI);
        const angle = tau * (u * 2.25 - time / 2);
        const wave = Math.exp(-(((u - phase) / 0.095) ** 2));
        star.position.lerpVectors(a, b, u);
        star.position.y += 0.155 * arc;
        star.position.addScaledVector(radial, 0.036 * arc * Math.cos(angle)).addScaledVector(binormal, 0.034 * arc * Math.sin(angle));
        star.rotation.set(0, angle, 0.22 * Math.sin(angle));
        const size = 0.005 + wave * 0.019 + (i % 6 === 0 ? 0.011 : 0.003) * Math.cos(3 * angle) ** 2;
        star.scale.set(size, (i % 6 === 0 ? 2.1 : 1.3) * size, size);
        star.updateMatrix();
        gems.setMatrixAt(i, star.matrix);
      }
      gems.instanceMatrix.needsUpdate = true;
      gems.computeBoundingSphere();
    },
    dispose() {
      gems.removeFromParent();
      gems.dispose();
      geometry.dispose();
      material.dispose();
    },
  };
}
