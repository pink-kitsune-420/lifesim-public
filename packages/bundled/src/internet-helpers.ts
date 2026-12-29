// World-grounded In-Game Browser helpers (online delivery orders, search, and optional AI answers).

import { money, type EquipmentDef, type Game, type GarmentDef } from '@lifesim/engine';
import { buildAiContinuityContext, MONEY, ofThisAge, pay } from '@lifesim/mod-core-life';
import { providerFor } from '@lifesim/mod-ai';
import { allWebsitesOf, phoneOf } from '@lifesim/mod-phone';
import { portfolioSummary } from '@lifesim/mod-bank';

export const DELIVERY_FEE = 4.5;

export interface OnlineOrderResult {
  ok: boolean;
  message: string;
}

export interface OnlineCatalogEntry {
  id: string;
  label: string;
  category: 'Clothes' | 'Gear' | 'Furniture' | 'Groceries & Items';
  price: number;
  description: string;
  owned: boolean;
  qty: number;
}

/** Collect every purchasable item across garments, equipment, furniture, and general shop items for Online Direct. */
export function onlineCatalog(game: Game): OnlineCatalogEntry[] {
  const me = game.player;
  const out: OnlineCatalogEntry[] = [];
  const seen = new Set<string>();

  const garments = (game.content.customRegistry<GarmentDef>('garments')?.all() ?? []) as GarmentDef[];
  for (const g of garments) {
    if (!g.price || g.price <= 0 || seen.has(g.id)) continue;
    seen.add(g.id);
    const qty = me.inventory[g.id] ?? 0;
    const worn = Object.values(((me.flags.wardrobe as { worn?: Record<string, string> } | undefined)?.worn ?? {}) as Record<string, string>).includes(
      g.id,
    );
    out.push({
      id: g.id,
      label: g.label,
      category: 'Clothes',
      price: g.price,
      description: g.description ?? g.wear,
      owned: qty > 0 || worn,
      qty,
    });
  }

  const equipment = (game.content.customRegistry<EquipmentDef>('equipment')?.all() ?? []) as EquipmentDef[];
  for (const eq of equipment) {
    if (!eq.price || eq.price <= 0 || seen.has(eq.id)) continue;
    seen.add(eq.id);
    const qty = me.inventory[eq.id] ?? 0;
    out.push({
      id: eq.id,
      label: eq.label,
      category: 'Gear',
      price: eq.price,
      description: eq.description,
      owned: qty > 0,
      qty,
    });
  }

  for (const item of game.content.items.all()) {
    if (!item.price || item.price <= 0 || seen.has(item.id)) continue;
    if (!item.tags.some((t) => t.startsWith('sold:')) || !ofThisAge(game, item)) continue;
    if (item.tags.includes('served') || item.tags.includes('outfit')) continue;
    seen.add(item.id);
    const qty = me.inventory[item.id] ?? 0;
    const isFurn = item.tags.includes('furniture') || item.tags.includes('sold:furniture');
    out.push({
      id: item.id,
      label: item.label,
      category: isFurn ? 'Furniture' : 'Groceries & Items',
      price: item.price,
      description: item.description ?? '',
      owned: isFurn ? qty > 0 : false,
      qty,
    });
  }

  return out.sort((a, b) => a.category.localeCompare(b.category) || a.price - b.price || a.label.localeCompare(b.label));
}

/** Order an item from Local Direct Store with instant delivery (small delivery fee waived in Sandbox). */
export function orderOnlineItem(game: Game, itemId: string): OnlineOrderResult {
  const entry = onlineCatalog(game).find((e) => e.id === itemId);
  if (!entry) return { ok: false, message: 'That item is not available for online delivery.' };
  if (entry.owned && (entry.category === 'Clothes' || entry.category === 'Gear' || entry.category === 'Furniture')) {
    return { ok: false, message: `You already own ${entry.label}.` };
  }
  const fee = game.player.flags.sandbox ? 0 : DELIVERY_FEE;
  const total = Math.round((entry.price + fee) * 100) / 100;
  const avail = game.stat(game.world.playerId, MONEY);
  if (avail + 0.001 < total) {
    return { ok: false, message: `Need ${money(total)} in Checking (includes ${money(fee)} delivery).` };
  }
  pay(game, game.world.playerId, -total, {
    with: 'Local Direct Store',
    category: 'shopping',
    note: `${entry.label} (online delivery)`,
  });
  game.give(game.world.playerId, entry.id, 1);
  game.narrate(`Ordered ${entry.label} online for ${money(total)} — delivered straight to you.`, 'good');
  return { ok: true, message: `Delivered ${entry.label} (${money(total)} total).` };
}

