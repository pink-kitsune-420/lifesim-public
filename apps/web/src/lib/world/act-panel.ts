/** How much of the view the controls of an activity or a conversation cover: a column on the right, or the bottom on a phone. */
export function actPanelInsets(width: number, height: number, narrow: boolean, talking = false): { right: number; bottom: number } {
  return narrow ? { right: 0, bottom: height * (talking ? 0.52 : 0.4) } : { right: Math.min(376, width * 0.45), bottom: 0 };
}
