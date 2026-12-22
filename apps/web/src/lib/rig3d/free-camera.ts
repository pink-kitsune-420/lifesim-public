import * as THREE from 'three';

// Free flight owns a separate pose. The orbit preset, focus and zoom
// remain available when the player returns to the previous view.
export function createFreeCamera(camera: THREE.PerspectiveCamera) {
  const start = camera.position.clone();
  const position = start.clone();
  const orientation = new THREE.Euler().setFromQuaternion(camera.quaternion, 'YXZ');
  const original = orientation.clone();
  const input = new Set<string>();
  const delta = new THREE.Vector3();
  const rotation = camera.quaternion.clone();
  function look(x: number, y: number) {
    orientation.y -= x;
    orientation.x = THREE.MathUtils.clamp(orientation.x - y, -Math.PI / 2, Math.PI / 2);
    rotation.setFromEuler(orientation);
  }
  function move(x: number, y: number, z: number) {
    position.add(delta.set(x, y, -z).applyQuaternion(rotation));
  }
  const axis = (a: string, b: string) => Number(input.has(a)) - Number(input.has(b));
  return {
    look,
    move,
    clear: () => input.clear(),
    key(code: string, held: boolean) {
      if (!/^(Key[WASDQE]|Arrow(Left|Right|Up|Down))$/.test(code)) return false;
      if (held) input.add(code);
      else input.delete(code);
      return true;
    },
    reset() {
      position.copy(start);
      orientation.copy(original);
      rotation.setFromEuler(orientation);
      input.clear();
    },
    apply(camera: THREE.PerspectiveCamera, dt: number, speed: number) {
      if (input.size) {
        look(axis('ArrowRight', 'ArrowLeft') * dt * 1.4, axis('ArrowDown', 'ArrowUp') * dt * 1.4);
        delta.set(axis('KeyD', 'KeyA'), axis('KeyE', 'KeyQ'), axis('KeyS', 'KeyW')).normalize().applyQuaternion(rotation);
        position.addScaledVector(delta, speed * dt);
      }
      camera.position.copy(position);
      camera.quaternion.copy(rotation);
      camera.updateMatrixWorld();
    },
  };
}
