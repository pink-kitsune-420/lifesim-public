import type { Object3D } from 'three';

/** Big-headed, short-bodied proportions for one frame. Call the returned function before the rig animates again. */
export function applyWorldChibi(root: Object3D): () => void {
  const hips = root.getObjectByName('hips');
  const head = root.getObjectByName('head');
  if (!hips || !head) return () => {};
  const BODY = 0.64;
  const HEAD = 1.55;
  const hipsScale = hips.scale.clone();
  const hipsY = hips.position.y;
  const headScale = head.scale.clone();
  hips.scale.multiplyScalar(BODY);
  hips.position.y = hipsY * BODY;
  head.scale.multiplyScalar(HEAD / BODY);
  root.updateMatrixWorld(true);
  return () => {
    hips.scale.copy(hipsScale);
    hips.position.y = hipsY;
    head.scale.copy(headScale);
    root.updateMatrixWorld(true);
  };
}
