<script lang="ts">
  import {
    blankPackTemplate,
    draftPackEntryWithAI,
    draftWorldPackWithAI,
    itemArtSvg,
    packToMod,
    providerFor,
    slugify,
    websiteBannerSvg,
    type StudioKind,
  } from '@lifesim/bundled';
  import { cycleDialogTab } from '../lib/dialog-tab';
  import { money } from '@lifesim/engine';
  import { session } from '../lib/session.svelte';

  let { onClose, embedded = false }: { onClose: () => void; embedded?: boolean } = $props();

  type PackSection =
    | 'garments'
    | 'equipment'
    | 'furniture'
    | 'vehicles'
    | 'attributes'
    | 'traits'
    | 'conditions'
    | 'currencies'
    | 'securities'
    | 'websites'
    | 'businesses'
    | 'laws'
    | 'mediaChannels'
    | 'movieReels';
  let tab = $state<PackSection | 'json'>('garments');
  let pack = $state(blankPackTemplate('my-catalog', 'My Custom Catalog'));
  let rawJson = $state('');
  let jsonDirty = $state(false);
  let aiPrompt = $state('');
  let aiKind = $state<StudioKind>('garment');
  let worldPrompt = $state('');
  let worldDrafting = $state(false);
  let drafting = $state(false);
  let notice = $state('');

  // Quick-add form states
  let itemLabel = $state('');
  let itemSlot = $state('outerwear');
  let itemPrice = $state(65);
  let itemDesc = $state('');
  let itemRain = $state(false);
  let stateTone = $state<'good' | 'bad' | 'neutral'>('good');
  let stateMood = $state(5);
  let traitKind = $state<'personality' | 'habit'>('personality');
  let curSymbol = $state('$');
  let curPosition = $state<'prefix' | 'suffix'>('prefix');
  let secTicker = $state('ACME');
  let secSector = $state('tech');
  let webDomain = $state('community.local');

  const hasAI = $derived(!!providerFor(session.preview.content));

  const jsonText = $derived(jsonDirty ? rawJson : JSON.stringify(pack, null, 2));
  const validation = $derived.by(() => {
    try {
      return packToMod(JSON.parse(jsonText));
    } catch {
      return { ok: false as const, errors: ['Invalid JSON syntax.'] };
    }
  });

  function syncSlotDefault(nextTab: typeof tab) {
    tab = nextTab;
    if (nextTab === 'garments') {
      itemSlot = 'outerwear';
      aiKind = 'garment';
    } else if (nextTab === 'equipment') {
      itemSlot = 'hobby';
      aiKind = 'equipment';
    } else if (nextTab === 'furniture') {
      itemSlot = 'desk';
      aiKind = 'furniture';
    } else if (nextTab === 'vehicles') {
      itemSlot = 'bikes';
      aiKind = 'vehicle';
    } else if (nextTab === 'attributes') {
      aiKind = 'attribute';
    } else if (nextTab === 'traits') {
      aiKind = 'trait';
    } else if (nextTab === 'conditions') {
      aiKind = 'condition';
    } else if (nextTab === 'currencies') {
      aiKind = 'currency';
    } else if (nextTab === 'securities') {
      aiKind = 'security';
    } else if (nextTab === 'websites') {
      aiKind = 'website';
    } else if (nextTab === 'businesses') {
      aiKind = 'business';
    } else if (nextTab === 'laws') {
      aiKind = 'civicLaw';
    } else if (nextTab === 'mediaChannels') {
      aiKind = 'mediaChannel';
    } else if (nextTab === 'movieReels') {
      aiKind = 'movieReel';
    } else if (nextTab === 'json' && !jsonDirty) {
      rawJson = JSON.stringify(pack, null, 2);
    }
  }

  function addManualEntry(e: SubmitEvent) {
    e.preventDefault();
    if (!itemLabel.trim()) return;
    const pid = slugify(pack.id, 'my-catalog');
    pack.id = pid;
    const id = `${pid}.${slugify(itemLabel, tab)}`;
    const price = Math.max(0, Math.round(Number(itemPrice) || 0));
    const desc = itemDesc.trim() || itemLabel.trim();
    if (tab === 'garments') {
      pack.garments = [
        ...pack.garments,
        {
          id,
          slot: itemSlot,
          label: itemLabel.trim(),
          wear: `a ${itemLabel.trim().toLowerCase()}`,
          price,
          description: desc,
          fits: { social: 0.04 },
          ...(itemRain ? { weatherProtection: ['rain'] } : {}),
        },
      ];
    } else if (tab === 'equipment') {
      pack.equipment = [
        ...pack.equipment,
        {
          id,
          label: itemLabel.trim(),
          slot: itemSlot,
          price,
          soldAt: 'gear',
          description: desc,
          resaleRatio: 0.55,
          ...(itemRain ? { effects: { weatherProtection: ['rain'] } } : {}),
        },
      ];
    } else if (tab === 'furniture') {
      pack.furniture = [
        ...pack.furniture,
        {
          id,
          slot: itemSlot,
          label: itemLabel.trim(),
          name: `a ${itemLabel.trim().toLowerCase()}`,
          price,
          description: desc,
          decor: 1,
        },
      ];
    } else if (tab === 'vehicles') {
      pack.vehicles = [
        ...pack.vehicles,
        {
          id,
          label: itemLabel.trim(),
          mode: itemSlot === 'cars' ? 'car' : 'bike',
          price,
          soldAt: itemSlot === 'cars' ? 'cars' : 'bikes',
          parks: true,
          ...(itemSlot === 'cars' ? { needsLicence: true } : {}),
          ...(itemRain ? { rainProtected: true } : {}),
          speedKmh: itemSlot === 'cars' ? 52 : 22,
          description: desc,
        },
      ];
    } else if (tab === 'attributes') {
      pack.attributes = [
        ...pack.attributes,
        {
          id,
          label: itemLabel.trim(),
          initial: 50,
          min: 0,
          max: 100,
          category: 'Core',
          description: desc,
          boostsSkills: ['skill.charisma'],
          impressions: { social: 0.05 },
        },
      ];
    } else if (tab === 'traits') {
      pack.traits = [
        ...pack.traits,
        {
          id,
          label: itemLabel.trim(),
          kind: traitKind,
          description: desc,
          gains: { 'skill.charisma': 1.15 },
          impressions: { social: 0.04 },
        },
      ];
    } else if (tab === 'conditions') {
      pack.conditions = [
        ...pack.conditions,
        {
          id,
          label: itemLabel.trim(),
          tone: stateTone,
          category: 'mood',
          mood: Math.max(-50, Math.min(50, Math.round(Number(stateMood) || 0))),
          description: desc,
          remedyHint: stateTone === 'bad' ? 'Rest, eat well, or take a quiet breather.' : 'Enjoy it while it lasts.',
        },
      ];
    } else if (tab === 'currencies') {
      pack.currencies = [
        ...pack.currencies,
        {
          id,
          name: itemLabel.trim(),
          code: slugify(itemLabel, 'CUR').replace(/-/g, '').toUpperCase().slice(0, 4),
          symbol: curSymbol.trim() || '$',
          position: curPosition,
          decimals: curPosition === 'suffix' ? 0 : 2,
          ...(curPosition === 'suffix' ? { space: true } : {}),
          exchangeScale: 1,
        },
      ];
    } else if (tab === 'securities') {
      pack.securities = [
        ...pack.securities,
        {
          id,
          ticker: (secTicker.trim() || slugify(itemLabel, 'STK')).toUpperCase().slice(0, 8),
          name: itemLabel.trim(),
          sector: secSector,
          basePrice: Math.max(1, price || 50),
          volatility: 0.035,
          drift: 0.09,
          dividendYield: 0.02,
          description: desc,
        },
      ];
    } else if (tab === 'websites') {
      pack.websites = [
        ...pack.websites,
        {
          id,
          domain: (webDomain.trim() || `${slugify(itemLabel, 'site')}.local`).toLowerCase(),
          title: itemLabel.trim(),
          category: 'Community',
          tagline: desc,
          articles: [{ title: `Welcome to ${itemLabel.trim()}`, body: desc, tag: 'Featured' }],
        },
      ];
    }
    jsonDirty = false;
    itemLabel = '';
    itemDesc = '';
    notice = 'Added to your pack draft.';
  }

  async function draftWithAI(e: SubmitEvent) {
    e.preventDefault();
    if (!aiPrompt.trim() || drafting) return;
    drafting = true;
    notice = '';
    try {
      const pid = slugify(pack.id, 'my-catalog');
      pack.id = pid;
      const res = await draftPackEntryWithAI(aiPrompt, aiKind, pid, session.game?.content ?? session.preview.content, session.game);
      if (res.kind === 'garment') {
        pack.garments = [...pack.garments, res.entry];
        tab = 'garments';
      } else if (res.kind === 'equipment') {
        pack.equipment = [...pack.equipment, res.entry];
        tab = 'equipment';
      } else if (res.kind === 'furniture') {
        pack.furniture = [...pack.furniture, res.entry];
        tab = 'furniture';
      } else if (res.kind === 'vehicle') {
        pack.vehicles = [...pack.vehicles, res.entry];
        tab = 'vehicles';
      } else if (res.kind === 'attribute') {
        pack.attributes = [...pack.attributes, res.entry];
        tab = 'attributes';
      } else if (res.kind === 'trait') {
        pack.traits = [...pack.traits, res.entry];
        tab = 'traits';
      } else if (res.kind === 'condition') {
        pack.conditions = [...pack.conditions, res.entry];
        tab = 'conditions';
      } else if (res.kind === 'currency') {
        pack.currencies = [...pack.currencies, res.entry];
        tab = 'currencies';
      } else if (res.kind === 'security') {
        pack.securities = [...pack.securities, res.entry];
        tab = 'securities';
      } else if (res.kind === 'business') {
        pack.businesses = [...pack.businesses, res.entry];
        tab = 'businesses';
      } else if (res.kind === 'civicLaw') {
        pack.laws = [...pack.laws, res.entry];
        tab = 'laws';
      } else if (res.kind === 'mediaChannel') {
        pack.mediaChannels = [...pack.mediaChannels, res.entry];
        tab = 'mediaChannels';
      } else if (res.kind === 'movieReel') {
        pack.movieReels = [...pack.movieReels, res.entry];
        tab = 'movieReels';
      } else if (res.kind === 'worldProfile') {
        (pack as Record<string, unknown>).worldProfile = res.entry;
        tab = 'json';
      } else {
        pack.websites = [...pack.websites, res.entry];
        tab = 'websites';
      }
      jsonDirty = false;
      aiPrompt = '';
      notice = res.note;
    } finally {
      drafting = false;
    }
  }

  function removeAt(kind: PackSection, index: number) {
    pack[kind] = pack[kind].filter((_, i) => i !== index);
    jsonDirty = false;
  }

  async function architectWorld(e: SubmitEvent) {
    e.preventDefault();
    if (!worldPrompt.trim() || worldDrafting) return;
    worldDrafting = true;
    notice = '';
    try {
      const res = await draftWorldPackWithAI(worldPrompt, session.preview.content);
      rawJson = JSON.stringify(res.pack, null, 2);
      jsonDirty = true;
      tab = 'json';
      notice = res.note;
    } finally {
      worldDrafting = false;
    }
  }

  async function installPack() {
    if (!validation.ok) return;
    const ok = await session.importPack(new Blob([jsonText], { type: 'application/json' }));
    notice = ok ? `Installed “${validation.mod.name}” — active on your next new game!` : 'Could not install pack.';
  }

  function exportPack() {
    if (!validation.ok) return;
    const blob = new Blob([jsonText], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${validation.mod.id}.pack.json`;
    a.click();
    URL.revokeObjectURL(url);
  }
</script>

{#snippet packStudioBody()}
  <form class="world-arch" onsubmit={architectWorld}>
    <span class="arch-tag">World Architect</span>
    <input
      type="text"
      aria-label="World concept prompt"
      bind:value={worldPrompt}
      placeholder="Generate a complete game pack (e.g. Rainy cyberpunk port with credits, or Sunlit Mediterranean harbor)…"
      maxlength="220"
    />
    <button type="submit" class="primary" disabled={worldDrafting || !worldPrompt.trim()}>
      {worldDrafting ? 'Architecting…' : hasAI ? 'Generate game pack with AI' : 'Generate game pack'}
    </button>
  </form>

  <div class="meta-bar">
    <label>
      <span>Pack ID</span>
      <input type="text" bind:value={pack.id} oninput={() => (jsonDirty = false)} />
    </label>
    <label>
      <span>Pack Name</span>
      <input type="text" bind:value={pack.name} oninput={() => (jsonDirty = false)} />
    </label>
  </div>

  <form class="ai-bar" onsubmit={draftWithAI}>
    <select aria-label="Draft item type" bind:value={aiKind}>
      <option value="garment">Garment</option>
      <option value="equipment">Equipment</option>
      <option value="furniture">Furniture</option>
      <option value="vehicle">Vehicle</option>
      <option value="attribute">Core Attribute</option>
      <option value="trait">Trait / Habit</option>
      <option value="condition">Character State</option>
      <option value="currency">Currency</option>
      <option value="security">Stock / ETF</option>
      <option value="website">Website</option>
      <option value="worldProfile">World Profile</option>
      <option value="business">Business</option>
      <option value="civicLaw">Civic Law</option>
      <option value="mediaChannel">Broadcast Channel</option>
      <option value="movieReel">Movie Reel</option>
    </select>
    <input
      type="text"
      bind:value={aiPrompt}
      placeholder={`Describe an item (e.g. Waterproof olive parka for ${money(80, { compact: true })}, or Retro espresso grinder for ${money(65, { compact: true })})…`}
      maxlength="200"
    />
    <button type="submit" class="primary" disabled={drafting || !aiPrompt.trim()}>
      {drafting ? 'Drafting…' : hasAI ? 'Draft with AI' : 'Draft item'}
    </button>
  </form>

  {#if notice}<p class="notice" role="status">{notice}</p>{/if}

  <nav class="tabs" aria-label="Pack sections">
    <button type="button" class:on={tab === 'garments'} onclick={() => syncSlotDefault('garments')}>Clothes ({pack.garments.length})</button>
    <button type="button" class:on={tab === 'equipment'} onclick={() => syncSlotDefault('equipment')}>Gear ({pack.equipment.length})</button>
    <button type="button" class:on={tab === 'furniture'} onclick={() => syncSlotDefault('furniture')}>Furniture ({pack.furniture.length})</button>
    <button type="button" class:on={tab === 'vehicles'} onclick={() => syncSlotDefault('vehicles')}>Vehicles ({pack.vehicles.length})</button>
    <button type="button" class:on={tab === 'attributes'} onclick={() => syncSlotDefault('attributes')}>
      Attributes ({pack.attributes.length})
    </button>
    <button type="button" class:on={tab === 'traits'} onclick={() => syncSlotDefault('traits')}>Traits ({pack.traits.length})</button>
    <button type="button" class:on={tab === 'conditions'} onclick={() => syncSlotDefault('conditions')}>States ({pack.conditions.length})</button>
    <button type="button" class:on={tab === 'currencies'} onclick={() => syncSlotDefault('currencies')}>
      Currencies ({pack.currencies.length})
    </button>
    <button type="button" class:on={tab === 'securities'} onclick={() => syncSlotDefault('securities')}>Stocks ({pack.securities.length})</button>
    <button type="button" class:on={tab === 'websites'} onclick={() => syncSlotDefault('websites')}>Websites ({pack.websites.length})</button>
    <button type="button" class:on={tab === 'businesses'} onclick={() => syncSlotDefault('businesses')}>Businesses ({pack.businesses.length})</button>
    <button type="button" class:on={tab === 'laws'} onclick={() => syncSlotDefault('laws')}>Laws ({pack.laws.length})</button>
    <button type="button" class:on={tab === 'mediaChannels'} onclick={() => syncSlotDefault('mediaChannels')}>
      Channels ({pack.mediaChannels.length})
    </button>
    <button type="button" class:on={tab === 'movieReels'} onclick={() => syncSlotDefault('movieReels')}>Reels ({pack.movieReels.length})</button>
    <button type="button" class:on={tab === 'json'} onclick={() => syncSlotDefault('json')}>Raw JSON</button>
  </nav>

  <div class="body scroll">
    {#if tab === 'json'}
      <textarea
        rows="14"
        spellcheck="false"
        value={jsonText}
        oninput={(e) => {
          rawJson = e.currentTarget.value;
          jsonDirty = true;
        }}></textarea>
    {:else}
      <form class="add-form" onsubmit={addManualEntry}>
        <label>
          <span>Label</span>
          <input
            type="text"
            bind:value={itemLabel}
            placeholder={tab === 'attributes'
              ? 'e.g. Arcana or Street Cred'
              : tab === 'traits'
                ? 'e.g. Night Owl or Sharp-Eyed'
                : tab === 'conditions'
                  ? 'e.g. Starstruck or Overworked'
                  : 'e.g. Waxed Canvas Jacket'}
            required
          />
        </label>
        {#if tab === 'garments' || tab === 'equipment' || tab === 'furniture' || tab === 'vehicles'}
          <label>
            <span>{tab === 'vehicles' ? 'Dealer type' : 'Slot'}</span>
            {#if tab === 'garments'}
              <select bind:value={itemSlot}>
                <option value="top">Top</option>
                <option value="bottom">Bottom</option>
                <option value="outerwear">Outerwear</option>
                <option value="footwear">Footwear</option>
                <option value="accessory">Accessory</option>
              </select>
            {:else if tab === 'equipment'}
              <select bind:value={itemSlot}>
                <option value="tech">Tech</option>
                <option value="hobby">Hobby</option>
                <option value="appliance">Appliance</option>
                <option value="carry">Carry</option>
                <option value="bag">Bag</option>
              </select>
            {:else if tab === 'furniture'}
              <select bind:value={itemSlot}>
                <option value="bed">Bed</option>
                <option value="seat">Seating</option>
                <option value="desk">Desk</option>
                <option value="kitchen">Kitchen</option>
                <option value="lighting">Lighting</option>
                <option value="storage">Storage</option>
                <option value="decor">Decor</option>
              </select>
            {:else}
              <select bind:value={itemSlot}>
                <option value="bikes">Bike / Scooter shop</option>
                <option value="cars">Car dealer</option>
              </select>
            {/if}
          </label>
          <label>
            <span>Price</span>
            <input type="number" min="0" max="100000" bind:value={itemPrice} />
          </label>
        {:else if tab === 'traits'}
          <label>
            <span>Kind</span>
            <select bind:value={traitKind}>
              <option value="personality">Personality trait</option>
              <option value="habit">Lifestyle habit</option>
            </select>
          </label>
        {:else if tab === 'conditions'}
          <label>
            <span>Tone</span>
            <select bind:value={stateTone}>
              <option value="good">Positive</option>
              <option value="bad">Negative</option>
              <option value="neutral">Neutral</option>
            </select>
          </label>
          <label>
            <span>Mood delta</span>
            <input type="number" min="-50" max="50" bind:value={stateMood} />
          </label>
        {:else if tab === 'currencies'}
          <label>
            <span>Symbol</span>
            <input type="text" maxlength="6" bind:value={curSymbol} placeholder="$ or gp" />
          </label>
          <label>
            <span>Position</span>
            <select bind:value={curPosition}>
              <option value="prefix">Before amount ($10.00)</option>
              <option value="suffix">After amount (10 gp)</option>
            </select>
          </label>
        {:else if tab === 'securities'}
          <label>
            <span>Ticker</span>
            <input type="text" maxlength="8" bind:value={secTicker} placeholder="ACME" />
          </label>
          <label>
            <span>Sector</span>
            <select bind:value={secSector}>
              <option value="index">Index</option>
              <option value="tech">Tech</option>
              <option value="consumer">Consumer</option>
              <option value="energy">Energy</option>
              <option value="health">Health</option>
              <option value="bonds">Bonds</option>
            </select>
          </label>
          <label>
            <span>Base price</span>
            <input type="number" min="1" max="100000" bind:value={itemPrice} />
          </label>
        {:else if tab === 'websites'}
          <label>
            <span>Domain</span>
            <input type="text" bind:value={webDomain} placeholder="forum.local" />
          </label>
        {/if}
        <label class="wide">
          <span>Description</span>
          <input type="text" bind:value={itemDesc} placeholder="Short flavor text & gameplay benefit" />
        </label>
        {#if tab === 'garments' || tab === 'equipment' || tab === 'vehicles'}
          <label class="check">
            <input type="checkbox" bind:checked={itemRain} />
            <span>Rain protection</span>
          </label>
        {/if}
        <button type="submit" class="ghost">Add to pack</button>
      </form>

      {@const list = pack[tab]}
      {#if list.length}
        <ul class="entries">
          {#each list as entry, idx (String(entry.id ?? idx))}
            <li>
              <div class="entry-main">
                {#if tab === 'garments' || tab === 'equipment' || tab === 'furniture' || tab === 'vehicles'}
                  <img
                    class="entry-thumb"
                    src={itemArtSvg({
                      id: String(entry.id ?? idx),
                      label: String(entry.label ?? entry.name ?? 'Item'),
                      category: tab,
                      slot: typeof entry.slot === 'string' ? entry.slot : undefined,
                    })}
                    alt=""
                  />
                {:else if tab === 'websites'}
                  <img
                    class="entry-banner"
                    src={websiteBannerSvg({
                      domain: String(entry.domain ?? 'site.local'),
                      title: String(entry.title ?? 'Site'),
                      category: typeof entry.category === 'string' ? entry.category : undefined,
                    })}
                    alt=""
                  />
                {/if}
                <div>
                  <strong>{entry.label ?? entry.name ?? entry.title}</strong>
                  <small>
                    {entry.id}{#if typeof entry.ticker === 'string'}
                      · {entry.ticker}{/if}{#if typeof entry.symbol === 'string'}
                      · {entry.symbol}{/if}{#if typeof entry.domain === 'string'}
                      · {entry.domain}{/if}{#if typeof entry.price === 'number'}
                      · {entry.price}{/if}{#if typeof entry.basePrice === 'number'}
                      · {entry.basePrice}{/if}{#if typeof entry.mood === 'number'}
                      · Mood {entry.mood > 0 ? `+${entry.mood}` : entry.mood}{/if}{#if entry.description || entry.tagline}
                      · {entry.description ?? entry.tagline}{/if}
                  </small>
                </div>
              </div>
              <button type="button" class="ghost" onclick={() => removeAt(tab as PackSection, idx)}>Remove</button>
            </li>
          {/each}
        </ul>
      {:else}
        <p class="empty">No entries in this section yet. Add one above or use the AI draft bar.</p>
      {/if}
    {/if}

    {#if !validation.ok}
      <p class="err" role="alert">{validation.errors.join(' · ')}</p>
    {/if}
  </div>

  <footer class="foot">
    <button type="button" class="ghost" disabled={!validation.ok} onclick={exportPack}>Export .json</button>
    <button type="button" class="primary" disabled={!validation.ok} onclick={installPack}>Install pack into LifeSim</button>
  </footer>
{/snippet}

<svelte:window
  onkeydown={(e) => {
    if (embedded) return;
    if (e.key === 'Escape' && !e.defaultPrevented && !document.querySelector('dialog[open]')) {
      e.preventDefault();
      onClose();
    }
  }}
/>

{#if embedded}
  <div class="studio-embedded">
    {@render packStudioBody()}
  </div>
{:else}
  <div class="studio-backdrop" role="presentation" onclick={(e) => e.target === e.currentTarget && onClose()}>
    <div class="studio-modal" use:cycleDialogTab role="dialog" aria-modal="true" aria-label="Pack & Item Studio">
      <header class="head">
        <div>
          <h2>Pack &amp; Item Studio</h2>
          <p class="sub">
            Build modular clothes, gear, furniture, vehicles, attributes, traits &amp; character states as portable JSON packs—manually or with AI.
          </p>
        </div>
        <button type="button" class="ghost" onclick={onClose}>Close</button>
      </header>
      {@render packStudioBody()}
    </div>
  </div>
{/if}

<style>
  .studio-embedded {
    display: flex;
    flex-direction: column;
    min-height: 0;
    border: 1px solid var(--line);
    border-radius: var(--r-md);
    background: var(--asphalt);
    overflow: hidden;
  }
  .studio-backdrop {
    position: fixed;
    inset: 0;
    background: var(--modal-backdrop);
    display: grid;
    place-items: center;
    padding: 1rem;
    z-index: var(--z-wizard);
  }
  .studio-modal {
    width: min(56rem, 96vw);
    max-height: 90dvh;
    background: var(--asphalt);
    border: 1px solid var(--line);
    border-radius: var(--r-lg);
    display: flex;
    flex-direction: column;
    overflow: hidden;
  }
  .head {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 1rem;
    padding: 0.9rem 1.2rem;
    border-bottom: 1px solid var(--line);
  }
  .head h2 {
    margin: 0;
    font-size: var(--t-lg);
  }
  .sub {
    margin: 0.15rem 0 0;
    font-size: var(--t-xs);
    color: var(--muted);
  }
  .world-arch {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem;
    padding: 0.65rem 1.2rem;
    background: var(--sunken);
    border-bottom: 1px solid var(--line);
  }
  .arch-tag {
    font-size: var(--t-xs);
    font-weight: 750;
    color: var(--sodium);
    text-transform: uppercase;
    letter-spacing: 0.05em;
  }
  .world-arch input {
    flex: 1 1 16rem;
    min-width: 0;
    min-height: 2.2rem;
    padding: 0.25rem 0.6rem;
    border-radius: var(--r-sm);
    background: var(--raised);
    border: 1px solid var(--line);
    color: var(--paper);
    font: inherit;
    font-size: var(--t-sm);
  }
  .meta-bar {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.6rem;
    padding: 0.6rem 1.2rem;
    border-bottom: 1px solid var(--line);
  }
  .ai-bar {
    display: flex;
    gap: 0.45rem;
    padding: 0.6rem 1.2rem;
    background: var(--sunken);
    border-bottom: 1px solid var(--line);
    flex-wrap: wrap;
  }
  .ai-bar input {
    flex: 1;
    min-width: 12rem;
  }
  .notice {
    margin: 0;
    padding: 0.4rem 1.2rem;
    font-size: var(--t-xs);
    color: var(--sodium);
    background: var(--sunken);
  }
  .tabs {
    display: flex;
    gap: 0.35rem;
    padding: 0.6rem 1.2rem;
    border-bottom: 1px solid var(--line);
    flex-wrap: wrap;
  }
  .tabs button {
    min-height: 2.1rem;
    padding: 0.25rem 0.7rem;
    border-radius: var(--r-sm);
    border: 1px solid var(--line);
    background: var(--raised);
    color: var(--muted);
    font: inherit;
    font-size: var(--t-xs);
    font-weight: 650;
    cursor: pointer;
  }
  .tabs button.on {
    background: var(--sodium);
    border-color: var(--sodium);
    color: var(--ink-on-accent);
  }
  .body {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    padding: 0.9rem 1.2rem;
    display: grid;
    gap: 0.85rem;
    align-content: start;
  }
  .add-form {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(10rem, 1fr));
    gap: 0.55rem;
    align-items: end;
    padding: 0.75rem;
    background: var(--sunken);
    border: 1px solid var(--line);
    border-radius: var(--r-md);
  }
  .add-form .wide {
    grid-column: 1 / -1;
  }
  .check {
    display: flex;
    align-items: center;
    gap: 0.45rem;
    min-height: 2.3rem;
  }
  label {
    display: grid;
    gap: 0.2rem;
    font-size: var(--t-xs);
    color: var(--muted);
  }
  input[type='text'],
  input[type='number'],
  select,
  textarea {
    min-height: 2.3rem;
    padding: 0.35rem 0.6rem;
    background: var(--asphalt);
    color: var(--paper);
    border: 1px solid var(--line);
    border-radius: var(--r-sm);
    font: inherit;
    font-size: var(--t-sm);
  }
  textarea {
    width: 100%;
    font-family: monospace;
    font-size: 0.88rem;
  }
  .entries {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 0.4rem;
  }
  .entries li {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.6rem;
    padding: 0.55rem 0.75rem;
    background: var(--raised);
    border: 1px solid var(--line);
    border-radius: var(--r-sm);
  }
  .entry-main {
    display: flex;
    align-items: center;
    gap: 0.6rem;
    min-width: 0;
  }
  .entry-thumb {
    width: 2.6rem;
    height: 2.6rem;
    border-radius: 6px;
    object-fit: cover;
    flex-shrink: 0;
    border: 1px solid var(--line);
  }
  .entry-banner {
    width: 4.5rem;
    height: 2.2rem;
    border-radius: 6px;
    object-fit: cover;
    flex-shrink: 0;
    border: 1px solid var(--line);
  }
  .entries strong {
    display: block;
    font-size: var(--t-sm);
  }
  .entries small {
    font-size: var(--t-xs);
    color: var(--muted);
  }
  .empty {
    margin: 0;
    font-size: var(--t-sm);
    color: var(--muted);
  }
  .err {
    margin: 0;
    font-size: var(--t-xs);
    color: var(--bad);
  }
  .foot {
    display: flex;
    justify-content: flex-end;
    gap: 0.5rem;
    padding: 0.75rem 1.2rem;
    border-top: 1px solid var(--line);
    background: var(--sunken);
  }
  .ghost,
  .primary {
    min-height: 2.4rem;
    padding: 0.35rem 0.85rem;
    border-radius: var(--r-sm);
    font: inherit;
    font-weight: 650;
    cursor: pointer;
  }
  .ghost {
    background: var(--raised);
    color: var(--paper);
    border: 1px solid var(--line);
  }
  .primary {
    background: var(--sodium);
    color: var(--ink-on-accent);
    border: 1px solid var(--sodium);
    font-weight: 750;
  }
  .ghost:disabled,
  .primary:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
  @media (max-width: 680px) {
    .tabs {
      flex-wrap: nowrap;
      overflow-x: auto;
      scrollbar-width: none;
      -webkit-overflow-scrolling: touch;
    }
    .tabs::-webkit-scrollbar {
      display: none;
    }
    .tabs button {
      flex: 0 0 auto;
      white-space: nowrap;
    }
  }
  @media (max-width: 560px) {
    .studio-backdrop {
      padding: 0.4rem;
    }
    .studio-modal {
      width: 100%;
      max-height: 94dvh;
      border-radius: var(--r-md);
    }
    .head,
    .world-arch,
    .meta-bar,
    .ai-bar,
    .tabs,
    .body,
    .foot {
      padding-left: 0.75rem;
      padding-right: 0.75rem;
    }
    .meta-bar {
      grid-template-columns: 1fr;
    }
    .meta-bar label,
    .meta-bar input,
    .world-arch input,
    .ai-bar input,
    .ai-bar select,
    .add-form input,
    .add-form select {
      min-width: 0;
      width: 100%;
      max-width: 100%;
    }
    .ai-bar input {
      flex: 1 1 100%;
      min-width: 0;
    }
    .add-form {
      grid-template-columns: 1fr;
    }
    .tabs {
      flex-wrap: nowrap;
      overflow-x: auto;
      -webkit-overflow-scrolling: touch;
    }
    .tabs button {
      flex: 0 0 auto;
      white-space: nowrap;
    }
    .entries li {
      flex-direction: column;
      align-items: stretch;
      gap: 0.5rem;
    }
    .foot {
      flex-wrap: wrap;
    }
    .foot button {
      flex: 1 1 auto;
    }
  }
  @media (max-height: 460px) {
    .studio-backdrop {
      padding: 0.3rem;
    }
    .studio-modal {
      max-height: 94dvh;
    }
    .head {
      padding: 0.55rem 0.85rem;
    }
    .sub {
      display: none;
    }
    .foot {
      padding: 0.45rem 0.85rem;
    }
  }
  @media (pointer: coarse) {
    .tabs button,
    .ghost,
    .primary {
      min-height: var(--touch-min, 44px);
    }
  }
</style>
