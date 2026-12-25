<script lang="ts">
  import { onDestroy } from 'svelte';
  import { dayOf, fmtClock, money, type WebSiteDef } from '@lifesim/engine';
  import {
    DELIVERY_FEE,
    addRecipeMissingToGroceryList,
    allWebsitesOf,
    askLocalWebAI,
    assetStore,
    checkRecipe,
    ensureWorldSeededWebsites,
    evaluateWebQuery,
    groceryListOf,
    kitchenStockOf,
    knownRecipeIds,
    loadStoredAssets,
    loreCodexOf,
    onlineCatalog,
    orderOnlineItem,
    portfolioSummary,
    providerFor,
    publishGeneratedSite,
    recipesOf,
    resolveDiegeticWebPage,
    resolveItemAsset,
    resolveWebsiteBanner,
    saveDrivenNewsStories,
    searchLocalWeb,
    socialFeedPosts,
    studyRecipe,
    worldRulesOf,
    type SearchHit,
    type WebQueryEvaluation,
    type WebSuggestion,
    weatherOver,
  } from '@lifesim/bundled';
  import { coverFor, previewBackdrop } from '../lib/hosted-art';
  import { session } from '../lib/session.svelte';
  import { ui } from '../lib/ui.svelte';

  let currentDomain = $state('news.local');
  let addressInput = $state('news.local');
  let historyStack = $state<string[]>(['news.local']);
  let searchQuery = $state('');
  let searchHits = $state<SearchHit[]>([]);
  let searchCandidate = $state<WebQueryEvaluation | null>(null);
  let notFound = $state<{ domain: string; query: string; message: string; suggestions: WebSuggestion[] } | null>(null);
  let loadingDomain = $state('');
  let aiAnswer = $state('');
  let aiBusy = $state(false);
  let shopCategory = $state<'All' | 'Clothes' | 'Gear' | 'Furniture' | 'Groceries & Items'>('All');
  let recipeFilter = $state<'fridge' | 'almost' | 'all'>('fridge');
  let recipeSearch = $state('');
  let orderNotice = $state('');
  let orderTone = $state<'ok' | 'err'>('ok');
  let assetTick = $state(0);

  const offAssets = assetStore.onChange(() => assetTick++);
  onDestroy(() => offAssets());

  let seededGameRef: object | null = null;
  $effect(() => {
    const g = session.game;
    if (!g || g === seededGameRef) return;
    seededGameRef = g;
    if (!g.world.flags.webSeeded) {
      session.mutate((game) => ensureWorldSeededWebsites(game));
    }
    void loadStoredAssets(g).then((n) => {
      if (n > 0) assetTick++;
    });
  });

  $effect(() => {
    const target = ui.browserDomain;
    if (!target) return;
    ui.browserDomain = null;
    currentDomain = target;
    addressInput = target;
    searchHits = [];
    searchCandidate = null;
    notFound = null;
    if (historyStack.at(-1) !== target) historyStack = [...historyStack, target];
  });

  function formatHours(hours?: { open: number; close: number }): string {
    if (!hours) return 'Open 24h';
    const f = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
    return `${f(hours.open)}–${f(hours.close)}`;
  }

  const v = $derived.by(() => {
    session.version;
    assetTick;
    const g = session.game!;
    const rules = worldRulesOf(g);
    const sites = allWebsitesOf(g);
    const activeSite = sites.find((s) => s.domain === currentDomain) ?? sites[0];
    const weather = weatherOver(g.world) as { id: string; label: string; line: string } | undefined;
    const pf = portfolioSummary(g);
    const newsStories = saveDrivenNewsStories(g);
    const posts = socialFeedPosts(g);
    const catalog = onlineCatalog(g).map((item) => ({
      ...item,
      thumb: resolveItemAsset({ id: item.id, label: item.label, category: item.category }).url,
    }));
    const lore = loreCodexOf(g);
    const places = Object.values(g.world.places)
      .filter((p) => p.public)
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((p) => ({
        place: p,
        district: g.world.districts[p.district]?.name ?? rules.worldName,
        thumb: previewBackdrop(g, p.id)?.url,
      }));
    const attrs = g.content.stats.all().filter((s) => s.kind === 'attribute' && !s.hidden);
    const states = g.content.conditions.all();
    const hasAI = !!providerFor(g.content);
    const fee = g.player.flags.sandbox ? 0 : DELIVERY_FEE;
    const checking = g.stat(g.player.id, 'money');
    const day = dayOf(g.world.time) + 1;
    const clock = fmtClock(g.world.time);

    // Resolve hero banner for active site (generated raster -> matched real venue photo -> world cover -> procedural SVG).
    let heroUrl = '';
    let matchedPlace: { name: string; district: string; open: boolean; hours: string; description: string } | undefined;
    if (activeSite) {
      const b = resolveWebsiteBanner(g, activeSite);
      if (b.matchedPlaceId) {
        const pl = g.world.places[b.matchedPlaceId];
        if (pl) {
          matchedPlace = {
            name: pl.name,
            district: g.world.districts[pl.district]?.name ?? rules.worldName,
            open: g.isOpen(pl),
            hours: formatHours(pl.hours),
            description: pl.description,
          };
        }
      }
      if (b.generated) {
        heroUrl = b.url;
      } else if (b.matchedPlaceId) {
        heroUrl = previewBackdrop(g, b.matchedPlaceId)?.url ?? b.url;
      } else if (activeSite.builtin === 'news' || activeSite.builtin === 'wiki') {
        const settingOwner = g.content.scenarios.ownerOf(g.world.scenario);
        heroUrl = coverFor(settingOwner) ?? b.url;
      } else {
        heroUrl = b.url;
      }
    }

    const knownRecs = knownRecipeIds(g, g.player.id);
    const stock = kitchenStockOf(g, g.player.id);
    const groceryListCount = Object.keys(groceryListOf(g, g.player.id)).length;
    const allRecs = recipesOf(g).map((r) => {
      const ings = Object.entries(r.ingredients).map(([id, need]) => ({
        id,
        label: g.content.items.get(id)?.label ?? id,
        have: (stock[id] ?? 0) >= need,
      }));
      const missingCount = ings.filter((x) => !x.have).length;
      return {
        recipe: r,
        known: knownRecs.has(r.id),
        check: checkRecipe(g, g.player.id, r),
        ings,
        missingCount,
      };
    });
    const undiscoveredRecs = allRecs.filter((r) => !r.known).map((r) => r.recipe);
    const featuredRecipe = undiscoveredRecs.length ? undiscoveredRecs[dayOf(g.world.time) % undiscoveredRecs.length] : undefined;

    return {
      rules,
      sites,
      activeSite,
      heroUrl,
      matchedPlace,
      weather,
      pf,
      newsStories,
      posts,
      catalog,
      lore,
      featuredRecipe,
      allRecs,
      fridgeReadyCount: allRecs.filter((r) => r.missingCount === 0).length,
      almostReadyCount: allRecs.filter((r) => r.missingCount >= 1 && r.missingCount <= 2).length,
      groceryListCount,
      places,
      attrs,
      states,
      hasAI,
      fee,
      checking,
      day,
      clock,
    };
  });

  const filteredCatalog = $derived(shopCategory === 'All' ? v.catalog : v.catalog.filter((c) => c.category === shopCategory));

  function navigate(domain: string) {
    searchQuery = '';
    searchHits = [];
    searchCandidate = null;
    notFound = null;
    loadingDomain = '';
    aiAnswer = '';
    currentDomain = domain;
    addressInput = domain;
    if (historyStack.at(-1) !== domain) historyStack = [...historyStack.slice(-15), domain];
  }

  function goBack() {
    if (historyStack.length <= 1) return;
    historyStack = historyStack.slice(0, -1);
    const prev = historyStack.at(-1) ?? 'news.local';
    currentDomain = prev;
    addressInput = prev;
    searchQuery = '';
    searchHits = [];
    searchCandidate = null;
    notFound = null;
    loadingDomain = '';
  }

  async function openDiegeticPage(queryOrDomain: string) {
    const g = session.game!;
    const ev = evaluateWebQuery(g, queryOrDomain);
    if (ev.existingSite) {
      navigate(ev.existingSite.domain);
      return;
    }
    if (!ev.allowed) {
      searchQuery = '';
      searchHits = [];
      searchCandidate = null;
      notFound = {
        domain: ev.domain,
        query: queryOrDomain.trim(),
        message: ev.reason ?? `No local page in ${v.rules.worldName} matches that address.`,
        suggestions: ev.suggestions,
      };
      addressInput = ev.domain;
      return;
    }
    loadingDomain = ev.domain;
    notFound = null;
    try {
      const res = await resolveDiegeticWebPage(g, queryOrDomain, { persist: false });
      if (!res.ok) {
        notFound = { domain: res.domain, query: res.query, message: res.message, suggestions: res.suggestions };
        addressInput = res.domain;
        return;
      }
      if (!res.cached) {
        const site = $state.snapshot(res.site) as WebSiteDef;
        const maxAuto = v.rules.maxAutoSites ?? 24;
        const existingAutoCount = ((g.world.flags.generatedSites as unknown as WebSiteDef[] | undefined) ?? []).length;
        if (existingAutoCount < maxAuto) {
          session.mutate((game) => publishGeneratedSite(game, site));
        }
      }
      navigate(res.site.domain);
    } finally {
      loadingDomain = '';
    }
  }

  async function onAddressSubmit(e: SubmitEvent) {
    e.preventDefault();
    const raw = addressInput.trim();
    if (!raw || loadingDomain) return;
    const g = session.game!;
    const ev = evaluateWebQuery(g, raw);

    if (ev.existingSite) {
      navigate(ev.existingSite.domain);
      return;
    }

    const looksLikeDomain = /^[a-z0-9-]+\.[a-z]{2,10}$/i.test(raw.replace(/^https?:\/\//i, '').replace(/\/.*$/, ''));
    if (!ev.allowed) {
      const hits = ev.matchedForbidden ? [] : searchLocalWeb(g, raw);
      if (looksLikeDomain || !hits.length) {
        searchQuery = '';
        searchHits = [];
        searchCandidate = null;
        notFound = {
          domain: ev.domain,
          query: raw,
          message: ev.reason ?? `No page in ${v.rules.worldName} matches “${raw}”.`,
          suggestions: ev.suggestions,
        };
        return;
      }
      notFound = null;
      searchQuery = raw;
      searchHits = hits;
      searchCandidate = null;
      aiAnswer = '';
      return;
    }

    if (looksLikeDomain) {
      await openDiegeticPage(raw);
      return;
    }

    const hits = searchLocalWeb(g, raw);
    if (!hits.length) {
      await openDiegeticPage(raw);
      return;
    }

    notFound = null;
    searchQuery = raw;
    searchHits = hits;
    searchCandidate = ev;
    aiAnswer = '';
    if (v.hasAI) {
      aiBusy = true;
      try {
        const res = await askLocalWebAI(g, raw);
        aiAnswer = res.text;
      } finally {
        aiBusy = false;
      }
    }
  }

  function buyOnline(itemId: string) {
    session.mutate((g) => {
      const res = orderOnlineItem(g, itemId);
      orderNotice = res.message;
      orderTone = res.ok ? 'ok' : 'err';
    });
  }
</script>

<div class="browser">
  <form class="bar" onsubmit={onAddressSubmit}>
    <button type="button" class="nav-btn" aria-label="Back" disabled={historyStack.length <= 1} onclick={goBack}>←</button>
    <button type="button" class="nav-btn" aria-label="Home" onclick={() => navigate('news.local')}>⌂</button>
    <input
      type="search"
      aria-label="Address or web search"
      bind:value={addressInput}
      placeholder="Enter domain (news.local, *{v.rules.domainSuffix}) or search {v.rules.worldName}…"
    />
    <button type="submit" class="go-btn" disabled={!!loadingDomain}>{loadingDomain ? '…' : 'Go'}</button>
  </form>

  <nav class="bookmarks" aria-label="Browser bookmarks">
    {#each v.sites as s (s.id)}
      <button type="button" class:on={!searchQuery && !notFound && v.activeSite?.domain === s.domain} onclick={() => navigate(s.domain)}>
        {s.title}
      </button>
    {/each}
  </nav>

  {#if loadingDomain}
    <section class="page" aria-label="Loading page">
      <div class="card">
        <span class="domain">{loadingDomain}</span>
        <h3>Loading page…</h3>
        <p class="empty">Connecting to {loadingDomain} on the {v.rules.worldName} local network.</p>
      </div>
    </section>
  {:else if notFound}
    <section class="page" aria-label="404 Page Not Found">
      <div class="card error-404">
        <span class="domain">HTTP 404 · {notFound.domain}</span>
        <h3>404 — Page Not Found</h3>
        <p>{notFound.message}</p>
        <p class="empty">
          Check the address or try a real venue, district, stock ticker, or everyday topic in {v.rules.worldName}.
        </p>
        {#if notFound.suggestions.length}
          <div class="suggest-box">
            <h4>Suggested local pages</h4>
            <ul class="hit-list">
              {#each notFound.suggestions as sug (sug.domain)}
                <li>
                  <button type="button" class="hit" onclick={() => navigate(sug.domain)}>
                    <div class="hit-top">
                      <strong>{sug.title}</strong>
                      <span class="tag">{sug.domain}</span>
                    </div>
                    <small>{sug.reason}</small>
                  </button>
                </li>
              {/each}
            </ul>
          </div>
        {/if}
      </div>
    </section>
  {:else if searchQuery}
    <section class="page" aria-label="Search results">
      <div class="page-head">
        <div>
          <h3>Search: “{searchQuery}”</h3>
          <small>{searchHits.length + (searchCandidate ? 1 : 0)} local matches in {v.rules.worldName}</small>
        </div>
        <button type="button" class="ghost" onclick={() => navigate(currentDomain)}>Clear search</button>
      </div>
      {#if aiBusy}
        <p class="ai-box">Checking the {v.rules.worldName} directory…</p>
      {:else if aiAnswer}
        <div class="ai-box">
          <strong>Local Directory Note</strong>
          <p>{aiAnswer}</p>
        </div>
      {/if}
      <ul class="hit-list">
        {#if searchCandidate && !searchCandidate.existingSite}
          <li>
            <button type="button" class="hit featured" onclick={() => void openDiegeticPage(searchQuery)}>
              <div class="hit-top">
                <strong>{searchCandidate.title}</strong>
                <span class="tag">{searchCandidate.domain}</span>
              </div>
              <small>Visit local {searchCandidate.category.toLowerCase()} page in {v.rules.worldName}</small>
            </button>
          </li>
        {/if}
        {#each searchHits as hit, idx (`${hit.domain}-${hit.title}-${idx}`)}
          <li>
            <button type="button" class="hit" onclick={() => navigate(hit.domain)}>
              <div class="hit-top">
                <strong>{hit.title}</strong>
                <span class="tag">{hit.domain}</span>
              </div>
              <small>{hit.subtitle}</small>
            </button>
          </li>
        {/each}
      </ul>
    </section>
  {:else if v.activeSite}
    <section class="page" aria-label={v.activeSite.title}>
      {#if v.activeSite.builtin === 'news'}
        <!-- Editorial Broadsheet Newspaper Masthead -->
        <header class="hero masthead">
          {#if v.heroUrl}<img class="hero-img" src={v.heroUrl} alt="" />{/if}
          <div class="hero-scrim">
            <div class="hero-meta">
              <span class="pill-badge">{v.activeSite.domain} · {v.rules.worldName}</span>
              <span class="pill-badge">Day {v.day} · {v.clock} · {v.weather?.label ?? 'Mild'}</span>
            </div>
            <h3 class="masthead-title">The {v.rules.worldName} Wire</h3>
            <p class="hero-sub">{v.activeSite.tagline}</p>
          </div>
        </header>

        {#if v.pf.positions.length}
          <div class="ticker-strip" aria-label="Live market ticker">
            {#each v.pf.positions.slice(0, 6) as pos (pos.def.id)}
              <button type="button" class="ticker-chip" onclick={() => navigate('exchange.local')}>
                <strong>{pos.def.ticker}</strong>
                <span>{money(pos.price)}</span>
                <span class:up={pos.changePct >= 0} class:down={pos.changePct < 0}>
                  {pos.changePct >= 0 ? '+' : ''}{pos.changePct.toFixed(1)}%
                </span>
              </button>
            {/each}
          </div>
        {/if}

        <div class="news-grid">
          <article class="card">
            <h4>Today’s Forecast</h4>
            {#if v.weather}
              <p class="lead"><strong>{v.weather.label}</strong> — {v.weather.line}</p>
            {:else}
              <p class="lead">Clear and mild across {v.rules.worldName}.</p>
            {/if}
          </article>
          <article class="card">
            <h4>Market Movers</h4>
            <ul class="mini-list">
              {#each v.pf.positions.slice(0, 5) as pos (pos.def.id)}
                <li>
                  <button type="button" class="link-row" onclick={() => navigate('exchange.local')}>
                    <span><strong>{pos.def.ticker}</strong> {pos.def.name}</span>
                    <span class:up={pos.changePct >= 0} class:down={pos.changePct < 0}>
                      {money(pos.price)} ({pos.changePct >= 0 ? '+' : ''}{pos.changePct.toFixed(1)}%)
                    </span>
                  </button>
                </li>
              {/each}
            </ul>
          </article>
          {#if v.newsStories.length}
            <article class="card full">
              <h4>Today in {v.rules.worldName}</h4>
              <ul class="story-list">
                {#each v.newsStories as st, idx (`${st.title}-${idx}`)}
                  <li>
                    <div class="post-head">
                      <strong>{st.title}</strong>
                      {#if st.tag}<span class="tag">{st.tag}</span>{/if}
                    </div>
                    <p>{st.body}</p>
                  </li>
                {/each}
              </ul>
            </article>
          {/if}
          {#if v.featuredRecipe}
            <article class="card full">
              <h4>Daily Kitchen Column · Featured Recipe</h4>
              <p>
                <strong>{v.featuredRecipe.label}</strong> ({v.featuredRecipe.category}) — {v.featuredRecipe.description}
              </p>
              <button
                type="button"
                class="primary"
                onclick={() => {
                  const id = v.featuredRecipe!.id;
                  session.mutate((g) => {
                    const res = studyRecipe(g, g.player.id, id, { source: 'blog' });
                    orderNotice = res.message;
                    orderTone = res.ok ? 'ok' : 'err';
                  });
                }}
              >
                Save to Recipe Book (3m)
              </button>
            </article>
          {/if}
          <article class="card full">
            <h4>Market Wire &amp; City Briefs</h4>
            <ul class="wire-list">
              {#each v.pf.headlines.slice(0, 8) as h, i (`${h.t}-${h.ticker}-${i}`)}
                <li>
                  <span class="tag">{h.ticker}</span>
                  <span>{h.headline}</span>
                  <small>Day {dayOf(h.t) + 1}</small>
                </li>
              {/each}
            </ul>
          </article>
        </div>
      {:else if v.activeSite.builtin === 'bank'}
        <header class="page-head">
          <div>
            <span class="domain">{v.activeSite.domain} · {v.activeSite.category}</span>
            <h3>{v.activeSite.title}</h3>
            <small>{v.activeSite.tagline}</small>
          </div>
        </header>
        <div class="card">
          <h4>Checking Balance: {money(v.checking)}</h4>
          <p>Transfers, high-yield savings, term deposits, and bills are managed in one place inside your Me hub.</p>
          <button type="button" class="go-btn" onclick={(e) => ui.openHub('character', 'money', e.currentTarget)}> Manage Finances in Me → </button>
        </div>
      {:else if v.activeSite.builtin === 'exchange'}
        <header class="page-head">
          <div>
            <span class="domain">{v.activeSite.domain} · {v.activeSite.category}</span>
            <h3>{v.activeSite.title}</h3>
            <small>{v.activeSite.tagline}</small>
          </div>
        </header>
        <div class="card">
          <h4>Portfolio Value: {money(v.pf.marketValue)}</h4>
          <p>Buy, sell, and track market positions inside your Me hub’s Finances section.</p>
          <button type="button" class="go-btn" onclick={(e) => ui.openHub('character', 'money', e.currentTarget)}>
            Open Stock Exchange in Me →
          </button>
        </div>
      {:else if v.activeSite.builtin === 'jobs'}
        <header class="hero compact">
          {#if v.heroUrl}<img class="hero-img" src={v.heroUrl} alt="" />{/if}
          <div class="hero-scrim">
            <span class="pill-badge">{v.activeSite.domain} · {v.activeSite.category}</span>
            <h3>{v.activeSite.title}</h3>
            <p class="hero-sub">{v.activeSite.tagline}</p>
          </div>
        </header>
        <div class="card">
          <h4>Local Job Board</h4>
          <p>Browse active shifts, applications, and current work status in your Me hub.</p>
          <button type="button" class="go-btn" onclick={(e) => ui.openHub('character', 'jobs', e.currentTarget)}>
            Open Work &amp; Jobs in Me →
          </button>
        </div>
      {:else if v.activeSite.builtin === 'shop'}
        <header class="hero compact">
          {#if v.heroUrl}<img class="hero-img" src={v.heroUrl} alt="" />{/if}
          <div class="hero-scrim">
            <span class="pill-badge">{v.activeSite.domain} · Same-Day Local Delivery</span>
            <h3>{v.activeSite.title}</h3>
            <p class="hero-sub">{v.activeSite.tagline}</p>
          </div>
        </header>
        <div class="shop-top">
          <div class="filter-pills">
            {#each ['All', 'Clothes', 'Gear', 'Furniture', 'Groceries & Items'] as cat (cat)}
              <button type="button" class:on={shopCategory === cat} onclick={() => (shopCategory = cat as typeof shopCategory)}>
                {cat}
              </button>
            {/each}
          </div>
          <small class="delivery-note">
            Checking: <strong>{money(v.checking)}</strong> · Delivery: <strong>{v.fee > 0 ? money(v.fee) : 'Free (Sandbox)'}</strong>
          </small>
        </div>
        {#if orderNotice}
          <p class="notice {orderTone}" role="status">{orderNotice}</p>
        {/if}
        <ul class="shop-grid">
          {#each filteredCatalog as item (item.id)}
            {@const total = item.price + v.fee}
            <li class="shop-card">
              <div class="shop-visual">
                <img class="item-thumb" src={item.thumb} alt="" loading="lazy" />
                <div class="shop-info">
                  <div class="shop-meta">
                    <strong>{item.label}</strong>
                    <span class="tag">{item.category}</span>
                  </div>
                  {#if item.description}<small>{item.description}</small>{/if}
                </div>
              </div>
              <div class="shop-foot">
                <strong>{money(item.price)}</strong>
                {#if item.owned}
                  <span class="owned">Owned</span>
                {:else}
                  <button type="button" class="buy-btn" disabled={v.checking < total} onclick={() => buyOnline(item.id)}>
                    Order ({money(total)})
                  </button>
                {/if}
              </div>
            </li>
          {/each}
        </ul>
      {:else if v.activeSite.builtin === 'social'}
        <header class="hero compact">
          {#if v.heroUrl}<img class="hero-img" src={v.heroUrl} alt="" />{/if}
          <div class="hero-scrim">
            <span class="pill-badge">{v.activeSite.domain} · {v.rules.worldName}</span>
            <h3>{v.activeSite.title}</h3>
            <p class="hero-sub">{v.activeSite.tagline}</p>
          </div>
        </header>
        {#if v.posts.length}
          <ul class="feed-list">
            {#each v.posts as post, i (`${post.t}-${i}`)}
              <li class="card">
                <div class="post-head">
                  <strong>{post.author}</strong>
                  <small>Day {dayOf(post.t) + 1} · {fmtClock(post.t)}</small>
                </div>
                <p>{post.text}</p>
              </li>
            {/each}
          </ul>
        {:else}
          <p class="empty">No posts yet. Meet people around town or check back after a day passes.</p>
        {/if}
      {:else if v.activeSite.builtin === 'recipes'}
        {@const rq = recipeSearch.trim().toLowerCase()}
        {@const filteredRecs = v.allRecs.filter((r) => {
          if (recipeFilter === 'fridge' && r.missingCount > 0) return false;
          if (recipeFilter === 'almost' && (r.missingCount < 1 || r.missingCount > 2)) return false;
          if (!rq) return true;
          return (
            r.recipe.label.toLowerCase().includes(rq) ||
            r.recipe.category.toLowerCase().includes(rq) ||
            r.ings.some((i) => i.label.toLowerCase().includes(rq))
          );
        })}
        <header class="hero compact">
          {#if v.heroUrl}<img class="hero-img" src={v.heroUrl} alt="" />{/if}
          <div class="hero-scrim">
            <div class="hero-meta-row">
              <span class="pill-badge">{v.activeSite.domain} · Food &amp; Drink</span>
              <span class="pill-badge open-pill">Grocery List: {v.groceryListCount} item{v.groceryListCount === 1 ? '' : 's'}</span>
            </div>
            <h3>{v.activeSite.title}</h3>
            <p class="hero-sub">
              Find recipes using what’s in your fridge, save favorites to your Recipe Book, or send missing items to your Grocery List.
            </p>
          </div>
        </header>
        {#if orderNotice}
          <p class="notice" class:err={orderTone === 'err'} role="status">{orderNotice}</p>
        {/if}
        <div class="shop-cats">
          <button type="button" class="cat-btn" class:on={recipeFilter === 'fridge'} onclick={() => (recipeFilter = 'fridge')}>
            Matches my fridge ({v.fridgeReadyCount})
          </button>
          <button type="button" class="cat-btn" class:on={recipeFilter === 'almost'} onclick={() => (recipeFilter = 'almost')}>
            1–2 items missing ({v.almostReadyCount})
          </button>
          <button type="button" class="cat-btn" class:on={recipeFilter === 'all'} onclick={() => (recipeFilter = 'all')}>
            All recipes ({v.allRecs.length})
          </button>
          <input
            type="search"
            class="recipe-search"
            aria-label="Search recipes or ingredients"
            placeholder="Filter by dish or ingredient…"
            bind:value={recipeSearch}
          />
        </div>
        {#if filteredRecs.length === 0}
          <p class="empty">
            {#if recipeFilter === 'fridge'}
              No full recipes match your fridge yet — try <strong>1–2 items missing</strong> or <strong>All recipes</strong> to add ingredients to your
              Grocery List!
            {:else}
              No recipes match that filter.
            {/if}
          </p>
        {:else}
          <div class="recipe-web-grid">
            {#each filteredRecs as r (r.recipe.id)}
              <article class="card recipe-web-card">
                <div class="post-head">
                  <strong>{r.recipe.label}</strong>
                  <span class="tag">{r.recipe.category}</span>
                </div>
                <small>{r.recipe.minutes}m · +{r.recipe.food} food · Difficulty {r.recipe.difficulty}</small>
                <p>{r.recipe.description}</p>
                <div class="ing-pill-row">
                  {#each r.ings as ing (ing.id)}
                    <span class="ing-pill" class:have={ing.have}>{ing.have ? '✓ ' : ''}{ing.label}</span>
                  {/each}
                </div>
                <div class="recipe-web-btns">
                  {#if r.known}
                    <span class="owned">✓ In your Recipe Book</span>
                  {:else}
                    <button
                      type="button"
                      class="buy-btn"
                      onclick={() => {
                        const id = r.recipe.id;
                        session.mutate((g) => {
                          const res = studyRecipe(g, g.player.id, id, { source: 'blog' });
                          orderNotice = res.message;
                          orderTone = res.ok ? 'ok' : 'err';
                        });
                      }}
                    >
                      Save to Recipe Book (3m)
                    </button>
                  {/if}
                  {#if r.missingCount > 0}
                    <button
                      type="button"
                      class="cat-btn"
                      onclick={() => {
                        session.mutate((g) => {
                          const res = addRecipeMissingToGroceryList(g, g.player.id, r.recipe);
                          orderNotice = res.message;
                          orderTone = res.ok ? 'ok' : 'err';
                        });
                      }}
                    >
                      + Add {r.missingCount} missing to Grocery List
                    </button>
                  {/if}
                </div>
              </article>
            {/each}
          </div>
        {/if}
      {:else if v.activeSite.builtin === 'wiki'}
        <header class="hero compact">
          {#if v.heroUrl}<img class="hero-img" src={v.heroUrl} alt="" />{/if}
          <div class="hero-scrim">
            <span class="pill-badge">{v.activeSite.domain} · Local Reference</span>
            <h3>{v.rules.worldName} Guide &amp; Wiki</h3>
            <p class="hero-sub">{v.rules.loreSummary}</p>
          </div>
        </header>
        <div class="wiki-grid">
          {#if v.lore.length}
            <article class="card full">
              <h4>Lore Codex ({v.lore.length})</h4>
              <ul class="mini-list">
                {#each v.lore as l (l.id)}
                  <li>
                    <span class="tag">{l.category}</span> <strong>{l.title}</strong> — <small>{l.body}</small>
                  </li>
                {/each}
              </ul>
            </article>
          {/if}
          <article class="card">
            <h4>Public Places ({v.places.length})</h4>
            <ul class="place-cards">
              {#each v.places.slice(0, 14) as pl (pl.place.id)}
                <li>
                  <button type="button" class="place-link" onclick={() => void openDiegeticPage(pl.place.name)}>
                    {#if pl.thumb}<img class="place-thumb" src={pl.thumb} alt="" loading="lazy" />{/if}
                    <div>
                      <strong>{pl.place.name}</strong>
                      <small>{pl.district} · {pl.place.description.slice(0, 68)}</small>
                    </div>
                  </button>
                </li>
              {/each}
            </ul>
          </article>
          <article class="card">
            <h4>Core Attributes ({v.attrs.length})</h4>
            <ul class="mini-list">
              {#each v.attrs as a (a.id)}
                <li><strong>{a.label}</strong>: <small>{a.description ?? 'Scales skills and impressions.'}</small></li>
              {/each}
            </ul>
          </article>
          <article class="card full">
            <h4>Character States ({v.states.length})</h4>
            <ul class="mini-list cols">
              {#each v.states as st (st.id)}
                <li><strong>{st.label}</strong>: <small>{st.remedyHint ?? st.description}</small></li>
              {/each}
            </ul>
          </article>
        </div>
      {:else}
        <!-- Local Venue / Community / Discovered Site Photo-Hero Layout -->
        <header class="hero">
          {#if v.heroUrl}<img class="hero-img" src={v.heroUrl} alt="" />{/if}
          <div class="hero-scrim">
            <div class="hero-meta">
              <span class="pill-badge">{v.activeSite.domain}</span>
              <span class="pill-badge">{v.activeSite.category}</span>
              {#if v.matchedPlace}
                <span class="pill-badge" class:open-pill={v.matchedPlace.open}>
                  {v.matchedPlace.district} · {v.matchedPlace.open ? 'Open now' : 'Closed'} ({v.matchedPlace.hours})
                </span>
              {/if}
            </div>
            <h3>{v.activeSite.title}</h3>
            <p class="hero-sub">{v.activeSite.tagline}</p>
          </div>
        </header>
        <div class="article-grid">
          {#each v.activeSite.articles ?? [] as art, idx (`${art.title}-${idx}`)}
            <article class="card article-card" class:lead-article={idx === 0}>
              <div class="post-head">
                <h4>{art.title}</h4>
                {#if art.tag}<span class="tag">{art.tag}</span>{/if}
              </div>
              <p>{art.body}</p>
            </article>
          {:else}
            <p class="empty">This page has no published entries yet.</p>
          {/each}
        </div>
      {/if}
    </section>
  {/if}
</div>

<style>
  .browser {
    display: grid;
    gap: 0.7rem;
    min-width: 0;
    max-width: 100%;
  }
  .bar {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
    align-items: center;
    min-width: 0;
  }
  .nav-btn,
  .go-btn,
  .ghost,
  .buy-btn {
    min-height: 2.2rem;
    padding: 0.25rem 0.65rem;
    border-radius: var(--r-sm);
    font: inherit;
    font-size: var(--t-xs);
    font-weight: 700;
    cursor: pointer;
  }
  .nav-btn,
  .ghost {
    background: var(--raised);
    color: var(--paper);
    border: 1px solid var(--line);
  }
  .nav-btn:disabled,
  .go-btn:disabled,
  .buy-btn:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
  .go-btn,
  .buy-btn {
    background: var(--sodium);
    color: #1c2029;
    border: 1px solid var(--sodium);
  }
  .bar input {
    flex: 1;
    min-width: 0;
    min-height: 2.2rem;
    padding: 0.25rem 0.65rem;
    border-radius: var(--r-sm);
    background: var(--sunken);
    border: 1px solid var(--line);
    color: var(--paper);
    font: inherit;
    font-size: var(--t-sm);
  }
  .bookmarks {
    display: flex;
    flex-wrap: wrap;
    gap: 0.3rem;
  }
  .bookmarks button,
  .filter-pills button {
    padding: 0.24rem 0.6rem;
    border-radius: 999px;
    background: var(--raised);
    border: 1px solid var(--line);
    color: var(--paper);
    font: inherit;
    font-size: var(--t-xs);
    cursor: pointer;
  }
  .bookmarks button.on,
  .filter-pills button.on {
    background: var(--sodium);
    color: #1c2029;
    border-color: var(--sodium);
    font-weight: 700;
  }
  .page {
    display: grid;
    gap: 0.75rem;
    min-width: 0;
  }
  .hero {
    position: relative;
    border-radius: var(--r-md);
    overflow: hidden;
    border: 1px solid var(--line);
    min-height: 9.5rem;
    display: flex;
    align-items: flex-end;
    background: var(--raised);
  }
  .hero.compact {
    min-height: 7.2rem;
  }
  .hero-img {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
  .hero-scrim {
    position: relative;
    z-index: 1;
    width: 100%;
    padding: 1rem 1rem 0.85rem;
    background: linear-gradient(180deg, rgba(16, 20, 29, 0.28) 0%, rgba(16, 20, 29, 0.86) 62%, rgba(16, 20, 29, 0.96) 100%);
    display: grid;
    gap: 0.28rem;
  }
  .hero-meta {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
  }
  .pill-badge {
    font-size: 0.7rem;
    font-weight: 700;
    padding: 0.12rem 0.5rem;
    border-radius: 999px;
    background: rgba(20, 25, 36, 0.78);
    border: 1px solid rgba(255, 255, 255, 0.14);
    color: var(--sodium);
    width: fit-content;
  }
  .pill-badge.open-pill {
    color: var(--good);
  }
  .hero h3 {
    margin: 0.1rem 0 0;
    font-size: 1.25rem;
    color: #fff;
    text-shadow: 0 1px 6px rgba(0, 0, 0, 0.5);
  }
  .masthead-title {
    font-family: var(--font-serif, Georgia, serif);
    letter-spacing: 0.01em;
    font-size: 1.45rem;
  }
  .hero-sub {
    margin: 0;
    font-size: var(--t-xs);
    color: rgba(235, 232, 224, 0.88);
    line-height: 1.38;
  }
  .ticker-strip {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
  }
  .ticker-chip {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    padding: 0.24rem 0.55rem;
    border-radius: var(--r-sm);
    background: var(--raised);
    border: 1px solid var(--line);
    color: var(--paper);
    font: inherit;
    font-size: 0.72rem;
    cursor: pointer;
  }
  .ticker-chip:hover {
    border-color: var(--sodium);
  }
  .page-head {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 0.5rem;
    padding-bottom: 0.5rem;
    border-bottom: 1px solid var(--line);
    min-width: 0;
  }
  .domain {
    font-size: 0.72rem;
    color: var(--sodium);
    font-weight: 650;
  }
  .page-head h3,
  .error-404 h3 {
    margin: 0.1rem 0;
    font-size: var(--t-lg);
  }
  .page-head small {
    color: var(--muted);
    font-size: var(--t-xs);
  }
  .error-404 {
    border-color: var(--line);
    gap: 0.55rem;
  }
  .suggest-box {
    display: grid;
    gap: 0.45rem;
    margin-top: 0.25rem;
  }
  .news-grid,
  .wiki-grid,
  .article-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 15rem), 1fr));
    gap: 0.65rem;
    min-width: 0;
  }
  .article-card.lead-article {
    grid-column: 1 / -1;
    border-left: 3px solid var(--sodium);
  }
  .card {
    background: var(--raised);
    border: 1px solid var(--line);
    border-radius: var(--r-md);
    padding: 0.75rem 0.9rem;
    display: grid;
    gap: 0.4rem;
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .card.full {
    grid-column: 1 / -1;
  }
  .card h4 {
    margin: 0;
    font-size: var(--t-sm);
    color: var(--paper);
  }
  .card p,
  .lead {
    margin: 0;
    font-size: var(--t-sm);
    line-height: 1.45;
  }
  .mini-list,
  .wire-list,
  .story-list,
  .hit-list,
  .shop-grid,
  .feed-list,
  .place-cards {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 0.4rem;
  }
  .story-list {
    gap: 0.65rem;
  }
  .story-list li {
    display: grid;
    gap: 0.22rem;
    padding-top: 0.45rem;
    border-top: 1px solid var(--line);
  }
  .story-list li:first-child {
    padding-top: 0;
    border-top: 0;
  }
  .mini-list.cols {
    grid-template-columns: repeat(auto-fit, minmax(14rem, 1fr));
  }
  .mini-list li {
    font-size: var(--t-xs);
    line-height: 1.4;
  }
  .mini-list small {
    color: var(--muted);
  }
  .place-link {
    width: 100%;
    display: flex;
    align-items: center;
    gap: 0.55rem;
    padding: 0.35rem;
    border-radius: var(--r-sm);
    background: var(--sunken);
    border: 1px solid var(--line);
    color: var(--paper);
    text-align: left;
    font: inherit;
    font-size: var(--t-xs);
    cursor: pointer;
  }
  .place-link:hover {
    border-color: var(--sodium);
  }
  .place-link div {
    display: grid;
    gap: 0.1rem;
    min-width: 0;
  }
  .place-link small {
    color: var(--muted);
  }
  .place-thumb {
    width: 3.1rem;
    height: 2.35rem;
    border-radius: 5px;
    object-fit: cover;
    flex-shrink: 0;
  }
  .link-row {
    width: 100%;
    display: flex;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 0.35rem;
    background: none;
    border: 0;
    padding: 0.2rem 0;
    color: var(--paper);
    font: inherit;
    font-size: var(--t-xs);
    text-align: left;
    cursor: pointer;
  }
  .link-row:hover {
    color: var(--sodium);
  }
  .up {
    color: var(--good);
  }
  .down {
    color: var(--bad);
  }
  .wire-list li {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    gap: 0.5rem;
    align-items: baseline;
    font-size: var(--t-xs);
  }
  .tag {
    font-size: 0.68rem;
    padding: 0.08rem 0.42rem;
    border-radius: 999px;
    background: var(--sunken);
    border: 1px solid var(--line);
    color: var(--sodium);
    font-weight: 700;
  }
  .shop-top {
    display: flex;
    justify-content: space-between;
    align-items: center;
    flex-wrap: wrap;
    gap: 0.5rem;
  }
  .filter-pills {
    display: flex;
    flex-wrap: wrap;
    gap: 0.3rem;
  }
  .delivery-note {
    color: var(--muted);
    font-size: var(--t-xs);
  }
  .shop-grid {
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 15rem), 1fr));
    gap: 0.55rem;
  }
  .shop-card {
    background: var(--raised);
    border: 1px solid var(--line);
    border-radius: var(--r-sm);
    padding: 0.65rem 0.75rem;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    gap: 0.5rem;
  }
  .shop-visual {
    display: flex;
    gap: 0.6rem;
    align-items: flex-start;
  }
  .item-thumb {
    width: 3.4rem;
    height: 3.4rem;
    border-radius: var(--r-sm);
    object-fit: cover;
    flex-shrink: 0;
    border: 1px solid var(--line);
  }
  .shop-info {
    display: grid;
    gap: 0.25rem;
    flex: 1;
    min-width: 0;
  }
  .shop-meta,
  .shop-foot,
  .post-head,
  .hit-top {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.4rem;
    flex-wrap: wrap;
  }
  .shop-card small {
    color: var(--muted);
    font-size: 0.74rem;
    line-height: 1.35;
  }
  .owned {
    font-size: var(--t-xs);
    color: var(--good);
    font-weight: 700;
  }
  .notice {
    margin: 0;
    padding: 0.45rem 0.7rem;
    border-radius: var(--r-sm);
    font-size: var(--t-xs);
    background: var(--raised);
    border: 1px solid var(--line);
  }
  .notice.ok {
    border-color: var(--good);
    color: var(--good);
  }
  .notice.err {
    border-color: var(--bad);
    color: var(--bad);
  }
  .ai-box {
    background: var(--raised);
    border: 1px solid var(--sodium);
    border-radius: var(--r-md);
    padding: 0.65rem 0.85rem;
    font-size: var(--t-sm);
  }
  .ai-box p {
    margin: 0.25rem 0 0;
  }
  .hit {
    width: 100%;
    text-align: left;
    background: var(--raised);
    border: 1px solid var(--line);
    border-radius: var(--r-sm);
    padding: 0.55rem 0.75rem;
    color: var(--paper);
    cursor: pointer;
    display: grid;
    gap: 0.2rem;
  }
  .hit.featured {
    border-color: var(--sodium);
  }
  .hit:hover {
    border-color: var(--sodium);
  }
  .hit small {
    color: var(--muted);
    font-size: var(--t-xs);
  }
  .stack {
    display: grid;
    gap: 0.7rem;
  }
  .empty {
    color: var(--muted);
    font-size: var(--t-sm);
  }
  .recipe-search {
    flex: 1 1 11rem;
    border: 1px solid var(--line);
    background: var(--sunken);
    color: var(--paper);
    border-radius: 999px;
    padding: 0.28rem 0.7rem;
    font-size: var(--t-xs);
  }
  .recipe-web-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(245px, 1fr));
    gap: 0.55rem;
  }
  .recipe-web-card {
    display: grid;
    gap: 0.35rem;
    align-content: start;
  }
  .ing-pill-row {
    display: flex;
    flex-wrap: wrap;
    gap: 0.25rem;
  }
  .ing-pill {
    font-size: 0.7rem;
    padding: 0.12rem 0.44rem;
    border-radius: 999px;
    border: 1px solid var(--line);
    background: var(--sunken);
    color: var(--muted);
  }
  .ing-pill.have {
    border-color: color-mix(in srgb, var(--good, #4ade80) 55%, var(--line));
    color: var(--good, #86efac);
  }
  .recipe-web-btns {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
    align-items: center;
    margin-top: 0.15rem;
  }
  @media (max-width: 640px) {
    .article-grid,
    .mini-list.cols,
    .shop-grid,
    .recipe-web-grid {
      grid-template-columns: 1fr;
    }
    .wire-list li {
      grid-template-columns: 1fr;
      gap: 0.25rem;
    }
  }
  @media (max-height: 460px) {
    .article-grid,
    .shop-grid,
    .recipe-web-grid {
      gap: 0.45rem;
    }
  }
  @media (pointer: coarse) {
    .recipe-web-btns button {
      min-height: var(--touch-min, 44px);
    }
  }
</style>
