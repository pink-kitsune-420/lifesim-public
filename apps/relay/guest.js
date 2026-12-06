// Older clients share separate fields. Some message renderers send HTML-escaped separators.
const params = new URLSearchParams(location.hash.slice(1).replace(/&amp;(?=(?:room|invite|watch|rules|v)=)/g, '&'));
const invitation = params.get('seat');
const fields = invitation?.split('.');
const room = fields?.[0] ?? params.get('room') ?? sessionStorage.getItem('room');
const invite = fields?.[1] ?? params.get('invite');
const el = (id) => document.getElementById(id);
let token = localStorage.getItem('seat.' + room),
  watch = params.get('watch'),
  pending = null,
  selected = null,
  lastRevision = -1,
  latest = null,
  stopped = false;
const savedRequest = 'move.' + room;
const glyphs = { p: '♟', n: '♞', b: '♝', r: '♜', q: '♛', k: '♚', P: '♙', N: '♘', B: '♗', R: '♖', Q: '♕', K: '♔' };
const names = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
function square(i) {
  return String.fromCharCode(97 + (i % 8)) + (8 - Math.floor(i / 8));
}
async function api(route, key, body, signal = AbortSignal.timeout(5000)) {
  const r = await fetch('/rooms/' + room + '/' + route, {
    method: body ? 'POST' : 'GET',
    signal,
    headers: { Authorization: 'Bearer ' + key, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const out = await r.json();
  if (!r.ok) throw Error(out.error);
  return out;
}
let displayedBoard;
function setText(id, text) {
  if (el(id).textContent !== text) el(id).textContent = text;
}
function draw(v) {
  latest = v;
  const chess = v.definition === 'standard-chess';
  setText('game', chess ? 'Chess' : 'Café checkers');
  const turn = watch ? 'Watching' : v.turn === 'guest' ? 'Your turn' : 'Host’s turn';
  setText(
    'status',
    v.closed
      ? 'Host closed the room.'
      : v.result
        ? v.result
        : !v.hostOnline
          ? 'Host disconnected. The position is saved. Reconnect when the host returns.'
          : pending
            ? 'Move submitted. Waiting for the host.'
            : turn,
  );
  setText('moves', 'Accepted moves · ' + v.revision);
  if (v.revision !== lastRevision) {
    selected = null;
    lastRevision = v.revision;
  }
  const canMove = !watch && !pending && !v.closed && !v.result && v.hostOnline && v.turn === 'guest';
  const boardKey = JSON.stringify([v.definition, v.revision, v.board, v.moves, selected, canMove]);
  if (displayedBoard === boardKey) return;
  displayedBoard = boardKey;
  const focused = document.activeElement?.dataset?.square;
  const kids = [...v.board].map((p, i) => {
    const b = document.createElement('button');
    b.dataset.square = i;
    const label = chess
      ? (p === p.toUpperCase() ? 'White ' : 'Black ') + names[p.toLowerCase()]
      : (p.toLowerCase() === 'r' ? 'Red ' : 'Black ') + (p === p.toUpperCase() ? 'king' : 'checker');
    b.textContent = p === '.' ? '' : chess ? glyphs[p] : p === p.toUpperCase() ? '♛' : '●';
    b.setAttribute('aria-label', square(i) + ' · ' + (p === '.' ? 'Empty' : label));
    b.title = b.getAttribute('aria-label');
    b.className = ((Math.floor(i / 8) + (i % 8)) % 2 ? 'dark ' : '') + (p.toLowerCase() === 'r' && !chess ? 'red ' : '');
    b.classList.toggle('selected', selected === i);
    const destinations = v.moves.filter((m) => m.from === selected && m.to === i);
    b.classList.toggle('target', !!destinations.length);
    b.disabled = !canMove || (!v.moves.some((m) => m.from === i) && !destinations.length);
    b.onclick = () => {
      if (destinations.length > 1) {
        el('promote').replaceChildren(
          ...destinations.map((m) => {
            const opt = document.createElement('button');
            opt.textContent = 'Promote to ' + names[m.promotion];
            opt.onclick = () => submit(m);
            return opt;
          }),
        );
      } else if (destinations.length) void submit(destinations[0]);
      else {
        selected = i;
        el('promote').replaceChildren();
        draw(v);
      }
    };
    const coord = document.createElement('small');
    coord.textContent = square(i);
    b.append(coord);
    return b;
  });
  el('board').replaceChildren(...kids);
  if (focused)
    el('board')
      .querySelector('[data-square="' + focused + '"]:enabled')
      ?.focus({ preventScroll: true });
}
async function submit(move) {
  if (pending || !latest) return;
  pending = { id: crypto.randomUUID(), move, expected: latest.revision, definition: latest.definition, version: latest.version };
  localStorage.setItem(savedRequest, JSON.stringify(pending));
  el('promote').replaceChildren();
  draw(latest);
  if (polling) {
    immediately = true;
    controller?.abort();
  } else await tick();
}
let polling = false,
  immediately = false,
  controller,
  timer;
async function tick() {
  if (polling || stopped) return;
  clearTimeout(timer);
  polling = true;
  controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  let failed = false;
  try {
    if (pending) {
      try {
        const answer = await api('move', token, pending, controller.signal);
        if (answer.status === 'accepted' || answer.status === 'rejected') {
          pending = null;
          localStorage.removeItem(savedRequest);
        }
      } catch (e) {
        if (e.message.includes('refresh') || e.message.includes('closed')) {
          pending = null;
          localStorage.removeItem(savedRequest);
        } else throw e;
      }
    }
    const v = await api('view', watch ?? token, undefined, controller.signal);
    if (stopped) return;
    draw(v);
    if (pending && !v.pending && v.revision > pending.expected) immediately = true;
  } catch (e) {
    failed = true;
    if (!stopped && !immediately) setText('status', 'Disconnected. ' + e.message + '. Reconnecting…');
  } finally {
    clearTimeout(timeout);
    controller = null;
    polling = false;
    if (!stopped) timer = setTimeout(tick, immediately ? 0 : pending && !failed ? 200 : 700);
    immediately = false;
  }
}
async function enter() {
  if (fields && (fields.length !== 4 || !fields.every(Boolean))) throw Error('Incomplete invitation. Open the full guest link from the host.');
  if (!room) {
    el('status').textContent = 'Open a private match invitation from the host.';
    return;
  }
  sessionStorage.setItem('room', room);
  if (watch) {
    sessionStorage.setItem('watch.' + room, watch);
  } else if (!token && invite) {
    const def = fields?.[2] ?? params.get('rules'),
      version = Number(fields?.[3] ?? params.get('v'));
    if (!def || !version) throw Error('Incomplete invitation. Open the full guest link from the host.');
    if (!['american-checkers', 'standard-chess'].includes(def) || version !== 1)
      throw Error('Rules version mismatch. Ask the host for a new invitation from a compatible build.');
    const seat = await api('join', invite, { definition: def, version });
    token = seat.seat;
    localStorage.setItem('seat.' + room, token);
  } else if (!token) {
    watch = sessionStorage.getItem('watch.' + room);
    if (!watch) throw Error('To resume, open your invitation in the browser where you first joined. For a new seat, ask the host for a new room.');
  }
  history.replaceState(null, '', location.pathname + '#room=' + room);
  try {
    pending = JSON.parse(localStorage.getItem(savedRequest));
  } catch {}
  await tick();
  el('leave').onclick = async () => {
    stopped = true;
    clearTimeout(timer);
    controller?.abort();
    if (!watch) await api('leave', token, {}).catch(() => {});
    el('board').replaceChildren();
    el('status').textContent = 'Disconnected. Reload to resume this seat.';
  };
}
enter().catch((e) => {
  el('status').textContent = e.message;
});
