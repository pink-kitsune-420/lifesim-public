/** Normalized coordinates are percentages of the play area, below the clock and above Act. */
export interface PanelPlacement {
  id: string;
  floating: boolean;
  open: boolean;
  x: number;
  y: number;
  width: number;
  height: number;
}
export interface LayoutPreset {
  id: string;
  label: string;
  version: 1;
  activities?: 'dock' | 'scene';
  panels: PanelPlacement[];
}
export function placement(id: string, raw: Partial<PanelPlacement> = {}): PanelPlacement {
  const bound = (v: unknown, fallback: number, min: number, max: number) =>
    typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback;
  const width = bound(raw.width, 48, 18, 100),
    height = bound(raw.height, 58, 18, 100);
  return {
    id,
    open: raw.open !== false,
    floating: raw.floating === true,
    width,
    height,
    x: bound(raw.x, 0, 0, 100 - width),
    y: bound(raw.y, 0, 0, 100 - height),
  };
}
