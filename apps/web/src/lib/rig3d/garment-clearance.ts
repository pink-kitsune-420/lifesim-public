import { journeyObstacles, type Journey } from '../garment-journey';
import * as T from 'three';
import { roomObstacles } from '../garment-route';
import type { GarmentSpace } from '../garment-space';
import type { Rig3DInstance } from './rig3d-types';

/** Check the swept bounds between adjacent carry samples in room space.
 * Pickup and placement intentionally reach through the support clearance. */
export function carryClearance(room: GarmentSpace, frame: T.Matrix4, journey?: Journey, onBlock?: (reason: string) => void) {
  const toRoom = frame.clone().invert();
  const props = journey ? journey.rooms.flatMap(journeyObstacles) : roomObstacles(room);
  const obstacles = props.map(
    (p) => new T.Box3(new T.Vector3(p.x - p.w / 2, 0, p.z - p.d / 2), new T.Vector3(p.x + p.w / 2, p.height, p.z + p.d / 2)),
  );
  const previous = [new T.Box3(), new T.Box3(), new T.Box3()];
  const current = new T.Box3(),
    swept = new T.Box3(),
    point = new T.Vector3(),
    local = new T.Matrix4();
  function clear(index: number) {
    const last = previous[index]!;
    swept.copy(current).union(last);
    last.copy(current);
    const hit = obstacles.findIndex((box) => box.intersectsBox(swept));
    const outside =
      !journey && (swept.min.x < -room.width / 2 || swept.max.x > room.width / 2 || swept.min.z < -room.depth / 2 || swept.max.z > room.depth / 2);
    if (hit < 0 && !outside && swept.min.y >= 0) return true;
    const label = props[hit]?.label ?? (outside ? 'wall' : 'floor');
    onBlock?.(['Left hand', 'Right hand', 'Garment'][index] + ' cannot clear the ' + label + '.');
    return false;
  }
  return (rig: Rig3DInstance) => {
    const joints = rig.getJointWorldPositions();
    for (const [i, wrist] of [joints.lWrist, joints.rWrist].entries()) {
      if (!wrist) return false;
      point.copy(wrist).applyMatrix4(toRoom);
      current.set(point, point).expandByScalar(0.085);
      if (!clear(i)) return false;
    }
    const cloth = rig.dressing?.movingMesh ?? (rig.root.getObjectByName('jacket_in_motion') as T.Mesh | undefined);
    if (!cloth?.visible) return false;
    local.multiplyMatrices(toRoom, cloth.matrixWorld);
    const attr = cloth.geometry.getAttribute('position');
    current.makeEmpty();
    for (let i = 0; i < attr.count; i++) current.expandByPoint(point.fromBufferAttribute(attr, i).applyMatrix4(local));
    current.expandByScalar(0.005);
    return clear(2);
  };
}
