/** Convert keyboard WASD/arrows + optional mobile joystick into camera-relative world XZ motion. */
export function computeWalkMoveVector(
  keys: { forward?: boolean; backward?: boolean; left?: boolean; right?: boolean; sprint?: boolean },
  joystick: { x: number; y: number } | null | undefined,
  cameraYawRad: number,
): { moveX: number; moveZ: number; magnitude: number; sprint: boolean } {
  let localX = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
  let localZ = (keys.backward ? 1 : 0) - (keys.forward ? 1 : 0);
  if (joystick && (Math.abs(joystick.x) > 0.04 || Math.abs(joystick.y) > 0.04)) {
    localX += joystick.x;
    localZ += joystick.y;
  }
  const mag = Math.hypot(localX, localZ);
  if (mag < 1e-4) return { moveX: 0, moveZ: 0, magnitude: 0, sprint: !!keys.sprint };
  const norm = Math.min(1, mag) / mag;
  const lx = localX * norm;
  const lz = localZ * norm;
  const cosY = Math.cos(cameraYawRad);
  const sinY = Math.sin(cameraYawRad);
  // Forward in camera space points along (-sinY, -cosY) in Three.js world XZ
  const moveX = lx * cosY + lz * sinY;
  const moveZ = -lx * sinY + lz * cosY;
  return { moveX, moveZ, magnitude: Math.min(1, mag), sprint: !!keys.sprint };
}
