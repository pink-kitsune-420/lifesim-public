/** Keep sequential keyboard navigation in the visible dialog, including after its contents change. */
export function cycleDialogTab(node: HTMLElement) {
  function cycle(event: KeyboardEvent) {
    if (event.defaultPrevented || event.key !== 'Tab') return;
    const stops = Array.from(
      node.querySelectorAll<HTMLElement>('button:enabled, input:enabled, select:enabled, textarea:enabled, a[href], summary, [tabindex]'),
    ).filter((el) => el.tabIndex >= 0 && !el.matches(':disabled') && el.checkVisibility());
    const first = stops[0];
    const last = stops.at(-1);
    const active = document.activeElement;
    if (!first || !last) {
      // A pending dialogue write can temporarily disable every control.
      event.preventDefault();
      return;
    }
    if (!active) return;
    const beforeFirst = active === node || !!(active.compareDocumentPosition(first) & Node.DOCUMENT_POSITION_FOLLOWING);
    if (event.shiftKey ? active === first || beforeFirst : active === last) {
      event.preventDefault();
      (event.shiftKey ? last : first).focus();
    }
  }
  node.addEventListener('keydown', cycle);
  return { destroy: () => node.removeEventListener('keydown', cycle) };
}
