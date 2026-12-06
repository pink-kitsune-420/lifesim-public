// An accessibility check for e2e (T-1802), written for this game: no dependency. It looks at what is on screen now
// and reports serious problems only, each as "rule: where (what)":
//   name      a button, link, or a control with a role has no accessible name
//   label     a text box, list or check box has no label
//   alt       a picture has no alt (alt="" is fine for decoration)
//   contrast  text under WCAG AA against what is behind it (4.5:1; 3:1 for large text; disabled controls exempt)
//   dialog    a dialog has no name
//   lang, title, duplicate-id, tabindex (a positive tabindex), target (a control under 24×24 px on a phone)
import type { Page } from '@playwright/test';

export async function a11yProblems(page: Page, o: { phone?: boolean } = {}): Promise<string[]> {
  // Panels slide and fade in: judge them where they settle.
  await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined))));
  return page.evaluate((phone) => {
    const out: string[] = [];
    const where = (el: Element) => {
      const t = (el as HTMLElement).innerText?.trim().replace(/\s+/g, ' ').slice(0, 40);
      const id = el.id ? `#${el.id}` : '';
      const cls = typeof el.className === 'string' && el.className ? `.${el.className.split(/\s+/)[0]}` : '';
      return `${el.tagName.toLowerCase()}${id}${cls}${t ? ` "${t}"` : ''}`;
    };
    const shown = (el: Element) => {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) return false;
      const s = getComputedStyle(el);
      if (s.visibility === 'hidden' || s.display === 'none') return false;
      if (el.closest('[aria-hidden="true"], [inert]')) return false;
      return true;
    };
    /** Hidden on screen but read out (a screen reader still meets it): checked for a name. */
    const visuallyHidden = (el: Element) => !!el.closest('.visually-hidden') && !el.closest('[aria-hidden="true"]');
    const nameOf = (el: Element): string => {
      const a = el.getAttribute('aria-label');
      if (a?.trim()) return a.trim();
      const by = el.getAttribute('aria-labelledby');
      if (by) {
        const t = by
          .split(/\s+/)
          .map((id) => document.getElementById(id)?.textContent ?? '')
          .join(' ')
          .trim();
        if (t) return t;
      }
      if (el instanceof HTMLInputElement || el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement) {
        const lab = (el.id && document.querySelector(`label[for="${CSS.escape(el.id)}"]`)) || el.closest('label');
        if (lab?.textContent?.trim()) return lab.textContent.trim();
        if (el instanceof HTMLInputElement && ['button', 'submit'].includes(el.type) && el.value) return el.value;
        return el.getAttribute('title')?.trim() ?? '';
      }
      const text = Array.from(el.childNodes)
        .map((n) =>
          n.nodeType === 3
            ? n.textContent
            : n instanceof Element && n.getAttribute('aria-hidden') !== 'true'
              ? (n.getAttribute('alt') ?? (n as HTMLElement).innerText ?? n.textContent)
              : '',
        )
        .join('')
        .trim();
      return text || (el.getAttribute('title')?.trim() ?? '');
    };

    if (!document.documentElement.lang) out.push('lang: <html> has no lang');
    if (!document.title.trim()) out.push('title: the page has no title');

    const ids = new Map<string, number>();
    for (const el of Array.from(document.querySelectorAll('[id]'))) ids.set(el.id, (ids.get(el.id) ?? 0) + 1);
    for (const [id, n] of ids) if (n > 1) out.push(`duplicate-id: #${id} (${n})`);

    for (const el of Array.from(
      document.querySelectorAll('button, a[href], [role=button], [role=tab], [role=link], [role=menuitem], [role=checkbox], [role=switch]'),
    )) {
      if (!shown(el) && !visuallyHidden(el)) continue;
      if (!nameOf(el)) out.push(`name: ${where(el)}`);
    }
    for (const el of Array.from(document.querySelectorAll('input:not([type=hidden]), select, textarea'))) {
      if (!shown(el) && !visuallyHidden(el)) continue;
      if (!nameOf(el)) out.push(`label: ${where(el)}`);
    }
    for (const el of Array.from(document.querySelectorAll('img')))
      if (shown(el) && !el.hasAttribute('alt')) out.push(`alt: ${where(el)} ${el.src.slice(0, 30)}`);
    for (const el of Array.from(document.querySelectorAll('[role=dialog], dialog')))
      if (shown(el) && !nameOf(el) && !el.getAttribute('aria-label')) out.push(`dialog: ${where(el)}`);
    for (const el of Array.from(document.querySelectorAll('[tabindex]')))
      if (Number(el.getAttribute('tabindex')) > 0) out.push(`tabindex: ${where(el)}`);

    if (phone)
      for (const el of Array.from(document.querySelectorAll('button, a[href], input:not([type=hidden]), select, [role=button], [role=tab]'))) {
        if (!shown(el) || el.closest('.visually-hidden')) continue;
        const r = el.getBoundingClientRect();
        // Inline links in running text are exempt (WCAG 2.5.8).
        if (el.tagName === 'A' && getComputedStyle(el).display === 'inline') continue;
        if (r.width < 24 || r.height < 24) out.push(`target: ${where(el)} ${Math.round(r.width)}×${Math.round(r.height)}`);
      }

    // Contrast.
    const rgba = (c: string): [number, number, number, number] | null => {
      const m = c.match(/rgba?\(([^)]+)\)/);
      if (!m) return null;
      const p = m[1]!
        .split(/[ ,/]+/)
        .filter(Boolean)
        .map(Number);
      return [p[0]!, p[1]!, p[2]!, p[3] ?? 1];
    };
    const lum = ([r, g, b]: number[]) => {
      const f = (v: number) => {
        const s = v / 255;
        return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
      };
      return 0.2126 * f(r!) + 0.7152 * f(g!) + 0.0722 * f(b!);
    };
    const over = (top: number[], under: number[]) => {
      const a = top[3]!;
      return [0, 1, 2].map((i) => top[i]! * a + under[i]! * (1 - a)).concat(1);
    };
    /** What is behind an element: its own and its ancestors' backgrounds, stacked. Null over a picture or gradient. */
    const behind = (el: Element): number[] | null => {
      const layers: number[][] = [];
      for (let e: Element | null = el; e; e = e.parentElement) {
        const s = getComputedStyle(e);
        if (s.backgroundImage !== 'none') return null;
        const c = rgba(s.backgroundColor);
        if (c && c[3] > 0) {
          layers.push(c);
          if (c[3] >= 1) break;
        }
      }
      let base = [0, 0, 0, 1];
      if (!layers.length || layers.at(-1)![3]! < 1) base = rgba(getComputedStyle(document.body).backgroundColor) ?? [35, 40, 51, 1];
      for (const l of layers.reverse()) base = over(l, base);
      return base;
    };
    const seen = new Set<string>();
    for (const el of Array.from(document.querySelectorAll('body *'))) {
      if (!shown(el) || el.closest('svg, img, .visually-hidden')) continue;
      const text = Array.from(el.childNodes)
        .filter((n) => n.nodeType === 3 && n.textContent!.trim())
        .map((n) => n.textContent!.trim())
        .join(' ');
      if (!text) continue;
      if (el.closest('button:disabled, [aria-disabled=true], input:disabled')) continue;
      // Behind a modal backdrop the page isn't readable anyway: only check what is on top.
      const r = el.getBoundingClientRect();
      const top = document.elementFromPoint(
        Math.min(innerWidth - 1, Math.max(0, r.left + r.width / 2)),
        Math.min(innerHeight - 1, Math.max(0, r.top + Math.min(r.height / 2, 8))),
      );
      if (top && top !== el && !el.contains(top) && !top.contains(el)) continue;
      const s = getComputedStyle(el);
      let opacity = 1;
      for (let e: Element | null = el; e; e = e.parentElement) opacity *= Number(getComputedStyle(e).opacity);
      const fg = rgba(s.color);
      const bg = behind(el);
      if (!fg || !bg) continue;
      const col = over([fg[0], fg[1], fg[2], fg[3] * opacity], bg);
      const [hi, lo] = [lum(col), lum(bg)].sort((a, b) => b - a);
      const ratio = (hi! + 0.05) / (lo! + 0.05);
      const size = parseFloat(s.fontSize);
      const large = size >= 24 || (size >= 18.66 && Number(s.fontWeight) >= 700);
      const need = large ? 3 : 4.5;
      if (ratio + 0.005 < need) {
        const key = `${s.color}|${bg.join(',')}|${where(el).split(' ')[0]}`;
        if (seen.has(key)) continue;
        seen.add(key);
        out.push(`contrast: ${where(el)} ${ratio.toFixed(2)}:1 < ${need}:1`);
      }
    }
    return out;
  }, !!o.phone);
}
