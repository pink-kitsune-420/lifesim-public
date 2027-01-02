// Pure foreground occlusion clearance helpers for 2D Side & angled street views.
// Ensures foreground buildings or tall street props never hide the player or active vehicle.

export interface ScreenRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export function rectsOverlap(a: ScreenRect, b: ScreenRect): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

/** Merge the player's screen box with an optional active vehicle box and horizontal breathing room. */
export function subjectClearanceRect(playerBox: ScreenRect, vehicleBox?: ScreenRect | null): ScreenRect {
  if (!vehicleBox) return { ...playerBox };
  const padX = Math.max(8, vehicleBox.w * 0.08);
  const padY = 6;
  const minX = Math.min(playerBox.x, vehicleBox.x - padX);
  const minY = Math.min(playerBox.y, vehicleBox.y - padY);
  const maxX = Math.max(playerBox.x + playerBox.w, vehicleBox.x + vehicleBox.w + padX);
  const maxY = Math.max(playerBox.y + playerBox.h, vehicleBox.y + vehicleBox.h + padY);
  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
}

/**
 * Returns true when an outdoor object stands strictly closer to the camera than the subject
 * and overlaps the player/vehicle clearance box (or lower road band for tall foreground buildings).
 */
export function foregroundHidesSubject(
  objRect: ScreenRect,
  objFrontZ: number,
  objHeightM: number,
  subjectRect: ScreenRect,
  subjectZ: number,
  isBuilding: boolean,
): boolean {
  if (objFrontZ <= subjectZ + 0.12) return false;
  if (!isBuilding && objHeightM < 1.1) return false;
  if (rectsOverlap(objRect, subjectRect)) return true;
  // In Side view, tall foreground buildings whose roofs reach across the subject's mid-band also read as hiding them.
  if (isBuilding && objHeightM >= 2.4) {
    const expanded: ScreenRect = {
      x: subjectRect.x - 10,
      y: subjectRect.y - Math.max(12, subjectRect.h * 0.18),
      w: subjectRect.w + 20,
      h: subjectRect.h + Math.max(12, subjectRect.h * 0.25),
    };
    return rectsOverlap(objRect, expanded);
  }
  return false;
}
