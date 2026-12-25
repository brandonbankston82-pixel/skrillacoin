/* skrillacoin.x combined dashboard. Browser-only. Public APIs only. No invented numbers. */
(function () {
  "use strict";
  const BARS = "2AG4HMFdBYEHoofZCR1anuiPoSVNWwWGQbTRL6WWpump";
  const FM = "5JwiWRkLzATwABWHfmZptd7gygiUeU2cwT3R2Gbhpump";
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const SOL_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
  const EVM_RE = /^0x[a-fA-F0-9]{40}$/;

  async function getJSON(url, opts) {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 15000);
    try {
      const r = await fetch(url, Object.assign({ cache: "no-store", signal: ctl.signal }, opts || {}));
      if (!r.ok) throw new Error("HTTP " + r.status);
      return await r.json();
    } finally { clearTimeout(t); }
  }
  function usd(n, compact) {
    if (n === undefined || n === null || n === "" || !Number.isFinite(Number(n))) return "—";
    n = Number(n);
    if (compact) return "$" + Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 2 }).format(n);
    const d = Math.abs(n) >= 1 ? 2 : Math.abs(n) >= 0.01 ? 4 : 8;
    return "$" + n.toLocaleString("en-US", { maximumFractionDigits: d });
  }
  function pct(n) {
    if (n === undefined || n === null || !Number.isFinite(Number(n))) return '<span class="muted">—</span>';
    n = Number(n);
    return '<span class="' + (n > 0 ? "up" : n < 0 ? "down" : "") + '">' + (n > 0 ? "+" : "") + n.toFixed(2) + "%</span>";
  }
  function short(a, l = 4, r = 4) { a = String(a || ""); return a.length <= l + r + 1 ? a : a.slice(0, l) + "…" + a.slice(-r); }
  function toast(msg) { const t = $("toast"); t.textContent = msg; t.classList.add("show"); clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove("show"), 1400); }
  async function copyText(v) { try { await navigator.clipboard.writeText(v); toast("Copied"); } catch (e) { toast("Copy failed. Select it manually."); } }
  document.addEventListener("click", (e) => { const b = e.target.closest("[data-copy]"); if (b) copyText(b.dataset.copy); });

  /* ---------- routing ---------- */
  const VIEWS = ["desk", "markets", "memes", "news", "dca", "scan", "scrub", "fight", "ityso", "signin", "beta", "links"];
  const loaded = {};
  function parseHash() {
    const h = location.hash.replace(/^#/, "");
    const [v, q] = h.split("?");
    return { view: VIEWS.includes(v) ? v : "desk", params: new URLSearchParams(q || "") };
  }
  function route() {
    const { view, params } = parseHash();
    document.querySelectorAll(".view").forEach((s) => { s.hidden = s.dataset.view !== view; });
    document.querySelectorAll("#nav a").forEach((a) => a.classList.toggle("on", a.getAttribute("href") === "#" + view));
    const ca = params.get("ca");
    if (view === "fight" && !$("fightFrame").src) $("fightFrame").src = $("fightFrame").dataset.src;
    if (view === "ityso") {
      const want = "ityso/index.html" + (ca ? "?ca=" + encodeURIComponent(ca) : "");
      const f = $("itysoFrame");
      if (f.dataset.loaded !== want) { f.src = want; f.dataset.loaded = want; }
    }
    if (view === "markets" && !loaded.markets) { loaded.markets = 1; loadMarkets(); }
    if (view === "memes" && !loaded.memes) { loaded.memes = 1; loadMemes(); }
    if (view === "news" && !loaded.news) { loaded.news = 1; loadNews(); }
    if (view === "dca" && !loaded.dca) { loaded.dca = 1; initDca(); }
    if (view === "scrub" && !loaded.new) { loaded.new = 1; loadNewTokens(); }
    if (view === "signin") renderSignin();
    if (view === "beta") refreshHolder();
    if (view === "scan" && ca) { $("scanInput").value = ca; runScan(ca); }
    if (view === "scrub" && ca) { $("scrubInput").value = ca; runScrub(ca); }
    if (view !== "fight" && view !== "ityso") window.scrollTo(0, 0);
  }
  window.addEventListener("hashchange", route);

  /* ---------- markets ---------- */
  let topCoins = [], memeCoins = [], barsRow = null;
  function normGecko(c) {
    return { src: "coingecko", id: c.id, rank: c.market_cap_rank, name: c.name, symbol: String(c.symbol || "").toUpperCase(), image: c.image, price: c.current_price, change: c.price_change_percentage_24h, mcap: c.market_cap, vol: c.total_volume, high: c.high_24h, low: c.low_24h, spark: c.sparkline_in_7d && c.sparkline_in_7d.price };
  }
  async function fetchTop() {
    try {
      const d = await getJSON("https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=10&page=1&sparkline=true&price_change_percentage=24h");
      if (Array.isArray(d) && d.length) return { list: d.map(normGecko), src: "CoinGecko" };
      throw new Error("empty");
    } catch (e) {
      const d = await getJSON("https://api.coinpaprika.com/v1/tickers?limit=15");
      const list = d.filter((t) => t.rank > 0).sort((a, b) => a.rank - b.rank).slice(0, 10).map((t) => ({ src: "paprika", id: t.id, rank: t.rank, name: t.name, symbol: t.symbol, image: "https://static.coinpaprika.com/coin/" + t.id + "/logo.png", price: t.quotes.USD.price, change: t.quotes.USD.percent_change_24h, mcap: t.quotes.USD.market_cap, vol: t.quotes.USD.volume_24h }));
      return { list, src: "CoinPaprika" };
    }
  }
  async function fetchMemes() {
    const d = await getJSON("https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&category=meme-token&order=market_cap_desc&per_page=20&page=1&sparkline=true&price_change_percentage=24h");
    const seen = new Set();
    return d.map(normGecko).filter((c) => { const k = c.symbol; if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, 10);
  }
  function bestPair(pairs, mint) {
    return (pairs || []).filter((p) => p.chainId === "solana" && (!mint || (p.baseToken && p.baseToken.address === mint)))
      .sort((a, b) => ((b.liquidity && b.liquidity.usd) || 0) - ((a.liquidity && a.liquidity.usd) || 0))[0] || null;
  }
  async function fetchBars() {
    const d = await getJSON("https://api.dexscreener.com/latest/dex/tokens/" + BARS);
    const p = bestPair(d.pairs, BARS);
    if (!p) return null;
    return { src: "dex", id: BARS, mint: BARS, pair: p.pairAddress, name: p.baseToken.name, symbol: p.baseToken.symbol, image: p.info && p.info.imageUrl, price: p.priceUsd != null ? Number(p.priceUsd) : null, change: p.priceChange && p.priceChange.h24, mcap: p.marketCap ?? p.fdv, vol: p.volume && p.volume.h24, liq: p.liquidity && p.liquidity.usd, dexId: p.dexId, pinned: true };
  }
  function sparkSVG(arr) {
    if (!arr || arr.length < 2) return "";
    const w = 90, h = 26, min = Math.min(...arr), max = Math.max(...arr), span = max - min || 1;
    const pts = arr.map((v, i) => (i / (arr.length - 1) * w).toFixed(1) + "," + (h - 2 - ((v - min) / span) * (h - 4)).toFixed(1)).join(" ");
    const up = arr[arr.length - 1] >= arr[0];
    return '<svg width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + " " + h + '" aria-hidden="true"><polyline fill="none" stroke="' + (up ? "#7dcea0" : "#e0a39a") + '" stroke-width="1.5" points="' + pts + '"/></svg>';
  }
  function coinRows(list, kind) {
    const head = '<thead><tr><th>#</th><th>Coin</th><th class="n">Price</th><th class="n">24h</th><th class="n">Market cap</th><th class="n">24h volume</th><th>7d</th></tr></thead>';
    const rows = list.map((c, i) => '<tr class="click' + (c.pinned ? " pin" : "") + '" data-kind="' + kind + '" data-i="' + i + '"><td>' + (c.pinned ? "📌" : (c.rank ?? i + 1)) + '</td><td><div class="coin">' + (c.image ? '<img src="' + esc(c.image) + '" alt="" loading="lazy" onerror="this.style.visibility=\'hidden\'">' : "") + '<span><b>' + esc(c.name) + '</b> <span class="muted">' + esc(c.symbol) + "</span>" + (c.pinned ? ' <span class="muted small">· DAY1, pinned</span>' : "") + "</span></div></td><td class=\"n\">" + usd(c.price) + '</td><td class="n">' + pct(c.change) + '</td><td class="n">' + usd(c.mcap, true) + '</td><td class="n">' + usd(c.vol, true) + "</td><td>" + sparkSVG(c.spark) + "</td></tr>").join("");
    return head + "<tbody>" + rows + "</tbody>";
  }
  function miniList(list) {
    return '<table class="tbl"><tbody>' + list.slice(0, 5).map((c) => '<tr><td><div class="coin">' + (c.image ? '<img src="' + esc(c.image) + '" alt="" loading="lazy">' : "") + "<span>" + esc(c.symbol) + (c.pinned ? " 📌" : "") + '</span></div></td><td class="n">' + usd(c.price) + '</td><td class="n">' + pct(c.change) + '</td></tr>').join("") + "</tbody></table>";
  }
  function stamp() { return new Date().toLocaleTimeString("en-US", { timeZone: "America/Detroit" }) + " ET"; }

  async function loadMarkets() {
    try {
      const r = await fetchTop();
      topCoins = r.list;
      $("marketsTable").innerHTML = coinRows(topCoins, "top");
      $("marketsStatus").textContent = "Live from " + r.src + " · updated " + stamp() + " · click a row for chart and stats.";
      $("deskTop").innerHTML = miniList(topCoins);
      $("ticker").innerHTML = topCoins.map((c) => '<a class="chip" href="#markets">' + esc(c.symbol) + " " + usd(c.price) + " " + pct(c.change) + "</a>").join("");
      fillDcaCoins();
    } catch (e) {
      $("marketsStatus").textContent = "Market data is unavailable right now. It will retry automatically.";
      $("deskTop").textContent = "Market data unavailable right now.";
      $("ticker").innerHTML = '<span class="muted small">Ticker unavailable right now.</span>';
    }
  }
  async function loadMemes() {
    let memes = [], err = null;
    try { memes = await fetchMemes(); } catch (e) { err = e; }
    try { barsRow = await fetchBars(); } catch (e) { barsRow = null; }
    const list = [];
    if (barsRow) list.push(barsRow); else list.push({ pinned: true, src: "none", name: "Big Ass Rewards Sendor", symbol: "BARS", mint: BARS });
    memeCoins = list.concat(memes.filter((m) => m.symbol !== "BARS"));
    if (!memes.length && !barsRow) { $("memesStatus").textContent = "Meme data is unavailable right now. It will retry automatically."; return; }
    $("memesTable").innerHTML = coinRows(memeCoins, "meme");
    $("memesStatus").textContent = (err ? "Meme list unavailable; showing $BARS only. " : "Live from CoinGecko meme category · ") + ($("memesStatus") && !barsRow ? "$BARS price unavailable. " : "") + "updated " + stamp() + " · click a row for chart and stats.";
    $("deskMemes").innerHTML = miniList(memeCoins);
  }

  async function showDetail(c, box) {
    box.hidden = false;
    const kv = (k, v) => '<div class="kv"><div class="k">' + k + '</div><div class="v">' + v + "</div></div>";
    let chart = "", links = "";
    if (c.src === "dex" || c.mint) {
      chart = c.pair ? '<div class="chartbox"><iframe loading="lazy" title="Chart" src="https://dexscreener.com/solana/' + esc(c.pair) + '?embed=1&theme=dark&trades=0&info=0"></iframe></div>' : "";
      links = '<a class="alt smallbtn" target="_blank" rel="noopener" href="https://dexscreener.com/solana/' + esc(c.mint) + '">DexScreener</a><a class="alt smallbtn" target="_blank" rel="noopener" href="https://pump.fun/coin/' + esc(c.mint) + '">Pump.fun</a><a class="alt smallbtn" href="#scan?ca=' + esc(c.mint) + '">Rug scan</a><a class="alt smallbtn" href="#ityso?ca=' + esc(c.mint) + '">Callout</a>';
    } else if (c.src === "coingecko") {
      links = '<a class="alt smallbtn" target="_blank" rel="noopener" href="https://www.coingecko.com/en/coins/' + esc(c.id) + '">CoinGecko</a><a class="alt smallbtn" target="_blank" rel="noopener" href="https://www.tradingview.com/chart/?symbol=' + esc(c.symbol) + 'USD">TradingView</a><a class="alt smallbtn" target="_blank" rel="noopener" href="https://dexscreener.com/search?q=' + esc(c.symbol) + '">DexScreener</a>';
    } else {
      links = '<a class="alt smallbtn" target="_blank" rel="noopener" href="https://coinpaprika.com/coin/' + esc(c.id) + '/">CoinPaprika</a>';
    }
    box.innerHTML = '<div class="panelhead"><h2>' + esc(c.name) + ' <span class="muted">' + esc(c.symbol) + '</span></h2><button type="button" class="alt smallbtn" data-close>Close</button></div><div class="detailgrid">' + kv("Price", usd(c.price)) + kv("24h change", pct(c.change)) + kv("Market cap", usd(c.mcap, true)) + kv("24h volume", usd(c.vol, true)) + (c.high != null ? kv("24h high", usd(c.high)) : "") + (c.low != null ? kv("24h low", usd(c.low)) : "") + (c.liq != null ? kv("Liquidity", usd(c.liq, true)) : "") + '</div><div id="' + box.id + 'spark"></div>' + chart + '<div class="acts">' + links + "</div>";
    box.querySelector("[data-close]").onclick = () => { box.hidden = true; };
    if (c.spark && c.spark.length > 2) {
      const s = sparkSVG(c.spark).replace('width="90" height="26"', 'width="100%" height="120" preserveAspectRatio="none"');
      $(box.id + "spark").innerHTML = '<p class="muted small" style="margin:12px 0 4px">7 day price (CoinGecko)</p>' + s;
    } else if (c.src === "coingecko" && !chart) {
      try {
        const m = await getJSON("https://api.coingecko.com/api/v3/coins/" + encodeURIComponent(c.id) + "/market_chart?vs_currency=usd&days=7");
        const arr = (m.prices || []).map((p) => p[1]);
        if (arr.length > 2) $(box.id + "spark").innerHTML = '<p class="muted small" style="margin:12px 0 4px">7 day price (CoinGecko)</p>' + sparkSVG(arr).replace('width="90" height="26"', 'width="100%" height="120" preserveAspectRatio="none"');
      } catch (e) { /* chart optional */ }
    }
    box.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }
  document.addEventListener("click", (e) => {
    const tr = e.target.closest("tr.click");
    if (!tr) return;
    const i = Number(tr.dataset.i);
    if (tr.dataset.kind === "top") showDetail(topCoins[i], $("coinDetail"));
    else showDetail(memeCoins[i], $("memeDetail"));
  });

  /* ---------- news ---------- */
  const FEEDS = [
    { source: "Cointelegraph", url: "https://cointelegraph.com/rss" },
    { source: "Decrypt", url: "https://decrypt.co/feed" },
    { source: "Bitcoin Magazine", url: "https://bitcoinmagazine.com/feed" },
  ];
  let newsItems = [];
  async function loadNews() {
    const results = await Promise.all(FEEDS.map(async (f) => {
      try {
        const d = await getJSON("https://api.rss2json.com/v1/api.json?rss_url=" + encodeURIComponent(f.url));
        if (d.status !== "ok") return [];
        return (d.items || []).slice(0, 8).map((it) => ({ source: f.source, title: it.title, link: it.link, date: it.pubDate ? new Date(it.pubDate.replace(" ", "T") + (/(Z|[+-]\d\d:?\d\d)$/.test(it.pubDate) ? "" : "Z")) : null }));
      } catch (e) { return []; }
    }));
    newsItems = results.flat().filter((n) => n.title && /^https?:/.test(n.link || "")).sort((a, b) => (b.date ? b.date.getTime() : 0) - (a.date ? a.date.getTime() : 0));
    const html = (arr) => arr.map((n) => '<a class="newsitem" href="' + esc(n.link) + '" target="_blank" rel="noopener"><span class="src">' + esc(n.source) + (n.date && !isNaN(n.date) ? " · " + n.date.toLocaleString("en-US", { timeZone: "America/Detroit", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) + " ET" : "") + '</span><span class="t">' + esc(n.title) + "</span></a>").join("");
    if (!newsItems.length) {
      const fb = '<p class="muted">Headlines could not be loaded right now. Open the publishers directly:</p>' + FEEDS.map((f) => '<a class="alt smallbtn" target="_blank" rel="noopener" href="' + f.url.replace(/\/(rss|feed)$/, "") + '">' + f.source + "</a>").join(" ");
      $("newsList").innerHTML = fb; $("deskNews").innerHTML = fb; $("newsStatus").textContent = "";
      return;
    }
    $("newsList").innerHTML = html(newsItems);
    $("deskNews").innerHTML = '<div class="newslist">' + html(newsItems.slice(0, 4)) + "</div>";
    const got = FEEDS.filter((f) => newsItems.some((n) => n.source === f.source)).map((f) => f.source);
    $("newsStatus").textContent = "From " + got.join(", ") + " · updated " + stamp();
  }

  /* ---------- DCA ---------- */
  const CADENCE_DAYS = { daily: 1, weekly: 7, monthly: 30.4375 };
  function runDca(inp) {
    if (!Number.isFinite(inp.amount) || inp.amount <= 0) return null;
    if (!Number.isFinite(inp.periods) || inp.periods < 1) return null;
    const periods = Math.min(Math.floor(inp.periods), 520);
    const hasPrice = inp.startPrice != null && inp.startPrice > 0;
    const drift = Number.isFinite(inp.driftPct) ? inp.driftPct / 100 : 0;
    const buys = []; let coins = 0;
    for (let i = 0; i < periods; i++) {
      const price = hasPrice ? inp.startPrice * Math.pow(1 + drift, i) : null;
      const got = price && price > 0 ? inp.amount / price : null;
      if (got) coins += got;
      buys.push({ n: i + 1, day: Math.round(i * CADENCE_DAYS[inp.cadence]), price, coins: got, invested: inp.amount * (i + 1) });
    }
    const invested = inp.amount * periods;
    const lastPrice = hasPrice ? buys[buys.length - 1].price : null;
    const endValue = lastPrice != null && coins > 0 ? coins * lastPrice : null;
    const pnl = endValue != null ? endValue - invested : null;
    return { invested, coins: hasPrice ? coins : null, avgCost: hasPrice && coins > 0 ? invested / coins : null, lastPrice, endValue, pnl, pnlPct: pnl != null && invested > 0 ? (pnl / invested) * 100 : null, buys };
  }
  function fillDcaCoins() {
    const sel = $("dcaLive"); if (!sel) return;
    const cur = sel.value;
    const opts = ['<option value="">Choose a coin…</option>'];
    if (barsRow && barsRow.price) opts.push('<option value="' + barsRow.price + '">$BARS · ' + usd(barsRow.price) + "</option>");
    topCoins.forEach((c) => { if (c.price) opts.push('<option value="' + c.price + '">' + esc(c.symbol) + " · " + usd(c.price) + "</option>"); });
    sel.innerHTML = opts.join(""); sel.value = cur;
  }
  function drawDca(res) {
    const cv = $("dcaChart"), ctx = cv.getContext("2d");
    const W = cv.clientWidth || 600, H = 220, dpr = window.devicePixelRatio || 1;
    cv.width = W * dpr; cv.height = H * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    const inv = res.buys.map((b) => b.invested);
    const val = res.buys.map((b, i) => (b.price != null ? res.buys.slice(0, i + 1).reduce((s, x) => s + (x.coins || 0), 0) * b.price : null));
    const all = inv.concat(val.filter((v) => v != null));
    const max = Math.max(...all) * 1.08 || 1;
    const X = (i) => 40 + (res.buys.length === 1 ? 0 : (i / (res.buys.length - 1)) * (W - 52));
    const Y = (v) => H - 22 - (v / max) * (H - 36);
    ctx.strokeStyle = "#2a2a2c"; ctx.beginPath(); ctx.moveTo(40, 8); ctx.lineTo(40, H - 22); ctx.lineTo(W - 8, H - 22); ctx.stroke();
    ctx.fillStyle = "#6a6a64"; ctx.font = "11px IBM Plex Mono, monospace"; ctx.fillText(usd(max, true), 2, 16); ctx.fillText("$0", 16, H - 20);
    const line = (arr, color) => { ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.beginPath(); let started = false; arr.forEach((v, i) => { if (v == null) return; if (!started) { ctx.moveTo(X(i), Y(v)); started = true; } else ctx.lineTo(X(i), Y(v)); }); ctx.stroke(); };
    line(inv, "#d6d4cc");
    if (val.some((v) => v != null)) line(val, "#7dcea0");
    ctx.fillStyle = "#d6d4cc"; ctx.fillText("Invested", 48, 16);
    if (val.some((v) => v != null)) { ctx.fillStyle = "#7dcea0"; ctx.fillText("Scenario value", 110, 16); }
  }
  function calcDca() {
    const priceRaw = $("dcaPrice").value;
    const res = runDca({ amount: Number($("dcaAmount").value), cadence: $("dcaCadence").value, periods: Number($("dcaPeriods").value), startPrice: priceRaw === "" ? null : Number(priceRaw), driftPct: Number($("dcaDrift").value) });
    if (!res) { $("dcaOut").innerHTML = '<p class="muted">Enter a buy size above 0 and at least 1 buy.</p>'; return; }
    const m = (k, v) => '<div class="metric"><small>' + k + "</small><strong>" + v + "</strong></div>";
    $("dcaOut").innerHTML = m("Total invested", usd(res.invested)) + m("Coins accumulated", res.coins == null ? "Add a start price" : res.coins.toLocaleString("en-US", { maximumFractionDigits: 4 })) + m("Average cost", res.avgCost == null ? "—" : usd(res.avgCost)) + m("Scenario end price", res.lastPrice == null ? "—" : usd(res.lastPrice)) + m("Scenario end value", res.endValue == null ? "—" : usd(res.endValue)) + m("Scenario P/L", res.pnl == null ? "—" : usd(res.pnl) + " (" + (res.pnlPct > 0 ? "+" : "") + res.pnlPct.toFixed(2) + "%)");
    $("dcaTable").innerHTML = '<thead><tr><th>#</th><th class="n">Day</th><th class="n">Price</th><th class="n">Coins bought</th><th class="n">Invested</th></tr></thead><tbody>' + res.buys.map((b) => "<tr><td>" + b.n + '</td><td class="n">' + b.day + '</td><td class="n">' + (b.price == null ? "—" : usd(b.price)) + '</td><td class="n">' + (b.coins == null ? "—" : b.coins.toLocaleString("en-US", { maximumFractionDigits: 4 })) + '</td><td class="n">' + usd(b.invested) + "</td></tr>").join("") + "</tbody>";
    drawDca(res);
  }
  function initDca() {
    if (!topCoins.length) loadMarkets().then(() => { if (!barsRow) fetchBars().then((b) => { barsRow = b; fillDcaCoins(); }).catch(() => {}); });
    else if (!barsRow) fetchBars().then((b) => { barsRow = b; fillDcaCoins(); }).catch(() => {});
    fillDcaCoins();
    $("dcaForm").addEventListener("input", calcDca);
    $("dcaLive").addEventListener("change", () => { if ($("dcaLive").value) { $("dcaPrice").value = $("dcaLive").value; calcDca(); } });
    window.addEventListener("resize", () => { if (!$("view-dca").hidden) calcDca(); });
    calcDca();
  }

  /* ---------- input parsing ---------- */
  function parseToken(raw) {
    let t = String(raw || "").trim();
    if (!t) return null;
    try {
      const u = new URL(t);
      const parts = u.pathname.split("/").filter(Boolean);
      const host = u.hostname.replace(/^www\./, "");
      if (host.includes("pump.fun")) { const coin = parts[0] === "coin" ? parts[1] : parts[0]; if (coin && SOL_RE.test(coin)) return { id: coin, chain: "solana" }; }
      for (let i = parts.length - 1; i >= 0; i--) { const p = parts[i]; if (EVM_RE.test(p)) return { id: p, chain: "evm" }; if (SOL_RE.test(p)) return { id: p, chain: "solana" }; }
    } catch (e) { /* not a url */ }
    const m = t.match(/0x[a-fA-F0-9]{40}/); if (m) return { id: m[0], chain: "evm" };
    const s = t.match(/[1-9A-HJ-NP-Za-km-z]{32,44}/); if (s) return { id: s[0], chain: "solana" };
    return null;
  }

  /* ---------- scan ---------- */
  async function rpcMint(mint) {
    try {
      const d = await getJSON("https://solana-rpc.publicnode.com", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getAccountInfo", params: [mint, { encoding: "jsonParsed" }] }) });
      return d && d.result ? d.result.value : null;
    } catch (e) { return null; }
  }
  function proof(polarity, title, detail, source) { return { polarity, title, detail, source }; }
  function guess(proofs, rugged) {
    if (rugged) return { label: "flagged rugged", cls: "risk", summary: "A source we queried has already marked this mint as rugged. That is a recorded flag, not our opinion." };
    const risk = proofs.filter((p) => p.polarity === "risk").length, safer = proofs.filter((p) => p.polarity === "safer").length, proven = proofs.filter((p) => p.polarity !== "unknown").length;
    if (proven >= 4 && risk >= 3) return { label: "elevated risk", cls: "risk", summary: "Several proven facts lean risk (authority still live, thin book, or concentrated supply). A guess from those facts only." };
    if (proven >= 4 && risk > 0 && risk >= safer) return { label: "mixed tape", cls: "mixed", summary: "Proofs split. Some authorities look revoked; others show concentration or thin liquidity. Guess only, not a pass." };
    if (proven >= 5 && safer >= 3 && risk === 0) return { label: "cleaner tape", cls: "clean", summary: "The facts we could prove did not raise a hard flag. That is not safety. It is only the absence of those specific proofs." };
    if (proven >= 3) return { label: "mixed tape", cls: "mixed", summary: "A few facts printed, not enough to call the tape clean or dirty. Read the proofs." };
    return { label: "not enough proof", cls: "mixed", summary: "Not enough on-chain facts landed to guess. Missing data is not a green light." };
  }
  function renderProofs(list) {
    return '<ul class="proofs">' + list.map((p) => '<li><span class="p ' + p.polarity + '">' + esc(p.polarity) + "</span><span><b>" + esc(p.title) + "</b><br>" + esc(p.detail) + '<br><span class="src">Source: ' + esc(p.source) + "</span></span></li>").join("") + "</ul>";
  }
  async function runScan(raw) {
    const t = parseToken(raw);
    const st = $("scanStatus"), out = $("scanOut");
    if (!t) { st.textContent = "Paste a Solana mint, an EVM contract, or a Pump.fun / DexScreener / Solscan link."; out.innerHTML = ""; return; }
    st.textContent = "Scanning " + t.id + "…"; out.innerHTML = "";
    const proofs = [];
    let name = "", sym = "", rugged = false, pair = null;
    const [dex, rc] = await Promise.all([
      getJSON("https://api.dexscreener.com/latest/dex/tokens/" + t.id).catch(() => null),
      t.chain === "solana" ? getJSON("https://api.rugcheck.xyz/v1/tokens/" + t.id + "/report").catch(() => null) : Promise.resolve(null),
    ]);
    const pairs = ((dex && dex.pairs) || []).filter((p) => p.baseToken && p.baseToken.address.toLowerCase() === t.id.toLowerCase());
    pair = pairs.sort((a, b) => ((b.liquidity && b.liquidity.usd) || 0) - ((a.liquidity && a.liquidity.usd) || 0))[0] || null;
    if (pair) { name = pair.baseToken.name; sym = pair.baseToken.symbol; }
    if (rc && rc.tokenMeta && rc.tokenMeta.name) { name = name || rc.tokenMeta.name; sym = sym || rc.tokenMeta.symbol; }

    if (t.chain === "solana") {
      const acct = await rpcMint(t.id);
      const info = acct && acct.data && acct.data.parsed && acct.data.parsed.info;
      if (acct) {
        const prog = acct.owner;
        const is22 = prog === "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";
        proofs.push(proof("info", "Token program", is22 ? "Token-2022 (TokenzQd…)" : prog === "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA" ? "Classic SPL Token" : prog, "Solana RPC"));
        if (info) {
          proofs.push(info.mintAuthority ? proof("risk", "Mint authority live", "Supply can still be increased by " + short(info.mintAuthority, 6, 6) + ".", "Solana RPC") : proof("safer", "Mint authority revoked", "No mint authority. New supply cannot be minted.", "Solana RPC"));
          proofs.push(info.freezeAuthority ? proof("risk", "Freeze authority live", "Token accounts can still be frozen by " + short(info.freezeAuthority, 6, 6) + ".", "Solana RPC") : proof("safer", "Freeze authority revoked", "No freeze authority. Accounts cannot be frozen.", "Solana RPC"));
          if (is22) {
            const ext = info.extensions || [];
            const mp = ext.find((e) => e.extension === "metadataPointer");
            const tm = ext.find((e) => e.extension === "tokenMetadata");
            if (mp) proofs.push(proof(mp.state && mp.state.authority ? "risk" : "info", "Metadata pointer", "Points to " + (mp.state && mp.state.metadataAddress === t.id ? "the mint itself" : short(mp.state && mp.state.metadataAddress, 6, 6)) + ". Pointer authority: " + (mp.state && mp.state.authority ? "live" : "none") + ".", "Solana RPC · Token-2022"));
            else proofs.push(proof("info", "Metadata pointer", "No metadata pointer on this Token-2022 mint.", "Solana RPC · Token-2022"));
            if (tm) {
              const ua = tm.state && tm.state.updateAuthority;
              if (!name && tm.state) { name = tm.state.name; sym = tm.state.symbol; }
              proofs.push(ua ? proof("risk", "Metadata update authority live", "Name, symbol, and URI can still be changed by " + short(ua, 6, 6) + ".", "Solana RPC · Token-2022") : proof("safer", "Metadata update authority revoked", "On-chain name, symbol, and URI are frozen. The file at the URI can still change if it is hosted on a normal website.", "Solana RPC · Token-2022"));
              if (tm.state && tm.state.uri) { const u = tm.state.uri; const ca = /ipfs|arweave/i.test(u); proofs.push(proof(ca ? "info" : "info", "Metadata URI host", u + (ca ? " (content-addressed storage)" : " (a website host can change the image or description)"), "Solana RPC · Token-2022")); }
            }
            const fee = ext.find((e) => e.extension === "transferFeeConfig");
            if (fee) { const bps = fee.state && fee.state.newerTransferFee ? fee.state.newerTransferFee.transferFeeBasisPoints : null; proofs.push(proof(bps ? "risk" : "info", "Transfer fee extension", bps != null ? "Transfer fee: " + (bps / 100) + "%." : "Transfer fee config present.", "Solana RPC · Token-2022")); }
            const hook = ext.find((e) => e.extension === "transferHook");
            if (hook) proofs.push(proof(hook.state && hook.state.programId ? "risk" : "info", "Transfer hook", hook.state && hook.state.programId ? "Hook program " + short(hook.state.programId, 6, 6) + " runs on transfers." : "Transfer hook extension present, no program set.", "Solana RPC · Token-2022"));
            const pd = ext.find((e) => e.extension === "permanentDelegate");
            if (pd) proofs.push(proof(pd.state && pd.state.delegate ? "risk" : "info", "Permanent delegate", pd.state && pd.state.delegate ? "Delegate " + short(pd.state.delegate, 6, 6) + " can move or burn tokens from any account." : "Extension present, no delegate set.", "Solana RPC · Token-2022"));
            const mc = ext.find((e) => e.extension === "mintCloseAuthority");
            if (mc && mc.state && mc.state.closeAuthority) proofs.push(proof("risk", "Mint close authority", "Mint can be closed by " + short(mc.state.closeAuthority, 6, 6) + ".", "Solana RPC · Token-2022"));
            if (ext.find((e) => e.extension === "nonTransferable")) proofs.push(proof("risk", "Non-transferable", "Tokens cannot be transferred.", "Solana RPC · Token-2022"));
            const pau = ext.find((e) => e.extension === "pausableConfig" || e.extension === "pausable");
            if (pau) proofs.push(proof("risk", "Pausable", "Transfers can be paused by the pause authority.", "Solana RPC · Token-2022"));
          }
        }
      } else {
        proofs.push(proof("unknown", "On-chain mint read", "Could not read the mint from Solana RPC right now.", "Solana RPC"));
      }
      if (rc) {
        rugged = Boolean(rc.rugged);
        if (!acct) {
          proofs.push(rc.mintAuthority ? proof("risk", "Mint authority live", String(rc.mintAuthority), "RugCheck") : proof("safer", "Mint authority revoked", "RugCheck reports no mint authority.", "RugCheck"));
          proofs.push(rc.freezeAuthority ? proof("risk", "Freeze authority live", String(rc.freezeAuthority), "RugCheck") : proof("safer", "Freeze authority revoked", "RugCheck reports no freeze authority.", "RugCheck"));
        }
        if (rc.tokenMeta && typeof rc.tokenMeta.mutable === "boolean" && !(acct && acct.owner === "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb")) proofs.push(rc.tokenMeta.mutable ? proof("risk", "Metadata mutable", "Metadata can still be changed.", "RugCheck") : proof("safer", "Metadata immutable", "RugCheck reports metadata as not mutable.", "RugCheck"));
        if (rc.totalHolders != null) proofs.push(proof(rc.totalHolders < 50 ? "risk" : "info", "Holders", Number(rc.totalHolders).toLocaleString() + " holders.", "RugCheck"));
        const known = rc.knownAccounts || {};
        const holders = (rc.topHolders || []).filter((h) => { const k = known[h.owner] || known[h.address]; return !(k && (k.type === "AMM" || k.type === "LOCKER")); });
        if (holders.length) {
          const top10 = holders.slice(0, 10).reduce((s, h) => s + (h.pct || 0), 0);
          proofs.push(proof(top10 > 30 ? "risk" : top10 < 20 ? "safer" : "info", "Top 10 holders", "Top 10 wallets hold about " + top10.toFixed(1) + "% (not counting AMM pools and lockers RugCheck labels).", "RugCheck"));
        }
        if (rc.creator) proofs.push(proof("info", "Creator", short(rc.creator, 6, 6) + (rc.creatorBalance != null ? " · creator balance " + (Number(rc.creatorBalance) > 0 ? "above zero" : "zero") : "") + (rc.launchpad && rc.launchpad.name ? " · launchpad " + rc.launchpad.name : ""), "RugCheck"));
        (rc.risks || []).forEach((r) => proofs.push(proof(r.level === "danger" || r.level === "warn" ? "risk" : "info", "RugCheck: " + r.name, (r.description || "") + (r.value ? " (" + r.value + ")" : ""), "RugCheck")));
        if (rc.graphInsidersDetected) proofs.push(proof("risk", "Insider networks", rc.graphInsidersDetected + " insider accounts detected in RugCheck's graph.", "RugCheck"));
      } else {
        proofs.push(proof("unknown", "RugCheck report", "RugCheck did not return a report.", "RugCheck"));
      }
    } else {
      try {
        const chain = pair ? pair.chainId : null;
        const gpChain = { ethereum: "1", bsc: "56", base: "8453", polygon: "137", arbitrum: "42161" }[chain];
        if (gpChain) {
          const gp = await getJSON("https://api.gopluslabs.io/api/v1/token_security/" + gpChain + "?contract_addresses=" + t.id);
          const g = gp && gp.result && gp.result[t.id.toLowerCase()];
          if (g) {
            proofs.push(g.is_mintable === "1" ? proof("risk", "Mintable", "Contract can mint more supply.", "GoPlus") : proof("safer", "Not mintable", "GoPlus reports the token is not mintable.", "GoPlus"));
            if (g.is_honeypot != null) proofs.push(g.is_honeypot === "1" ? proof("risk", "Honeypot flag", "GoPlus flags this as a honeypot.", "GoPlus") : proof("safer", "No honeypot flag", "GoPlus does not flag a honeypot.", "GoPlus"));
            if (g.holder_count) proofs.push(proof("info", "Holders", Number(g.holder_count).toLocaleString() + " holders.", "GoPlus"));
            if (g.buy_tax) proofs.push(proof(Number(g.buy_tax) > 0.05 ? "risk" : "info", "Buy tax", (Number(g.buy_tax) * 100).toFixed(1) + "%", "GoPlus"));
            if (g.sell_tax) proofs.push(proof(Number(g.sell_tax) > 0.05 ? "risk" : "info", "Sell tax", (Number(g.sell_tax) * 100).toFixed(1) + "%", "GoPlus"));
          }
        } else proofs.push(proof("unknown", "GoPlus", "Chain not identified for a GoPlus check.", "GoPlus"));
      } catch (e) { proofs.push(proof("unknown", "GoPlus", "GoPlus did not answer.", "GoPlus")); }
    }

    if (pair) {
      const liq = pair.liquidity && pair.liquidity.usd;
      if (liq != null) proofs.push(proof(liq < 5000 ? "risk" : liq > 50000 ? "safer" : "info", "Liquidity", usd(liq) + " in the deepest " + (pair.dexId || "") + " pool.", "DexScreener"));
      else proofs.push(proof("unknown", "Liquidity", "DexScreener does not report USD liquidity for this pair" + (pair.quoteToken ? " (quoted in " + pair.quoteToken.symbol + ")" : "") + ".", "DexScreener"));
      const tx = pair.txns && pair.txns.h24;
      if (tx) proofs.push(proof(tx.sells > tx.buys * 2 && tx.sells > 10 ? "risk" : "info", "24h buys vs sells", tx.buys + " buys, " + tx.sells + " sells.", "DexScreener"));
      if (pair.pairCreatedAt) { const days = (Date.now() - pair.pairCreatedAt) / 86400000; proofs.push(proof(days < 1 ? "risk" : "info", "Pair age", days < 1 ? Math.round(days * 24) + " hours old." : Math.round(days) + " days old.", "DexScreener")); }
      proofs.push(proof("info", "Market", "Price " + usd(pair.priceUsd) + " · market cap " + usd(pair.marketCap ?? pair.fdv, true) + " · 24h volume " + usd(pair.volume && pair.volume.h24, true) + " · 24h change " + (pair.priceChange && pair.priceChange.h24 != null ? pair.priceChange.h24 + "%" : "—"), "DexScreener"));
    } else {
      proofs.push(proof("unknown", "DexScreener pair", "No trading pair returned for this address.", "DexScreener"));
    }

    const g = guess(proofs, rugged);
    st.textContent = "";
    out.innerHTML = '<div class="panel"><div class="panelhead"><h2>' + esc(name || "Unknown token") + ' <span class="muted">' + esc(sym || "") + '</span></h2><span class="guess ' + g.cls + '">' + esc(g.label) + '</span></div><p class="mono small muted">' + esc(t.id) + '</p><p class="muted">' + esc(g.summary) + "</p>" + renderProofs(proofs) + '<div class="acts"><button type="button" class="alt smallbtn" data-copy="' + esc(t.id) + '">Copy address</button>' + (t.chain === "solana" ? '<a class="alt smallbtn" href="#scrub?ca=' + esc(t.id) + '">Scrub creator tape</a>' : "") + '<a class="alt smallbtn" href="#ityso?ca=' + esc(t.id) + '">Make a callout</a>' + (pair ? '<a class="alt smallbtn" target="_blank" rel="noopener" href="' + esc(pair.url) + '">DexScreener</a>' : "") + "</div></div><p class=\"fine\">A guess counted from the facts above only. Not a verdict, not a buy signal. NFA / DYOR.</p>";
  }
  $("scanForm").addEventListener("submit", (e) => { e.preventDefault(); runScan($("scanInput").value); });
  document.querySelectorAll("[data-scan]").forEach((b) => b.addEventListener("click", () => { $("scanInput").value = b.dataset.scan; runScan(b.dataset.scan); }));

  /* ---------- scrub ---------- */
  function bandFor(n) { return n >= 78 ? "severe" : n >= 58 ? "high" : n >= 36 ? "elevated" : "low"; }
  async function runScrub(raw) {
    const st = $("scrubStatus"), out = $("scrubOut");
    const t = parseToken(raw);
    if (!t || t.chain !== "solana") { st.textContent = "Paste a Solana pump.fun mint, wallet, or link."; out.innerHTML = ""; return; }
    st.textContent = "Scrubbing " + t.id + "…"; out.innerHTML = "";
    let mint = null, creator = null, rc = null;
    const rcTry = await getJSON("https://api.rugcheck.xyz/v1/tokens/" + t.id + "/report").catch(() => null);
    if (rcTry && rcTry.mint) { mint = t.id; rc = rcTry; creator = rc.creator || null; }
    else creator = t.id;
    let dex = null;
    if (mint) dex = await getJSON("https://api.dexscreener.com/latest/dex/tokens/" + mint).catch(() => null);
    const pair = mint ? bestPair(dex && dex.pairs, mint) : null;

    if (!mint) {
      // wallet: look through newest tokens and DexScreener profile data we can reach
      st.textContent = "";
      let created = [];
      try { const n = await getJSON("https://api.rugcheck.xyz/v1/stats/new_tokens"); created = (n || []).filter((x) => x.creator === creator); } catch (e) {}
      out.innerHTML = '<div class="panel"><h2>Wallet ' + esc(short(creator, 6, 6)) + '</h2><p class="mono small muted">' + esc(creator) + '</p><p class="muted">No RugCheck token report matched this address, so it is treated as a wallet. ' + (created.length ? "It created " + created.length + " of the newest tokens RugCheck lists: " + created.map((c) => esc(c.symbol || short(c.mint))).join(", ") + "." : "None of the newest tokens RugCheck lists were created by this wallet.") + '</p><p class="muted small">Full creator launch history needs the pump.fun API, which does not allow browser requests from this site. Open the wallet on Solscan to see its full history.</p><div class="acts"><a class="alt smallbtn" target="_blank" rel="noopener" href="https://solscan.io/account/' + esc(creator) + '">Solscan</a><a class="alt smallbtn" target="_blank" rel="noopener" href="https://pump.fun/profile/' + esc(creator) + '">pump.fun profile</a></div></div>';
      return;
    }

    const flags = [];
    flags.push({ title: "Base", pts: 12, status: "base", detail: "Every desk starts here, even with a clean file." });
    const creatorBal = rc.creatorBalance;
    if (creatorBal != null) {
      const supply = rc.token && rc.token.supply ? Number(rc.token.supply) : null;
      const share = supply ? (Number(creatorBal) / supply) * 100 : null;
      flags.push({ title: "Creator holdings", pts: share != null && share > 5 ? 10 : 0, status: share != null && share > 5 ? "flag" : "clear", detail: Number(creatorBal) > 0 ? "Creator wallet still holds tokens" + (share != null ? " (about " + share.toFixed(2) + "% of supply)" : "") + "." : "Creator wallet balance is zero." });
    } else flags.push({ title: "Creator holdings", pts: 0, status: "unknown", detail: "Creator balance not reported." });
    flags.push({ title: "Serial launcher", pts: 0, status: "unknown", detail: "Creator launch history comes from the pump.fun API, which does not allow browser requests from this site. Not counted." });
    flags.push({ title: "Dead-coin graveyard", pts: 0, status: "unknown", detail: "Needs creator launch history. Not counted." });
    flags.push({ title: "Rapid-fire mints", pts: 0, status: "unknown", detail: "Needs creator launch history. Not counted." });
    if (rc.mintAuthority) flags.push({ title: "Mint authority live", pts: 10, status: "flag", detail: "Supply can still be increased." }); else flags.push({ title: "Mint authority", pts: 0, status: "clear", detail: "Revoked." });
    if (rc.freezeAuthority) flags.push({ title: "Freeze authority live", pts: 10, status: "flag", detail: "Accounts can still be frozen." }); else flags.push({ title: "Freeze authority", pts: 0, status: "clear", detail: "Revoked." });
    if (pair && pair.txns && pair.txns.h1) { const b = pair.txns.h1.buys, s = pair.txns.h1.sells; flags.push({ title: "1h sell pressure", pts: s > b * 2 && s > 10 ? 8 : 0, status: s > b * 2 && s > 10 ? "flag" : "clear", detail: b + " buys vs " + s + " sells in the last hour." }); }
    if (rc.rugged) flags.push({ title: "Marked rugged", pts: 60, status: "flag", detail: "RugCheck marks this mint as rugged." });
    const total = Math.min(100, flags.reduce((s, f) => s + f.pts, 0));
    const band = bandFor(total);
    const meta = rc.tokenMeta || {};
    const socials = pair && pair.info && pair.info.socials ? pair.info.socials : [];
    st.textContent = "";
    out.innerHTML = '<div class="panel"><div class="panelhead"><h2>' + esc(meta.name || (pair && pair.baseToken.name) || "Token") + ' <span class="muted">' + esc(meta.symbol || "") + '</span></h2><span class="guess ' + (band === "low" ? "clean" : band === "elevated" ? "mixed" : "risk") + '">' + total + " / 100 partial · " + band + '</span></div><p class="mono small muted">' + esc(mint) + "</p>" +
      '<div class="detailgrid"><div class="kv"><div class="k">Creator</div><div class="v mono">' + esc(creator ? short(creator, 6, 6) : "—") + '</div></div><div class="kv"><div class="k">Launchpad</div><div class="v">' + esc((rc.launchpad && rc.launchpad.name) || "—") + '</div></div><div class="kv"><div class="k">Price</div><div class="v">' + usd(pair && pair.priceUsd) + '</div></div><div class="kv"><div class="k">Market cap</div><div class="v">' + usd(pair && (pair.marketCap ?? pair.fdv), true) + '</div></div><div class="kv"><div class="k">Liquidity</div><div class="v">' + usd(pair && pair.liquidity && pair.liquidity.usd, true) + '</div></div><div class="kv"><div class="k">Holders</div><div class="v">' + (rc.totalHolders != null ? Number(rc.totalHolders).toLocaleString() : "—") + "</div></div></div>" +
      '<h3 style="margin-top:16px">Creator tape</h3><p class="muted small">Creator wallet: <span class="mono">' + esc(creator || "—") + "</span>" + (socials.length ? " · socials listed on DexScreener: " + socials.map((s) => esc(s.type)).join(", ") : " · no socials listed on DexScreener") + "</p>" +
      '<ul class="proofs">' + flags.map((f) => '<li><span class="p ' + (f.status === "flag" ? "risk" : f.status === "clear" ? "safer" : "unknown") + '">' + esc(f.status) + (f.pts ? " +" + f.pts : "") + "</span><span><b>" + esc(f.title) + "</b><br>" + esc(f.detail) + "</span></li>").join("") + "</ul>" +
      '<div class="acts">' + (creator ? '<a class="alt smallbtn" target="_blank" rel="noopener" href="https://solscan.io/account/' + esc(creator) + '">Creator on Solscan</a><a class="alt smallbtn" target="_blank" rel="noopener" href="https://pump.fun/profile/' + esc(creator) + '">Creator on pump.fun</a>' : "") + '<a class="alt smallbtn" href="#scan?ca=' + esc(mint) + '">Rug scan</a><a class="alt smallbtn" href="#ityso?ca=' + esc(mint) + '">Make a callout</a><a class="alt smallbtn" target="_blank" rel="noopener" href="https://pump.fun/coin/' + esc(mint) + '">Pump.fun</a></div></div><p class="fine">Partial score: flags that need pump.fun creator history are marked unknown and add nothing. Not a verdict, not a buy signal. DYOR.</p>';
  }
  $("scrubForm").addEventListener("submit", (e) => { e.preventDefault(); runScrub($("scrubInput").value); });
  document.querySelectorAll("[data-scrub]").forEach((b) => b.addEventListener("click", () => { $("scrubInput").value = b.dataset.scrub; runScrub(b.dataset.scrub); }));
  async function loadNewTokens() {
    try {
      const n = await getJSON("https://api.rugcheck.xyz/v1/stats/new_tokens");
      const list = (n || []).slice(0, 12);
      $("newTokens").innerHTML = '<table class="tbl"><thead><tr><th>Token</th><th>Mint</th><th>Created</th><th></th></tr></thead><tbody>' + list.map((x) => '<tr><td>' + esc(x.symbol || "—") + '</td><td class="mono">' + esc(short(x.mint, 6, 6)) + "</td><td>" + (x.createAt ? new Date(x.createAt).toLocaleTimeString("en-US", { timeZone: "America/Detroit" }) + " ET" : "—") + '</td><td><a href="#scrub?ca=' + esc(x.mint) + '">Scrub</a> · <a href="#scan?ca=' + esc(x.mint) + '">Scan</a></td></tr>').join("") + "</tbody></table>";
      $("newStatus").textContent = "Source: RugCheck";
    } catch (e) { $("newTokens").textContent = "Newest token list unavailable right now."; }
  }

  /* ---------- quick form ---------- */
  $("quickForm").addEventListener("submit", (e) => { e.preventDefault(); const t = parseToken($("quickCA").value); if (t) location.hash = "#scan?ca=" + t.id; });
  document.querySelectorAll("[data-quick]").forEach((b) => b.addEventListener("click", () => { const t = parseToken($("quickCA").value); if (t) location.hash = "#" + b.dataset.quick + "?ca=" + t.id; }));
  document.querySelectorAll("[data-fill]").forEach((b) => b.addEventListener("click", () => { $("quickCA").value = b.dataset.fill; }));


  /* ---------- sign in: public Solana address only, saved in this browser ---------- */
  const SIGN_KEY = "skrillacoin.signin.v1";
  const B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
  function b58decode(s) {
    let bytes = [0];
    for (const ch of s) {
      const v = B58.indexOf(ch);
      if (v < 0) return null;
      let carry = v;
      for (let i = 0; i < bytes.length; i++) { carry += bytes[i] * 58; bytes[i] = carry & 255; carry >>= 8; }
      while (carry) { bytes.push(carry & 255); carry >>= 8; }
    }
    let zeros = 0;
    for (const ch of s) { if (ch === "1") zeros++; else break; }
    return new Uint8Array(zeros + bytes.filter((b, i) => !(i === bytes.length - 1 && b === 0 && bytes.length === 1)).length ? zeros + (bytes.length === 1 && bytes[0] === 0 ? 0 : bytes.length) : zeros);
  }
  function b58len(s) {
    const d = b58decode(s);
    return d ? d.length : -1;
  }
  function isPublicKey(s) { return SOL_RE.test(s) && b58len(s) === 32; }

  function loadSignin() {
    try {
      const raw = localStorage.getItem(SIGN_KEY);
      if (!raw) return null;
      const o = JSON.parse(raw);
      if (o && typeof o.address === "string" && isPublicKey(o.address)) return { address: o.address, via: o.via === "wallet" ? "wallet" : "paste", wallet: typeof o.wallet === "string" ? o.wallet.slice(0, 40) : "" };
    } catch (e) { /* ignore */ }
    return null;
  }
  function saveSignin(rec) {
    try { localStorage.setItem(SIGN_KEY, JSON.stringify(rec)); } catch (e) { /* private mode */ }
  }
  function clearSignin() {
    try { localStorage.removeItem(SIGN_KEY); } catch (e) { /* ignore */ }
  }

  function looksLikeSecret(raw) {
    const t = String(raw || "").trim();
    const words = t.split(/\s+/).filter(Boolean);
    if (words.length >= 8) return "phrase";
    if (/^\[\s*\d+(\s*,\s*\d+){20,}\s*\]$/.test(t)) return "key";
    const compact = t.replace(/\s+/g, "");
    if (/^[1-9A-HJ-NP-Za-km-z]{64,}$/.test(compact) && b58len(compact) >= 64) return "key";
    if (/^(0x)?[0-9a-fA-F]{64,}$/.test(compact)) return "key";
    return "";
  }

  function parsePublicAddress(raw) {
    let t = String(raw || "").trim();
    if (!t) return { error: "Paste a public Solana wallet address or a Pump.fun profile link." };
    const secret = looksLikeSecret(t);
    if (secret === "phrase") return { error: "That looks like a recovery phrase. Do not paste it here. Use only a public wallet address." };
    if (secret === "key") return { error: "That looks like a private key. Do not paste it here. Use only a public wallet address." };
    try {
      const u = new URL(t.includes("://") ? t : (t.startsWith("pump.fun/") || t.startsWith("www.pump.fun/") ? "https://" + t : t));
      const host = u.hostname.replace(/^www\./, "");
      if (host === "pump.fun" || host.endsWith(".pump.fun")) {
        const parts = u.pathname.split("/").filter(Boolean).map((p) => { try { return decodeURIComponent(p); } catch (e) { return p; } });
        const idx = parts.findIndex((p) => p === "profile");
        const cand = idx >= 0 ? parts[idx + 1] : "";
        if (cand && isPublicKey(cand)) return { address: cand, via: "paste" };
        if (cand) return { error: "That Pump.fun profile link does not contain a public wallet address. Paste the profile link that ends in the wallet address, or paste the address itself." };
        return { error: "That Pump.fun link is not a profile address. Paste a pump.fun/profile link or a public wallet address." };
      }
      if (host === "solscan.io") {
        const parts = u.pathname.split("/").filter(Boolean);
        const cand = parts[parts.length - 1] || "";
        if (isPublicKey(cand)) return { address: cand, via: "paste" };
      }
    } catch (e) { /* not a url */ }
    if (isPublicKey(t)) return { address: t, via: "paste" };
    if (SOL_RE.test(t)) return { error: "That is not a valid Solana public address." };
    return { error: "Could not read a public Solana address from that. Paste a public wallet address or a pump.fun/profile link." };
  }

  function injectedWallets() {
    const found = [];
    const seen = new Set();
    const add = (name, provider) => {
      if (!provider || typeof provider.connect !== "function" || seen.has(provider)) return;
      seen.add(provider);
      found.push({ name, provider });
    };
    const w = window;
    if (w.phantom && w.phantom.solana) add("Phantom", w.phantom.solana);
    if (w.solflare) add("Solflare", w.solflare);
    if (w.backpack) add("Backpack", w.backpack);
    if (w.solana) {
      const n = w.solana.isPhantom ? "Phantom" : w.solana.isSolflare ? "Solflare" : w.solana.isBackpack ? "Backpack" : "Solana wallet";
      add(n, w.solana);
    }
    return found;
  }

  function pubkeyOf(res, provider) {
    const pk = (res && res.publicKey) || (provider && provider.publicKey);
    if (!pk) return "";
    const s = typeof pk === "string" ? pk : (typeof pk.toString === "function" ? pk.toString() : "");
    return isPublicKey(s) ? s : "";
  }

  function walletLinks(addr) {
    return '<div class="acts">' +
      '<button type="button" class="alt smallbtn" data-copy="' + esc(addr) + '">Copy address</button>' +
      '<a class="alt smallbtn" target="_blank" rel="noopener" href="https://solscan.io/account/' + esc(addr) + '">Solscan</a>' +
      '<a class="alt smallbtn" target="_blank" rel="noopener" href="https://pump.fun/profile/' + esc(addr) + '">Pump.fun profile</a>' +
      '<a class="alt smallbtn" href="#scrub?ca=' + esc(addr) + '">Scrub this wallet</a>' +
      '<button type="button" class="alt smallbtn" id="signOutBtn">Sign out</button>' +
      "</div>";
  }

  function renderHeaderSignin() {
    const rec = loadSignin();
    const btn = $("headerSignin");
    if (!btn) return;
    if (rec) {
      btn.textContent = short(rec.address, 4, 4);
      btn.classList.add("on");
      btn.setAttribute("aria-label", "Signed in as " + rec.address + ". Open sign in");
    } else {
      btn.textContent = "Sign in";
      btn.classList.remove("on");
      btn.setAttribute("aria-label", "Sign in");
    }
    const tile = $("signinTile");
    if (tile) tile.querySelector("span").textContent = rec ? "Signed in · " + short(rec.address, 4, 4) : "Connect your Pump.fun / Solana wallet";
  }

  function renderDeskWallet() {
    const box = $("deskWallet");
    if (!box) return;
    const rec = loadSignin();
    if (!rec) {
      box.innerHTML = '<div class="who"><b>Sign in to get your Pump wallet on this desk</b><span class="muted small">Connect a Solana wallet or paste a public address. Saved in this browser only.</span></div><a class="signinbtn" href="#signin">Sign in</a>';
      return;
    }
    box.innerHTML = '<div class="who"><b>Signed in on this desk</b><span class="addr">' + esc(rec.address) + '</span><span class="muted small">Public address saved in this browser. Not a Pump.fun account login.</span></div><div class="acts"><a class="alt smallbtn" href="#signin">View sign in</a><button type="button" class="alt smallbtn" data-signout>Sign out</button></div>';
  }

  function renderSignin() {
    const out = $("signinOut");
    const choices = $("signinChoices");
    if (!out) return;
    const rec = loadSignin();
    if (rec) {
      const how = rec.via === "wallet" ? "Connected with " + (rec.wallet || "a Solana wallet") : "Pasted public address";
      out.innerHTML = '<p class="kicker">Signed in</p><h2>Your wallet on this desk</h2><p class="addrbig">' + esc(rec.address) + '</p><p class="muted small">' + esc(how) + '. This is a public-address connection saved in this browser. It does not log into Pump.fun\'s own account. The I Told You So beta stays closed unless this is a connected wallet that signs a message and currently holds more than $5 of Fight Music $FM.</p>' + walletLinks(rec.address);
      if (choices) choices.hidden = true;
    } else {
      out.innerHTML = '<p class="kicker">Not signed in</p><h2>No wallet on this desk yet</h2><p class="muted small">Connect an injected Solana wallet such as Phantom or Solflare, or paste a public address below. Only the public address is kept, and only in this browser.</p>';
      if (choices) choices.hidden = false;
      renderWalletButtons();
    }
    renderHeaderSignin();
    renderDeskWallet();
  }

  function renderWalletButtons() {
    const box = $("walletBtns");
    const note = $("walletDetect");
    if (!box) return;
    const list = injectedWallets();
    if (!list.length) {
      box.innerHTML = "";
      if (note) note.textContent = "No Solana wallet extension was found in this browser. Paste a public address or a Pump.fun profile link below.";
      return;
    }
    if (note) note.textContent = "Found in this browser. Connecting shares only the public address.";
    box.innerHTML = list.map((w, i) => '<button type="button" data-wallet="' + i + '">Connect ' + esc(w.name) + "</button>").join("");
    box.querySelectorAll("[data-wallet]").forEach((b) => b.addEventListener("click", () => connectWallet(list[Number(b.dataset.wallet)])));
  }

  async function connectWallet(entry) {
    const msg = $("walletMsg");
    if (msg) { msg.textContent = "Waiting for " + entry.name + "…"; msg.classList.remove("errmsg"); }
    try {
      const res = await entry.provider.connect();
      const addr = pubkeyOf(res, entry.provider);
      if (!addr) throw new Error("no public address");
      saveSignin({ address: addr, via: "wallet", wallet: entry.name });
      connectedProviders[addr] = entry;
      try { SkrillaGate.clearProof(); } catch (e) {}
      if (msg) msg.textContent = "";
      renderSignin();
      refreshHolder();
      toast("Signed in");
    } catch (e) {
      if (msg) { msg.textContent = "Wallet connection was cancelled or did not return a public address. You can paste a public address instead."; msg.classList.add("errmsg"); }
    }
  }

  function signOut() {
    const rec = loadSignin();
    clearSignin();
    if (rec && rec.via === "wallet") {
      injectedWallets().forEach((w) => { try { if (typeof w.provider.disconnect === "function") w.provider.disconnect(); } catch (e) { /* ignore */ } });
    }
    const paste = $("pasteInput");
    if (paste) paste.value = "";
    try { SkrillaGate.clearProof(); } catch (e) {}
    renderSignin();
    refreshHolder();
    toast("Signed out");
  }

  document.addEventListener("click", (e) => {
    if (e.target.closest("#signOutBtn, [data-signout]")) signOut();
  });
  const pasteForm = $("pasteForm");
  if (pasteForm) pasteForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const msg = $("pasteMsg");
    const parsed = parsePublicAddress($("pasteInput").value);
    if (parsed.error) {
      if (msg) { msg.textContent = parsed.error; msg.classList.add("errmsg"); }
      return;
    }
    saveSignin({ address: parsed.address, via: "paste", wallet: "" });
    try { SkrillaGate.clearProof(); } catch (e) {}
    $("pasteInput").value = "";
    if (msg) { msg.textContent = ""; msg.classList.remove("errmsg"); }
    renderSignin();
    refreshHolder();
    toast("Signed in");
  });
  window.addEventListener("storage", (e) => { if (e.key === SIGN_KEY) renderSignin(); });
  renderSignin();


  /* ---------- $FM holder check for the I Told You So beta ---------- */
  let holderSeq = 0;
  let lastGate = null;
  const connectedProviders = {};

  function fmtAmt(n) {
    if (n == null || !Number.isFinite(Number(n))) return "—";
    return Number(n).toLocaleString("en-US", { maximumFractionDigits: 6 });
  }
  function fmtUsd(n) {
    if (n == null || !Number.isFinite(Number(n))) return "—";
    return "$" + Number(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 4 });
  }
  function fmtPx(n) {
    if (n == null || !Number.isFinite(Number(n))) return "missing";
    return Number(n).toPrecision(6);
  }

  function holderHtml(gate) {
    if (!gate || !gate.signedIn) return '<p class="muted small">Sign in to check a wallet.</p>';
    const h = gate.holder || {};
    const proven = gate.proven ? "Yes, the connected wallet signed the message." : (gate.via === "paste" ? "No. A pasted address does not prove ownership." : "No. The wallet has not signed the message.");
    const beta = gate.eligible ? "Open" : "Closed";
    let signBtn = "";
    if (gate.via === "wallet" && !gate.proven) {
      signBtn = '<div class="acts"><button type="button" id="proveBtn">Sign message to prove this wallet</button></div><p class="fine" id="proveMsg" role="status">The signature is not a transaction and does not move funds.</p>';
    }
    return '<div class="metrics">' +
      '<div class="metric"><small>Wallet</small><strong class="mono">' + esc(gate.address) + '</strong></div>' +
      '<div class="metric"><small>$FM balance</small><strong>' + esc(h.balanceError ? "unavailable" : fmtAmt(h.amount)) + '</strong></div>' +
      '<div class="metric"><small>$FM price in TA</small><strong>' + esc(fmtPx(h.fmInTa)) + '</strong></div>' +
      '<div class="metric"><small>TA price in USD</small><strong>' + esc(h.taUsd == null ? "missing" : "$" + fmtPx(h.taUsd)) + '</strong></div>' +
      '<div class="metric"><small>Current $FM value</small><strong>' + esc(h.usd == null ? "not valued" : fmtUsd(h.usd)) + '</strong></div>' +
      '<div class="metric"><small>Ownership proven</small><strong>' + esc(gate.proven ? "Yes" : "No") + '</strong></div>' +
      '<div class="metric"><small>Beta</small><strong>' + beta + '</strong></div>' +
      '</div>' +
      '<p class="small" style="margin-top:12px">' + esc(proven) + '</p>' +
      '<p class="small ' + (gate.eligible ? "up" : "") + '">' + esc(gate.reason) + '</p>' +
      '<p class="fine">USD value = $FM amount × $FM price in TA × TA price in USD. Eligible only when that current value is more than $5. If either price is missing, the wallet is not treated as eligible. This browser check is not a secure paywall.</p>' +
      signBtn +
      '<div class="acts"><a class="alt smallbtn" href="#beta">Open the beta</a><button type="button" class="alt smallbtn" id="recheckBtn">Check again</button></div>';
  }

  function renderBeta(gate) {
    const box = $("betaGate");
    const wrap = $("betaFrameWrap");
    const frame = $("betaFrame");
    if (!box) return;
    if (!gate) { box.textContent = "Checking holder status…"; if (wrap) wrap.hidden = true; return; }
    box.innerHTML = holderHtml(gate);
    if (gate.eligible) {
      if (wrap) wrap.hidden = false;
      if (frame && frame.dataset.loaded !== "1") { frame.src = "ityso-beta/index.html"; frame.dataset.loaded = "1"; }
    } else {
      if (wrap) wrap.hidden = true;
      if (frame) { frame.src = "about:blank"; frame.dataset.loaded = ""; }
    }
  }

  async function refreshHolder() {
    const seq = ++holderSeq;
    const out = $("holderOut");
    if (out) out.textContent = "Checking the current $FM holding…";
    if ($("betaGate") && parseHash().view === "beta") $("betaGate").textContent = "Checking holder status…";
    let gate;
    try {
      gate = window.SkrillaGate ? await SkrillaGate.evaluate() : { signedIn: false, eligible: false, reason: "Holder check failed to load." };
    } catch (e) {
      gate = { signedIn: !!loadSignin(), eligible: false, reason: "The holder check failed. The beta stays closed.", holder: {} };
    }
    if (seq !== holderSeq) return;
    lastGate = gate;
    if (out) out.innerHTML = holderHtml(gate);
    renderBeta(gate);
    const note = $("paidNoteText");
    if (note) {
      note.textContent = gate.eligible
        ? "The beta is open for this signed wallet. The free callout tool below stays open to everyone. No payment is taken."
        : "The free callout tool below stays open to everyone. The beta is for a connected wallet that signs a message and currently holds more than $5 of Fight Music $FM. No payment is taken.";
    }
  }

  function providerFor(rec) {
    if (!rec) return null;
    if (connectedProviders[rec.address]) return connectedProviders[rec.address];
    const list = injectedWallets();
    const named = list.find((w) => w.name === rec.wallet);
    return (named || list[0] || null);
  }

  async function proveWallet() {
    const rec = loadSignin();
    const msg = $("proveMsg");
    if (!rec || rec.via !== "wallet") return;
    const entry = providerFor(rec);
    if (!entry || typeof entry.provider.signMessage !== "function") {
      if (msg) { msg.textContent = "This wallet cannot sign a message here. The beta stays closed."; msg.classList.add("errmsg"); }
      return;
    }
    const live = pubkeyOf(null, entry.provider);
    if (live && live !== rec.address) {
      if (msg) { msg.textContent = "The connected wallet does not match the signed-in address. The beta stays closed."; msg.classList.add("errmsg"); }
      return;
    }
    try {
      if (msg) { msg.textContent = "Waiting for the wallet to sign…"; msg.classList.remove("errmsg"); }
      const text = SkrillaGate.proofMessage(rec.address);
      const encoded = new TextEncoder().encode(text);
      let signed;
      try { signed = await entry.provider.signMessage(encoded, "utf8"); }
      catch (e) { signed = await entry.provider.signMessage(encoded); }
      const bytes = SkrillaGate.signatureBytes(signed);
      if (!bytes) throw new Error("no signature");
      const ok = await SkrillaGate.verifySignature(rec.address, text, bytes);
      if (!ok) throw new Error("bad signature");
      SkrillaGate.saveProof({ address: rec.address, message: text, signature: SkrillaGate.b64(bytes) });
      toast("Wallet signature verified");
      refreshHolder();
    } catch (e) {
      const again = $("proveMsg");
      if (again) { again.textContent = "The message was not signed, or the signature did not match this wallet. The beta stays closed."; again.classList.add("errmsg"); }
    }
  }

  document.addEventListener("click", (e) => {
    if (e.target.closest("#proveBtn")) proveWallet();
    if (e.target.closest("#recheckBtn")) refreshHolder();
  });

  /* ---------- boot ---------- */
  route();
  refreshHolder();
  loadMarkets();
  loadMemes();
  loadNews();
  setInterval(() => { loadMarkets(); loadMemes(); }, 45000);
})();
