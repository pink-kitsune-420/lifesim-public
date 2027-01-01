// Search, the world picker and the spoiler switch. The pages read fine without any of it, spoilers covered.
(() => {
  const keep = {
    get: (k) => {
      try {
        return localStorage.getItem(k) ?? '';
      } catch {
        return '';
      }
    },
    set: (k, v) => {
      try {
        localStorage.setItem(k, v);
      } catch {
        // Private windows may not keep anything; the choice still counts for this page.
      }
    },
  };
  const world = document.getElementById('world');
  const spoilers = document.getElementById('spoilers');
  const body = document.body;

  /** What a link points at is shown, whatever is picked. */
  const target = () => {
    try {
      return document.getElementById(decodeURIComponent(location.hash.slice(1)));
    } catch {
      return null;
    }
  };
  function sift() {
    if (!world) return;
    const only = world.value;
    const asked = target();
    let any = false;
    for (const li of document.querySelectorAll('li[data-world]')) li.hidden = !!only && li.dataset.world !== only;
    for (const d of document.querySelectorAll('dd details')) {
      const rows = [...d.querySelectorAll('li')];
      const left = rows.filter((li) => !li.hidden).length;
      d.firstElementChild.textContent = `${left} in all`;
      d.open = left < rows.length && left <= 8;
    }
    for (const s of document.querySelectorAll('main section')) {
      let some = false;
      for (const a of s.querySelectorAll('article')) {
        const there = !only || a === asked || a.dataset.worlds.split(' ').includes(only);
        a.hidden = !there;
        some ||= there && (body.classList.contains('told') || !a.classList.contains('spoiler'));
      }
      s.hidden = !some;
      const entry = document.querySelector(`.contents a[href="#${s.id}"]`)?.parentElement;
      if (entry) entry.hidden = !some;
      any ||= some;
    }
    document.querySelector('.none').hidden = any;
  }
  function tell(on) {
    body.classList.toggle('told', on);
    if (spoilers) spoilers.checked = on;
  }
  tell(keep.get('lifesim.wiki.spoilers') === '1');
  if (world) {
    world.value = keep.get('lifesim.wiki.world');
    if (world.selectedIndex < 0) world.value = '';
    world.addEventListener('change', () => (keep.set('lifesim.wiki.world', world.value), sift()));
    spoilers.addEventListener('change', () => (keep.set('lifesim.wiki.spoilers', spoilers.checked ? '1' : ''), tell(spoilers.checked), sift()));
  }
  function arrive() {
    sift();
    target()?.scrollIntoView();
  }
  if (location.hash) arrive();
  else sift();
  addEventListener('hashchange', arrive);
  const contents = document.querySelector('.contents');
  if (contents && matchMedia('(max-width: 60rem)').matches) contents.open = false;

  const q = document.getElementById('q');
  const hits = document.getElementById('hits');
  let at = -1;
  const plain = (s) =>
    s
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[’‘]/g, "'")
      .toLowerCase();
  const all = (window.WIKI ?? []).map((e) => [...e, plain(e[0])]);
  function look() {
    const want = plain(q.value.trim());
    const told = body.classList.contains('told');
    const rank = (t) => (t === want ? 0 : t.startsWith(want) ? 1 : t.includes(` ${want}`) ? 2 : 3);
    const got = want
      ? all
          .filter((e) => e[5].includes(want) && (told || !e[4]))
          .sort((a, b) => rank(a[5]) - rank(b[5]) || a[0].length - b[0].length)
          .slice(0, 10)
      : [];
    at = -1;
    q.removeAttribute('aria-activedescendant');
    hits.replaceChildren(
      ...got.map(([title, kind, group, to], i) => {
        const li = document.createElement('li');
        const a = document.createElement('a');
        const small = document.createElement('small');
        li.id = `hit-${i}`;
        li.role = 'option';
        a.href = to;
        a.tabIndex = -1;
        a.textContent = title;
        small.textContent = kind === 'Place' || kind === 'Job' ? `${kind}, ${group}` : kind;
        a.append(small);
        li.append(a);
        return li;
      }),
    );
    if (want && !got.length) {
      const li = document.createElement('li');
      li.className = 'nothing';
      li.textContent = 'Nothing by that name.';
      hits.append(li);
    }
    hits.hidden = !want;
    q.setAttribute('aria-expanded', String(!!want));
  }
  const shut = () => {
    hits.hidden = true;
    q.setAttribute('aria-expanded', 'false');
  };
  q.addEventListener('input', look);
  q.addEventListener('focus', () => q.value && look());
  q.addEventListener('keydown', (e) => {
    const rows = [...hits.querySelectorAll('[role=option]')];
    if (e.key === 'Escape') return shut();
    if (e.key === 'Enter') return void (rows[Math.max(0, at)] && !hits.hidden && rows[Math.max(0, at)].querySelector('a').click());
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    if (!rows.length) return;
    at = (at + (e.key === 'ArrowDown' ? 1 : -1) + rows.length) % rows.length;
    rows.forEach((r, i) => r.setAttribute('aria-selected', String(i === at)));
    q.setAttribute('aria-activedescendant', rows[at].id);
  });
  hits.addEventListener('click', () => (shut(), (q.value = '')));
  document.addEventListener('click', (e) => e.target.closest('.search') || shut());
  document.addEventListener('keydown', (e) => {
    if (e.key === '/' && !/^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement?.tagName ?? '')) (e.preventDefault(), q.focus());
  });
})();
