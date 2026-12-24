/** How much of the view the controls of an activity cover: a column on the right, or the bottom on a phone. */
export function actPanelInsets(width: number, height: number, narrow: boolean): { right: number; bottom: number } {
  return narrow ? { right: 0, bottom: height * 0.4 } : { right: Math.min(376, width * 0.45), bottom: 0 };
}