export interface SearchHit {
  title: string;
  subtitle: string;
  domain: string;
  kind: 'site' | 'place' | 'stock' | 'item' | 'guide';
}

export function searchLocalWeb(game: Game, query: string): SearchHit[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const hits: SearchHit[] = [];

  const sites = allWebsitesOf(game);
  for (const s of sites) {
    if (`${s.domain} ${s.title} ${s.tagline} ${s.category}`.toLowerCase().includes(q)) {
      hits.push({ title: s.title, subtitle: `${s.domain} — ${s.tagline}`, domain: s.domain, kind: 'site' });
    }
    for (const a of s.articles ?? []) {
      if (`${a.title} ${a.body} ${a.tag ?? ''}`.toLowerCase().includes(q)) {
        hits.push({ title: a.title, subtitle: `${s.title}: ${a.body.slice(0, 90)}`, domain: s.domain, kind: 'guide' });
      }
    }
  }

  const pf = portfolioSummary(game);
  for (const pos of pf.positions) {
    if (`${pos.def.ticker} ${pos.def.name} ${pos.def.sector} ${pos.def.description}`.toLowerCase().includes(q)) {
      hits.push({
        title: `${pos.def.ticker} · ${pos.def.name}`,
        subtitle: `${money(pos.price)} (${pos.changePct >= 0 ? '+' : ''}${pos.changePct.toFixed(1)}%) — ${pos.def.description}`,
        domain: 'exchange.local',
        kind: 'stock',
      });
    }
  }

  for (const p of Object.values(game.world.places)) {
    if (!p.public) continue;
    if (`${p.name} ${p.description} ${p.tags.join(' ')}`.toLowerCase().includes(q)) {
      hits.push({ title: p.name, subtitle: p.description.slice(0, 100), domain: 'wiki.local', kind: 'place' });
    }
  }

  for (const item of onlineCatalog(game)) {
    if (`${item.label} ${item.category} ${item.description}`.toLowerCase().includes(q)) {
      hits.push({
        title: `${item.label} (${money(item.price)})`,
        subtitle: `${item.category} — ${item.description}`,
        domain: 'shop.local',
        kind: 'item',
      });
    }
  }

  return hits.slice(0, 14);
}

/** Pull recent social posts & public notices cleanly for social.local without apps/web importing @lifesim/mod-phone. */
export function socialFeedPosts(game: Game) {
  const st = phoneOf(game);
  return [...st.posts]
    .reverse()
    .slice(0, 30)
    .map((p) => ({
      t: p.t,
      author: p.by ? game.displayName(game.world.playerId, p.by) : 'Public Notice',
      text: p.text,
    }));
}

/** Optional AI-assisted answer inside the in-game browser search bar (falls back cleanly offline). */
export async function askLocalWebAI(game: Game, query: string): Promise<{ text: string; source: 'ai' | 'offline' }> {
  const clean = query.trim();
  const hits = searchLocalWeb(game, clean);
  const offlineSummary = hits.length
    ? `Found ${hits.length} local matches including ${hits
        .slice(0, 3)
        .map((h) => h.title)
        .join(', ')}.`
    : 'No direct local directory matches found. Try searching a ticker (LNDX, KITE), place name, or item.';

  const provider = providerFor(game.content);
  if (!clean || !provider) return { text: offlineSummary, source: 'offline' };

  const worldContext = [
    `Places: ${Object.values(game.world.places)
      .filter((p) => p.public)
      .slice(0, 12)
      .map((p) => p.name)
      .join(', ')}`,
    `Top search hits: ${hits
      .slice(0, 5)
      .map((h) => `${h.title} (${h.subtitle})`)
      .join('; ')}`,
  ].join('\n');

  const res = await provider.complete({
    context: buildAiContinuityContext(game, { purpose: 'web' }).text,
    schemaName: 'web_search_answer',
    schema: {
      type: 'object',
      additionalProperties: false,
      required: ['answer'],
      properties: { answer: { type: 'string' } },
    },
    maxTokens: 160,
    temperature: 0.5,
    messages: [
      {
        role: 'system',
        content:
          'You are the concise AI overview snippet on a local city search engine inside a life simulation game. Answer in 2-3 helpful sentences grounded strictly in the provided local world facts.',
      },
      { role: 'user', content: `Query: "${clean}"\n\nLocal facts:\n${worldContext}` },
    ],
  });

  if (!res.ok || !res.json || typeof res.json !== 'object') return { text: offlineSummary, source: 'offline' };
  const answer = (res.json as Record<string, unknown>).answer;
  return typeof answer === 'string' && answer.trim() ? { text: answer.trim(), source: 'ai' } : { text: offlineSummary, source: 'offline' };
}
