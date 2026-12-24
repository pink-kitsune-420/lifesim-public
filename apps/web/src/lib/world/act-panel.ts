/** How much of the view the controls of an activity or a conversation cover: a column on the right, or the bottom on a phone. */
export function actPanelInsets(width: number, height: number, narrow: boolean, talking = false, fighting = 0): { right: number; bottom: number } {
  // Under a bout, along the bottom, as tall as its controls are; the people in it go above.
  if (fighting) return { right: 0, bottom: Math.min(height * 0.55, fighting + 48) };
  return narrow ? { right: 0, bottom: height * (talking ? 0.52 : 0.4) } : { right: Math.min(376, width * 0.45), bottom: 0 };
}
