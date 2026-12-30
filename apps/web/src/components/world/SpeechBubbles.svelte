<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { activeTalk, ambientChatterOf, pastTalks, tabletopBanterOf } from '@lifesim/bundled';
  import { session } from '../../lib/session.svelte';
  import { worldMultiplayer } from '../../lib/world/multiplayer-client';
  import { talkPartnerOf } from '../../lib/world/world-talk';
  import { placeBubbles, readFor, readingMs, speechParts, type BubbleBox, type SpeechPart } from '../../lib/world/speech';

  // What people say, over their heads: residents and other players alike. The stage calls `place` as it draws.
  interface Bubble {
    key: string;
    who: string;
    parts: SpeechPart[];
    /** Time left to read it, in ms; a line still waiting for an answer stays. */
    left: number;
    ambient?: boolean;
  }

  let layer = $state<HTMLElement | null>(null);
  let bubbles = $state<Bubble[]>([]);
  const seen = new Set<string>();

  const thinking = $derived.by(() => {
    session.version;
    const p = session.game?.pending;
    return p?.target && p.actionId.startsWith('talk.') && p.actionId !== 'talk.suggest' ? p.target : null;
  });

  function show(key: string, who: string, text: string, written: boolean, stay = false) {
    // One bubble each: the newest.
    const rest = bubbles.filter((b) => b.who !== who);
    bubbles = [...rest, { key, who, parts: speechParts(text, written), left: stay ? Infinity : readingMs(text) }];
    seen.add(key);
  }

  let talking = 0;
  $effect(() => {
    session.version;
    const g = session.game;
    if (!g) return;
    untrack(() => {
      const talk = activeTalk(g);
      const last = pastTalks(g).at(-1);
      // The goodbye is said as the conversation closes.
      const lines = talk?.lines ?? (talking && last?.started === talking ? last.lines : []);
      talking = talk?.started ?? 0;
      const me = g.world.playerId;
      for (const l of lines.slice(-2)) {
        const key = `${l.by}:${l.t}:${l.text}`;
        if (!seen.has(key)) show(key, l.by, l.text, l.source === 'template' && l.by !== me, !!talk && l.by !== me);
      }
      if (!talk) for (const b of bubbles) if (b.left === Infinity) b.left = 2500;
      const inTalk = new Set(talk ? [me, talk.with] : []);
      for (const e of ambientChatterOf(g.world)) {
        if (e.who === me || inTalk.has(e.who)) continue;
        const key = `amb:${e.id}`;
        if (seen.has(key)) continue;
        if (bubbles.some((b) => b.who === e.who && !b.ambient && b.left > 0)) continue;
        const rest = bubbles.filter((b) => b.who !== e.who);
        bubbles = [...rest, { key, who: e.who, parts: speechParts(e.text, false), left: Math.max(7500, readingMs(e.text)), ambient: true }];
        seen.add(key);
      }
      for (const b of tabletopBanterOf(g.world)) {
        const key = `tt:${b.id}`;
        if (seen.has(key)) continue;
        if (bubbles.some((x) => x.who === b.actorId && !x.ambient && x.left > 0)) continue;
        const rest = bubbles.filter((x) => x.who !== b.actorId);
        bubbles = [...rest, { key, who: b.actorId, parts: speechParts(b.text, false), left: Math.max(5500, readingMs(b.text)) }];
        seen.add(key);
      }
    });
  });

  onMount(() => {
    const spoken = () => {
      for (const m of worldMultiplayer.chat) {
        const key = `mp:${m.fromId}:${m.at}`;
        if (seen.has(key)) continue;
        const me = m.fromId === worldMultiplayer.selfId;
        show(key, me ? (session.game?.world.playerId ?? m.fromId) : worldMultiplayer.personOf(m.fromId), m.text, false);
      }
    };
    // Only what is said from now on.
    for (const m of worldMultiplayer.chat) seen.add(`mp:${m.fromId}:${m.at}`);
    const off = worldMultiplayer.onChange(spoken);
    let ticked = performance.now();
    const timer = setInterval(() => {
      const now = performance.now();
      const read = readFor(now - ticked, document.hidden);
      ticked = now;
      for (const b of bubbles) b.left -= read;
      if (bubbles.some((b) => b.left <= 0)) bubbles = bubbles.filter((b) => b.left > 0);
    }, 300);
    return () => {
      off();
      clearInterval(timer);
    };
  });

  // The buttons along the bottom, measured now and then: they come and go with what is in reach.
  let buttons: BubbleBox[] = [];
  let measured = 0;
  function measureButtons(on: HTMLElement) {
    const now = performance.now();
    if (now - measured < 250) return;
    measured = now;
    const view = on.getBoundingClientRect();
    buttons = [...document.querySelectorAll('[data-over-stage]')].flatMap((el) => {
      const r = el.getBoundingClientRect();
      return r.width && r.height ? [{ x: r.left - view.left, y: r.top - view.top, w: r.width, h: r.height }] : [];
    });
  }

  /** Put each bubble over its speaker; `at` gives the top of someone's head in the view, or null when they can't be seen. */
  export function place(at: (who: string) => { x: number; y: number } | null, width: number, height: number) {
    if (!layer?.children.length) return;
    measureButtons(layer);
    const shown: { el: HTMLElement; x: number; y: number; w: number; h: number }[] = [];
    for (const el of layer.children as unknown as Iterable<HTMLElement>) {
      let head = at(el.dataset.who!);
      // Small talk from someone out of view would only pile up along the edge.
      if (head && el.classList.contains('ambient') && (head.x < 0 || head.x > width || head.y < 0 || head.y > height)) head = null;
      el.style.visibility = head ? 'visible' : 'hidden';
      if (head) shown.push({ el, ...head, w: el.offsetWidth, h: el.offsetHeight });
    }
    const faces = [...new Set([session.game?.world.playerId, talkPartnerOf(session.game)])].flatMap((who) => (who && at(who)) || []);
    placeBubbles(shown, width, height, faces, 6, buttons).forEach((p, i) => {
      const s = shown[i]!;
      s.el.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px)`;
      s.el.style.setProperty('--tail', `${Math.max(12, Math.min(s.w - 12, s.x - p.x)).toFixed(1)}px`);
    });
  }
</script>

<!-- The chat box holds the same words for screen readers. -->
<div class="bubbles" bind:this={layer} aria-hidden="true" data-testid="speech-bubbles">
  {#if thinking}
    <div class="bubble dots" data-who={thinking}><i></i><i></i><i></i></div>
  {/if}
  {#each bubbles.filter((b) => b.who !== thinking) as b (b.key)}
    <div class="bubble" class:me={b.who === session.game?.world.playerId} class:ambient={b.ambient} data-who={b.who}>
      {#each b.parts as p, i (i)}{#if p.act}<em>{p.text}</em>{:else}<span>{p.text}</span>{/if}{' '}{/each}
    </div>
  {/each}
</div>

<style>
  .bubbles {
    position: absolute;
    inset: 0;
    overflow: hidden;
    pointer-events: none;
    z-index: 2;
  }
  .bubble {
    position: absolute;
    top: 0;
    left: 0;
    visibility: hidden;
    width: max-content;
    max-width: min(15.5rem, 62%);
    padding: 0.4rem 0.65rem;
    border-radius: 0.85rem;
    background: #fffdf7;
    color: #1d1a22;
    font-size: 0.82rem;
    line-height: 1.32;
    box-shadow: 0 2px 10px rgb(0 0 0 / 0.32);
    margin-top: -0.55rem;
    overflow-wrap: anywhere;
  }
  .bubble::after {
    content: '';
    position: absolute;
    left: var(--tail, 50%);
    bottom: -0.42rem;
    width: 0.8rem;
    height: 0.45rem;
    transform: translateX(-50%);
    background: inherit;
    clip-path: polygon(0 0, 100% 0, 50% 100%);
  }
  .bubble.me {
    background: #ffe9bd;
  }
  .bubble.ambient {
    background: rgb(252 249 239 / 0.94);
    font-size: 0.78rem;
    border: 1px solid rgb(29 26 34 / 0.14);
  }
  em {
    color: #5b5364;
  }
  .dots {
    display: flex;
    gap: 0.28rem;
    padding: 0.6rem 0.75rem;
  }
  .dots i {
    width: 0.38rem;
    height: 0.38rem;
    border-radius: 50%;
    background: #6d6577;
    animation: wait 1.1s infinite ease-in-out;
  }
  .dots i:nth-child(2) {
    animation-delay: 0.15s;
  }
  .dots i:nth-child(3) {
    animation-delay: 0.3s;
  }
  @keyframes wait {
    0%,
    70%,
    100% {
      opacity: 0.35;
    }
    35% {
      opacity: 1;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .dots i {
      animation: none;
    }
  }
</style>
