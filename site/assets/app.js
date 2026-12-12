/* Nikki's MacBook Finder — zero build step, ES module, mobile-first iPhone experience */
import {
  CATEGORIES,
  DEFAULT_WEIGHTS,
  createScoring,
  bestRetailerOffer,
  appleOffer,
} from './scoring.mjs';

const CFG = window.SITE_CONFIG || {};
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (n) => (n == null ? '—' : '$' + Math.round(n).toLocaleString('en-US'));
const money2 = (n) =>
  n == null ? '—' : '$' + Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const moneyClean = (n) => {
  if (n == null) return '—';
  const r = Math.round(n * 100) / 100;
  return Number.isInteger(r) ? money(r) : money2(r);
};
const storageLabel = (gb) => (gb >= 1000 ? `${Math.round(gb / 1000)}TB` : `${gb}GB`);

const store = {
  get(k, d) {
    try {
      const v = localStorage.getItem('nmf:' + k);
      return v == null ? d : JSON.parse(v);
    } catch {
      return d;
    }
  },
  set(k, v) {
    try {
      localStorage.setItem('nmf:' + k, JSON.stringify(v));
    } catch {
      /* ignore */
    }
  },
};

const CATS = [
  { key: 'video', label: 'Video editing' },
  { key: 'everyday', label: 'Office & ease' },
  { key: 'memory', label: 'RAM & SSD' },
  { key: 'display', label: 'Screen' },
  { key: 'portability', label: 'Portability' },
  { key: 'value', label: 'Deal value' },
];

const SHORT = {
  fit: 'Overall fit',
  video: 'Video edits',
  everyday: 'Office & ease',
  memory: 'RAM & SSD',
  display: 'Screen',
  portability: 'Portability',
  value: 'Deal value',
};

const PRESETS = [
  { id: 'balanced', label: 'Hunting + Office', w: { video: 25, everyday: 20, memory: 18, display: 10, portability: 7, value: 20 } },
  { id: 'value', label: 'Best Deal vs Apple', w: { video: 20, everyday: 15, memory: 15, display: 5, portability: 10, value: 35 } },
  { id: 'editor', label: 'Heavy Video Edits', w: { video: 40, everyday: 10, memory: 25, display: 15, portability: 0, value: 10 } },
  { id: 'comfort', label: 'Big Screen & Comfort', w: { video: 20, everyday: 25, memory: 15, display: 25, portability: 5, value: 10 } },
  { id: 'portable', label: 'Light & All-Day', w: { video: 15, everyday: 20, memory: 15, display: 10, portability: 30, value: 10 } },
];

const MUSTS = [
  { id: 'stock', label: 'In stock right now', test: (m) => isAvailable(m) },
  { id: 'proChipOrM6', label: 'M6, M5 Pro, or M5 Max chip (beyond base M5)', test: (m) => ['M6', 'M5 Pro', 'M5 Max'].includes(m.chip_family) },
  { id: 'sdxc', label: 'Built-in SD card slot (trail/hunting cams)', test: (m) => !!(m.ports && m.ports.sdxc) },
  { id: 'cooling', label: 'Active fan cooling (sustained 4K exports)', test: (m) => !!m.active_cooling },
  { id: 'bigScreen', label: '15" or 16" larger display', test: (m) => (m.display?.size || 0) >= 15 },
  { id: 'xdr', label: '120Hz XDR / PROLED display', test: (m) => (m.display?.hz || 60) >= 120 },
  { id: 'discountOnly', label: 'Discounted below Apple MSRP', test: (m) => (m.savings_vs_apple || 0) >= 50 },
];

const TIERS = [
  { id: 'entry', label: 'Under $1,300', min: 0, max: 1299.99 },
  { id: 'mid', label: '$1,300 – $1,849', min: 1300, max: 1849.99 },
  { id: 'sweet', label: '$1,850 – $2,499', min: 1850, max: 2499.99 },
  { id: 'pro', label: '$2,500 and up', min: 2500, max: 1e9 },
];

const DEFAULT_PREFS = {
  preset: 'balanced',
  budget: 2400,
  minRam: 16,
  minSsd: 512,
  weights: { ...DEFAULT_WEIGHTS },
  musts: { stock: true, proChipOrM6: false, sdxc: false, cooling: false, bigScreen: false, xdr: false, discountOnly: false },
  quickFilter: 'all',
};

const savedPrefs = store.get('prefs', {});
const state = {
  prefs: {
    ...DEFAULT_PREFS,
    ...savedPrefs,
    weights: { ...DEFAULT_PREFS.weights, ...(savedPrefs.weights || {}) },
    musts: { ...DEFAULT_PREFS.musts, ...(savedPrefs.musts || {}) },
  },
  compare: store.get('compare', { a: null, b: null }),
  browse: { sort: 'fit', dir: -1, q: '', lineup: '', chip: '', minRam: '', minSsd: '', size: '', retailer: '', onSaleOnly: false },
  yAxis: 'fit',
};

let DATA = null;
let REF = null;
let M = [];
let BYID = {};
let scoring = null;

const isAvailable = (m) => bestRetailerOffer(m).in_stock !== false;
const passesMusts = (m) => {
  if (state.prefs.minRam && (m.ram_gb || 0) < state.prefs.minRam) return false;
  if (state.prefs.minSsd && (m.storage_gb || 0) < state.prefs.minSsd) return false;
  return MUSTS.every((rule) => !state.prefs.musts[rule.id] || rule.test(m));
};
const inBudget = (m) => m.price != null && m.price <= state.prefs.budget;

const QUICK_PILLS = [
  { id: 'all', label: 'All matches', fn: () => true },
  { id: 'ram24', label: '24GB+ RAM', fn: (m) => (m.ram_gb || 0) >= 24 },
  { id: 'ssd1tb', label: '1TB+ SSD', fn: (m) => (m.storage_gb || 0) >= 1000 },
  { id: 'sd', label: 'SD Card Slot', fn: (m) => !!(m.ports && m.ports.sdxc) },
  { id: 'under1500', label: 'Under $1,500', fn: (m) => m.price <= 1500 },
  { id: 'under2000', label: 'Under $2,000', fn: (m) => m.price <= 2000 },
  { id: 'bigsave', label: '$250+ off Apple', fn: (m) => (m.savings_vs_apple || 0) >= 250 },
];

const CHIP_COLORS = {
  'M5 Max': '#881337',
  'M5 Pro': '#c4366f',
  'M6': '#2d6f85',
  'M5': '#d97706',
  'M4': '#64748b',
  'A18 Pro': '#9a8c94',
};

function fmtDate(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  return isNaN(d) ? iso : d.toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
}

function ago(iso) {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (!isFinite(s)) return '';
  if (s < 90) return 'just now';
  if (s < 5400) return `${Math.round(s / 60)}m ago`;
  if (s < 129600) return `${Math.round(s / 3600)}h ago`;
  return `${Math.round(s / 86400)}d ago`;
}

function configLine(m) {
  return [m.chip_key, `${m.ram_gb}GB RAM`, `${storageLabel(m.storage_gb)} SSD`, m.best_color].filter(Boolean).join(' · ');
}

function screenLine(m) {
  const d = m.display || {};
  return [d.size ? `${d.size}"` : '', d.panel || '', d.hz ? `${d.hz}Hz` : ''].filter(Boolean).join(' ');
}

function buildWhy(m) {
  const out = [];
  if (m.savings_vs_apple >= 200) {
    out.push(`Saves ${money(m.savings_vs_apple)} vs Apple Store (${Math.round(m.savings_pct)}% off)`);
  }
  if (m.ports?.sdxc) out.push('Built-in SD card slot for hunting cameras');
  if (m.ram_gb >= 24 && m.storage_gb >= 1000) out.push(`${m.ram_gb}GB RAM + ${storageLabel(m.storage_gb)} SSD for smooth 4K timelines`);
  else if (m.ram_gb >= 24) out.push(`${m.ram_gb}GB unified memory headroom`);
  else if (m.storage_gb >= 1000) out.push(`Roomy ${storageLabel(m.storage_gb)} SSD for raw video files`);
  if (m.chip_family === 'M6') out.push('Fastest single-core 2nm M6 chip for snappy Office & macOS');
  else if (m.chip_family === 'M5 Pro') out.push('307GB/s memory bandwidth + dual-fan active cooling');
  else if (m.chip_family === 'M5 Max') out.push('Dual video encode engines for ultra-fast exports');
  if (m.weight_lb && m.weight_lb <= 3.3) out.push(`Ultra-light ${m.weight_lb} lb`);
  return out.slice(0, 3);
}

function scoreBars(m, keys = ['video', 'everyday', 'memory', 'value']) {
  return `<div class="mini-scores">${keys
    .map((k) => {
      const v = k === 'fit' ? m.fit : m.s[k];
      const cls = k === 'value' ? 'deal' : k === 'portability' || k === 'everyday' ? 'cool' : k === 'fit' ? 'ink' : '';
      return `<div class="mscore"><span>${esc(SHORT[k] || k)}</span><div class="bar ${cls}"><span style="width:${v.toFixed(0)}%"></span></div><b>${v.toFixed(0)}</b></div>`;
    })
    .join('')}</div>`;
}

function priceBlock(m, compact = false) {
  const best = bestRetailerOffer(m);
  const save = m.savings_vs_apple || 0;
  const savePct = Math.round(m.savings_pct || 0);
  const nonAppleCount = (m.offers || []).filter((o) => o.retailer !== 'apple' && o.price != null).length;
  const appleOnly = best.retailer === 'apple';
  return `<div class="price-box">
    <div class="price-row">
      <span class="price ${compact ? 'sm' : ''}">${moneyClean(m.price)}</span>
      ${save >= 10 ? `<span class="apple-msrp" title="Apple.com MSRP">Apple ${money(m.apple_msrp)}</span><span class="save-pill">Save ${money(save)} (${savePct}%)</span>` : `<span class="chip">At Apple MSRP</span>`}
    </div>
    <div class="price-meta">
      <span>Best at <b>${esc(best.retailer_name || 'Apple Store')}</b>${best.coupon_note ? ` · ${esc(best.coupon_note)}` : ''}</span>
      <span>${appleOnly ? 'Apple benchmark' : `${nonAppleCount} store${nonAppleCount === 1 ? '' : 's'} tracked`}</span>
    </div>
  </div>`;
}

function cmpToggle(m) {
  const a = state.compare.a === m.id;
  const b = state.compare.b === m.id;
  return `<span class="cmp-toggle" role="group" aria-label="Compare slot">
    <button type="button" data-cmp="a" data-id="${esc(m.id)}" class="${a ? 'is-on' : ''}" aria-pressed="${a}" title="Compare as A">A</button>
    <button type="button" data-cmp="b" data-id="${esc(m.id)}" class="${b ? 'is-on' : ''}" aria-pressed="${b}" title="Compare as B">B</button>
  </span>`;
}

function mcard(m, opts = {}) {
  const best = bestRetailerOffer(m);
  const why = opts.why ?? buildWhy(m);
  return `<article class="lcard ${opts.cls || ''}">
    <div class="lcard-head">
      <div>
        ${opts.rank ? `<div class="rank-badge">#${opts.rank} Pick · Fit ${m.fit.toFixed(0)}/100${m.editorial_badge ? ` · ${esc(m.editorial_badge)}` : ''}</div>` : ''}
        ${opts.tierLabel ? `<div class="tier-label">${esc(opts.tierLabel)}</div>` : ''}
        <button class="lcard-title" type="button" data-open="${esc(m.id)}">${esc(m.name)}</button>
        <div class="lcard-config">${esc(configLine(m))}</div>
      </div>
    </div>
    ${priceBlock(m)}
    <div class="chips">
      <span class="chip">${esc(screenLine(m))}</span>
      <span class="chip">${m.weight_lb} lb</span>
      <span class="chip">${m.battery_video_h}h battery</span>
      ${m.ports?.sdxc ? '<span class="chip accent">SD Card Slot</span>' : ''}
      ${m.active_cooling ? '<span class="chip cool">Active Fan</span>' : '<span class="chip">Silent Fanless</span>'}
      ${m.display?.touch ? '<span class="chip deal">Touchscreen</span>' : ''}
    </div>
    ${why.length ? `<div class="why">${why.map(esc).join(' · ')}</div>` : ''}
    ${scoreBars(m, opts.scoreKeys || ['video', 'everyday', 'memory', 'value'])}
    <div class="lcard-foot">
      <button class="btn btn-sm" type="button" data-open="${esc(m.id)}">Specs &amp; Stores</button>
      ${cmpToggle(m)}
      <a class="btn btn-sm btn-accent buy-btn" href="${esc(best.url)}" target="_blank" rel="noopener">${esc(best.retailer_name || 'Shop')} ↗</a>
    </div>
  </article>`;
}

// ------------------------------------------------------------------ HERO & PREFS
function renderHero() {
  const topSavings = [...M].sort((a, b) => b.savings_vs_apple - a.savings_vs_apple)[0];
  const recommended = [...M]
    .filter((m) => m.ram_gb >= 24 && m.storage_gb >= 1000 && m.price <= 2300)
    .sort((a, b) => b.fit - a.fit)[0] || [...M].sort((a, b) => b.fit - a.fit)[0];
  const discountedCount = M.filter((m) => m.savings_vs_apple >= 50).length;

  $('#hero-summary').innerHTML = `
    <div class="hero-copy">
      <span class="hero-kicker">Holiday 2026 Gift Guide for Nikki</span>
      <h2>Skip Apple.com — save up to ${money(topSavings?.savings_vs_apple || 0)} on a brand-new MacBook</h2>
      <p>Tailored for effortless Microsoft Office use plus 4K hunting video editing. Our #1 sweet-spot pick right now is the <b>${esc(recommended?.name)} (${recommended?.ram_gb}GB / ${storageLabel(recommended?.storage_gb || 0)})</b> at <b>${moneyClean(recommended?.price)}</b> (${money(recommended?.savings_vs_apple)} below Apple).</p>
    </div>
    <div class="hero-metrics">
      <div class="hmetric"><b class="good">Up to ${money(topSavings?.savings_vs_apple || 0)}</b><span>Max off Apple MSRP</span></div>
      <div class="hmetric"><b>${discountedCount}/${M.length}</b><span>Configs below Apple</span></div>
      <div class="hmetric"><b>${DATA.retailers_tracked?.length || 5}</b><span>Major stores checked</span></div>
    </div>`;
}

function renderPrefs() {
  const p = state.prefs;
  $('#presets').innerHTML = PRESETS.map(
    (pr) => `<button type="button" class="preset ${p.preset === pr.id ? 'is-on' : ''}" data-preset="${pr.id}">${esc(pr.label)}</button>`
  ).join('');
  $('#budget-max').value = p.budget;
  $('#budget-out').textContent = money(p.budget);
  $('#pref-ram').value = String(p.minRam || 0);
  $('#pref-ssd').value = String(p.minSsd || 0);
  $('#musts').innerHTML =
    '<legend>Must-haves</legend>' +
    MUSTS.map(
      (m) =>
        `<label class="must-row"><input type="checkbox" id="m-${m.id}" data-must="${m.id}" ${p.musts[m.id] ? 'checked' : ''}> ${esc(m.label)}</label>`
    ).join('');
  $('#weights').innerHTML =
    '<legend class="skip">Priority weights</legend>' +
    CATS.map(
      (c) =>
        `<div class="weight-row"><label for="w-${c.key}">${esc(c.label)}</label><input type="range" id="w-${c.key}" min="0" max="50" step="5" value="${p.weights[c.key]}" data-weight="${c.key}"><output for="w-${c.key}">${p.weights[c.key]}</output></div>`
    ).join('');

  const activeMusts = MUSTS.filter((x) => p.musts[x.id]).length;
  $('#prefs-mini-summary').textContent = `Up to ${money(p.budget)} · ${p.minRam ? `${p.minRam}GB+ RAM` : 'Any RAM'} · ${p.minSsd ? `${storageLabel(p.minSsd)}+ SSD` : 'Any SSD'}${activeMusts ? ` · ${activeMusts} filter${activeMusts > 1 ? 's' : ''}` : ''}`;
}

function renderPicks() {
  renderHero();
  const qf = QUICK_PILLS.find((q) => q.id === state.prefs.quickFilter) || QUICK_PILLS[0];
  $('#picks-quick-pills').innerHTML = QUICK_PILLS.map(
    (q) => `<button type="button" class="qpill ${qf.id === q.id ? 'is-on' : ''}" data-qpill="${q.id}">${esc(q.label)}</button>`
  ).join('');

  const pool = M.filter((m) => m.price != null && passesMusts(m));
  const within = pool.filter((m) => inBudget(m) && qf.fn(m)).sort((a, b) => b.fit - a.fit);
  const top = within.slice(0, 3);

  $('#picks-sub').textContent = `${within.length} of ${M.length} brand-new MacBook configurations match your budget (${money(state.prefs.budget)}) and filters. Ranked by fit for everyday Office comfort + hunting video editing.`;

  $('#top-picks').innerHTML = top.length
    ? top.map((m, i) => mcard(m, { rank: i + 1, cls: i === 0 ? 'rank-1' : '' })).join('')
    : '<p class="empty">No MacBooks match these exact filters. Try tapping "All matches", raising the budget, or tapping "Show all configs".</p>';

  $('#more-picks').innerHTML =
    within.length > 3
      ? `<details><summary>Show all ${within.length} matching configurations (${within.length - 3} more)</summary><div class="tier-grid">${within
          .slice(3)
          .map((m, i) => mcard(m, { rank: i + 4 }))
          .join('')}</div></details>`
      : '';

  $('#tier-grid').innerHTML = TIERS.map((t) => {
    const inTier = pool.filter((m) => m.price >= t.min && m.price <= t.max);
    if (!inTier.length) {
      return `<div class="lcard"><div class="tier-label">${esc(t.label)}</div><p class="empty">No configurations match your must-haves in this range.</p></div>`;
    }
    const best = [...inTier].sort((a, b) => b.fit - a.fit)[0];
    const biggestDeal = [...inTier].sort((a, b) => b.savings_vs_apple - a.savings_vs_apple)[0];
    const extra =
      biggestDeal.id !== best.id && biggestDeal.savings_vs_apple >= 100
        ? `<div class="cell-sub">Biggest discount here: <button class="lcard-title" style="font-size:0.84rem" type="button" data-open="${esc(biggestDeal.id)}">${esc(biggestDeal.name)} (${biggestDeal.ram_gb}GB/${storageLabel(biggestDeal.storage_gb)})</button> · Save ${money(biggestDeal.savings_vs_apple)}</div>`
        : '';
    return mcard(best, {
      tierLabel: `${t.label} · best of ${inTier.length}`,
      scoreKeys: ['fit', 'video', 'value'],
    }).replace('</article>', `${extra}</article>`);
  }).join('');

  $('#holiday-context').innerHTML = `
    <h3>Holiday 2026 Buying Notes for Nikki</h3>
    <ul>
      <li><b>Why avoid buying directly from Apple:</b> In June 2026 Apple raised MacBook MSRPs across the lineup. Right now Best Buy, Amazon, Expercom, and Abt Electronics are slashing <b>$150 to $500 off</b> those exact same factory-sealed MacBooks for December holiday sales.</li>
      <li><b>Why 24GB RAM + 1TB SSD is the sweet spot:</b> Apple solders RAM and storage permanently—neither can be upgraded later. Hunting footage in 4K (trail cams, GoPro, phone/camera) fills 512GB fast, and 24GB RAM keeps video editors + Microsoft Office + browser tabs silky smooth for 5+ years.</li>
      <li><b>Hidden perk of the MacBook Pro for hunting videos:</b> Every 14" and 16" MacBook Pro includes a <b>built-in SDXC card slot</b> (pop trail-cam or camera SD cards straight in without a dongle) and an <b>active cooling fan</b> so long video exports never slow down.</li>
      <li><b>Color trick saves extra cash:</b> Retailers frequently discount one finish (like Silver or Sky Blue) by $50–$150 more than Midnight or Space Black for the exact same specs. Each card shows the lowest-priced color automatically.</li>
    </ul>`;
}

// ------------------------------------------------------------------ DEALS VS APPLE
function renderScatter() {
  const key = state.yAxis;
  const pts = M.filter((m) => m.price != null).map((m) => ({
    m,
    x: m.price,
    y: key === 'fit' ? m.fit : m.s[key],
  }));
  const W = 960;
  const H = 400;
  const pad = { l: 54, r: 22, t: 18, b: 46 };
  const xmin = Math.floor(Math.min(...pts.map((p) => p.x)) / 500) * 500;
  const xmax = Math.max(xmin + 500, Math.ceil(Math.max(...pts.map((p) => p.x)) / 500) * 500);
  const ymin = Math.max(0, Math.floor(Math.min(...pts.map((p) => p.y)) / 10) * 10);
  const ymax = Math.min(100, Math.ceil(Math.max(...pts.map((p) => p.y)) / 10) * 10);
  const X = (v) => pad.l + ((v - xmin) * (W - pad.l - pad.r)) / (xmax - xmin);
  const Y = (v) => H - pad.b - ((v - ymin) * (H - pad.t - pad.b)) / (ymax - ymin);

  let grid = '';
  for (let v = xmin; v <= xmax; v += 500) {
    grid += `<line class="grid" x1="${X(v)}" x2="${X(v)}" y1="${pad.t}" y2="${H - pad.b}"/><text x="${X(v)}" y="${H - pad.b + 16}" text-anchor="middle">${money(v)}</text>`;
  }
  for (let v = ymin; v <= ymax; v += 10) {
    grid += `<line class="grid" x1="${pad.l}" x2="${W - pad.r}" y1="${Y(v)}" y2="${Y(v)}"/><text x="${pad.l - 8}" y="${Y(v) + 4}" text-anchor="end">${v}</text>`;
  }

  // Pareto frontier
  const sorted = [...pts].sort((a, b) => a.x - b.x || b.y - a.y);
  const fr = [];
  let bestY = -Infinity;
  sorted.forEach((p) => {
    if (p.y > bestY) {
      fr.push(p);
      bestY = p.y;
    }
  });
  const fpath = fr.map((p, i) => `${i ? 'L' : 'M'}${X(p.x).toFixed(1)},${Y(p.y).toFixed(1)}`).join(' ');
  const yLabel = { fit: 'Overall fit score', video: 'Video editing score', everyday: 'Office & ease score' }[key];

  const dots = pts
    .map(
      (p) =>
        `<circle class="dot" tabindex="0" r="7" cx="${X(p.x).toFixed(1)}" cy="${Y(p.y).toFixed(1)}" fill="${CHIP_COLORS[p.m.chip_family] || '#666'}" data-open="${esc(p.m.id)}"><title>${esc(`${p.m.name} (${p.m.ram_gb}GB/${storageLabel(p.m.storage_gb)}) — ${moneyClean(p.m.price)} · ${yLabel}: ${p.y.toFixed(0)}`)}</title></circle>`
    )
    .join('');

  const placed = [];
  const dotsXY = pts.map((p) => [X(p.x), Y(p.y)]);
  const labels = fr
    .map((p) => {
      const txt = `${p.m.short_label} ${p.m.ram_gb}G`;
      const w = txt.length * 6.5 + 8;
      const h = 14;
      const cands = [
        [10, -10],
        [-w - 10, -10],
        [10, 18],
        [-w - 10, 18],
        [10, -24],
        [-w - 10, 28],
      ];
      for (const [dx, dy] of cands) {
        const x = X(p.x) + dx;
        const y = Y(p.y) + dy;
        const box = [x - 2, y - h + 2, x + w + 2, y + 4];
        if (box[0] < pad.l || box[2] > W - pad.r || box[1] < pad.t || box[3] > H - pad.b) continue;
        const hitBox = placed.some((b) => !(box[2] < b[0] || box[0] > b[2] || box[3] < b[1] || box[1] > b[3]));
        const hitDot = dotsXY.some(([cx, cy]) => cx > box[0] - 8 && cx < box[2] + 8 && cy > box[1] - 8 && cy < box[3] + 8);
        if (!hitBox && !hitDot) {
          placed.push(box);
          return `<text class="dot-label" x="${x.toFixed(1)}" y="${y.toFixed(1)}">${esc(txt)}</text>`;
        }
      }
      return '';
    })
    .join('');

  $('#scatter').innerHTML = `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Price vs ${yLabel}">${grid}<text class="axis-title" x="${(W + pad.l) / 2}" y="${H - 6}" text-anchor="middle">Lowest Street Price (USD, brand-new)</text><text class="axis-title" transform="translate(14 ${(H - pad.b) / 2}) rotate(-90)" text-anchor="middle">${yLabel}</text><path class="frontier" d="${fpath}"/>${dots}${labels}</svg>`;

  const families = ['M5 Max', 'M5 Pro', 'M6', 'M5', 'M4', 'A18 Pro'].filter((f) => pts.some((p) => p.m.chip_family === f));
  $('#scatter-legend').innerHTML =
    families.map((f) => `<span><i style="background:${CHIP_COLORS[f]}"></i>${esc(f)}</span>`).join('') +
    '<span><i style="background:transparent;border:2px dashed var(--accent);border-radius:0;height:0;width:16px"></i>Best-value curve</span>';
}

function renderDeals() {
  const discounted = [...M].filter((m) => m.savings_vs_apple >= 20).sort((a, b) => b.savings_vs_apple - a.savings_vs_apple);
  const avgSave = discounted.length ? discounted.reduce((acc, m) => acc + m.savings_vs_apple, 0) / discounted.length : 0;
  const maxSave = discounted[0];
  const bestPct = [...discounted].sort((a, b) => b.savings_pct - a.savings_pct)[0];
  const cheapest24 = [...M].filter((m) => m.ram_gb >= 24).sort((a, b) => a.price - b.price)[0];

  $('#deal-stats').innerHTML = `
    <div class="stat-card"><span class="k">Biggest $ Off Apple</span><span class="v good">−${money(maxSave?.savings_vs_apple || 0)}</span><span class="d">${esc(maxSave?.short_label || '')} (${maxSave?.ram_gb}GB/${storageLabel(maxSave?.storage_gb || 0)})</span></div>
    <div class="stat-card"><span class="k">Deepest % Off Apple</span><span class="v good">−${Math.round(bestPct?.savings_pct || 0)}%</span><span class="d">${esc(bestPct?.short_label || '')} at ${esc(bestPct?.price_retailer || '')}</span></div>
    <div class="stat-card"><span class="k">Cheapest 24GB RAM Mac</span><span class="v">${moneyClean(cheapest24?.price)}</span><span class="d">${esc(cheapest24?.short_label || '')} (${money(cheapest24?.savings_vs_apple)} off Apple)</span></div>
    <div class="stat-card"><span class="k">Avg Holiday Saving</span><span class="v">${money(avgSave)}</span><span class="d">Across ${discounted.length} discounted configs</span></div>`;

  $('#deals-count-note').textContent = `${discounted.length} brand-new configs below Apple.com MSRP`;

  $('#deal-table').innerHTML = `<div class="table-wrap" style="box-shadow:none"><table class="grid-table">
    <thead><tr><th>MacBook</th><th>Specs</th><th class="r">Apple MSRP</th><th class="r">Best Price</th><th class="r">You Save</th><th>Best Store</th></tr></thead>
    <tbody>${discounted
      .map((m) => {
        const best = bestRetailerOffer(m);
        return `<tr class="is-clickable" data-open="${esc(m.id)}" tabindex="0">
          <td><div class="cell-title">${esc(m.name)}</div><div class="cell-sub">${esc(m.chip_key)}</div></td>
          <td>${m.ram_gb}GB / ${storageLabel(m.storage_gb)}<div class="cell-sub">${esc(m.best_color || '')}</div></td>
          <td class="r num" style="color:var(--muted);text-decoration:line-through">${money(m.apple_msrp)}</td>
          <td class="r num"><b>${moneyClean(m.price)}</b></td>
          <td class="r"><span class="save-pill">−${money(m.savings_vs_apple)} (${Math.round(m.savings_pct)}%)</span></td>
          <td><a class="btn btn-sm" href="${esc(best.url)}" target="_blank" rel="noopener" onclick="event.stopPropagation()">${esc(best.retailer_name)} ↗</a></td>
        </tr>`;
      })
      .join('')}</tbody></table></div>`;

  renderScatter();

  const chipOrder = ['A18 Pro', 'M4', 'M5', 'M6', 'M5 Pro', 'M5 Max'];
  const ladderRows = chipOrder
    .map((fam) => {
      const items = M.filter((m) => m.chip_family === fam && m.price != null);
      if (!items.length) return null;
      const cheapest = [...items].sort((a, b) => a.price - b.price)[0];
      return `<tr>
        <td><span style="display:inline-block;width:9px;height:9px;border-radius:50%;background:${CHIP_COLORS[fam]};margin-right:6px"></span><b>${esc(fam)}</b> <span class="cell-sub">(${items.length})</span></td>
        <td class="r num" style="color:var(--muted)">${money(cheapest.apple_msrp)}</td>
        <td class="r num"><button class="lcard-title num" style="font-size:0.86rem;font-family:var(--font-mono)" type="button" data-open="${esc(cheapest.id)}">${moneyClean(cheapest.price)}</button></td>
        <td class="r num" style="color:var(--good)">${cheapest.savings_vs_apple >= 10 ? `−${money(cheapest.savings_vs_apple)}` : '—'}</td>
        <td class="cell-sub">${esc(cheapest.short_label)} · ${cheapest.ram_gb}GB/${storageLabel(cheapest.storage_gb)}</td>
      </tr>`;
    })
    .filter(Boolean);

  $('#chip-ladder').innerHTML = `<div class="table-wrap" style="box-shadow:none"><table class="grid-table">
    <thead><tr><th>Chip</th><th class="r">Apple</th><th class="r">Street From</th><th class="r">Save</th><th>Entry Config</th></tr></thead>
    <tbody>${ladderRows.join('')}</tbody></table></div>`;

  const rList = DATA.retailer_status || [];
  $('#retailer-summary').innerHTML = `<div class="table-wrap" style="box-shadow:none"><table class="grid-table">
    <thead><tr><th>Retailer</th><th>Status</th><th>Notes</th></tr></thead>
    <tbody>${rList
      .map(
        (r) => `<tr>
          <td><b>${esc(r.name)}</b></td>
          <td><span class="chip ${r.status === 'live' ? 'good' : r.status === 'tracker' ? 'cool' : 'warn'}">${esc(r.badge)}</span></td>
          <td class="cell-sub">${esc(r.note)}</td>
        </tr>`
      )
      .join('')}</tbody></table></div>`;
}

// ------------------------------------------------------------------ BROWSE ALL
const BROWSE_COLS = [
  { key: 'name', label: 'MacBook', sort: (m) => m.name },
  { key: 'price', label: 'Best Price', sort: (m) => m.price ?? 1e9, cls: 'r' },
  { key: 'save', label: 'vs Apple', sort: (m) => m.savings_vs_apple || 0, cls: 'r' },
  { key: 'chip', label: 'Chip', sort: (m) => scoring.chipRef(m).video_index },
  { key: 'mem', label: 'RAM / SSD', sort: (m) => (m.ram_gb || 0) * 10000 + (m.storage_gb || 0) },
  { key: 'screen', label: 'Screen', sort: (m) => m.s.display },
  { key: 'video', label: 'Video', sort: (m) => m.s.video, cls: 'r' },
  { key: 'value', label: 'Value', sort: (m) => m.s.value, cls: 'r' },
  { key: 'fit', label: 'Fit', sort: (m) => m.fit, cls: 'r' },
  { key: 'cmp', label: 'Compare' },
];

function renderFilters() {
  const f = state.browse;
  const lineups = [...new Set(M.map((m) => m.lineup))];
  const chips = ['M5 Max', 'M5 Pro', 'M6', 'M5', 'M4', 'A18 Pro'].filter((c) => M.some((m) => m.chip_family === c));
  const retailers = [...new Set(M.flatMap((m) => (m.offers || []).filter((o) => o.retailer !== 'apple' && o.price != null).map((o) => o.retailer_name)))].sort();

  $('#filters').innerHTML = `
    <div class="f f-search"><label for="f-q">Search</label><input type="search" id="f-q" placeholder="e.g. M6, M5 Pro, 24GB, Air, 16-inch, Best Buy" value="${esc(f.q)}"></div>
    <div class="f"><label for="f-lineup">Lineup</label><select id="f-lineup"><option value="">All MacBooks</option>${lineups.map((x) => `<option ${f.lineup === x ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select></div>
    <div class="f"><label for="f-chip">Chip</label><select id="f-chip"><option value="">Any Chip</option>${chips.map((x) => `<option ${f.chip === x ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select></div>
    <div class="f"><label for="f-ram">Min RAM</label><select id="f-ram"><option value="">Any</option>${[16, 24, 32, 36, 48].map((r) => `<option value="${r}" ${String(f.minRam) === String(r) ? 'selected' : ''}>${r}GB+</option>`).join('')}</select></div>
    <div class="f"><label for="f-ssd">Min Storage</label><select id="f-ssd"><option value="">Any</option>${[512, 1000, 2000].map((s) => `<option value="${s}" ${String(f.minSsd) === String(s) ? 'selected' : ''}>${storageLabel(s)}+</option>`).join('')}</select></div>
    <div class="f"><label for="f-size">Screen Size</label><select id="f-size"><option value="">Any</option><option value="13" ${f.size === '13' ? 'selected' : ''}>13"</option><option value="14" ${f.size === '14' ? 'selected' : ''}>14"</option><option value="15" ${f.size === '15' ? 'selected' : ''}>15"</option><option value="16" ${f.size === '16' ? 'selected' : ''}>16"</option></select></div>
    <div class="f"><label for="f-retailer">Retailer</label><select id="f-retailer"><option value="">Any Retailer</option>${retailers.map((r) => `<option ${f.retailer === r ? 'selected' : ''}>${esc(r)}</option>`).join('')}</select></div>
    <label class="check"><input type="checkbox" id="f-sale" ${f.onSaleOnly ? 'checked' : ''}> Below Apple MSRP</label>`;

  $('#browse-sort-bar').innerHTML = `
    <span class="cell-sub" id="browse-mobile-count"></span>
    <select id="browse-mobile-sort" aria-label="Sort MacBooks">
      <option value="fit:-1" ${f.sort === 'fit' ? 'selected' : ''}>Sort: Best Fit</option>
      <option value="price:1" ${f.sort === 'price' && f.dir === 1 ? 'selected' : ''}>Sort: Lowest Price</option>
      <option value="price:-1" ${f.sort === 'price' && f.dir === -1 ? 'selected' : ''}>Sort: Highest Price</option>
      <option value="save:-1" ${f.sort === 'save' ? 'selected' : ''}>Sort: Biggest $ Off Apple</option>
      <option value="video:-1" ${f.sort === 'video' ? 'selected' : ''}>Sort: Video Editing Score</option>
      <option value="mem:-1" ${f.sort === 'mem' ? 'selected' : ''}>Sort: Most RAM &amp; SSD</option>
    </select>`;
}

function browseRows() {
  const f = state.browse;
  const q = f.q.trim().toLowerCase();
  let rows = M.filter((m) => {
    if (q) {
      const hay = `${m.name} ${m.lineup} ${m.chip_key} ${m.ram_gb}gb ${storageLabel(m.storage_gb)} ${screenLine(m)} ${(m.offers || []).map((o) => o.retailer_name).join(' ')}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    if (f.lineup && m.lineup !== f.lineup) return false;
    if (f.chip && m.chip_family !== f.chip) return false;
    if (f.minRam && (m.ram_gb || 0) < +f.minRam) return false;
    if (f.minSsd && (m.storage_gb || 0) < +f.minSsd) return false;
    if (f.size && Math.floor(m.display?.size || 0) !== +f.size) return false;
    if (f.retailer && !(m.offers || []).some((o) => o.retailer_name === f.retailer && o.price != null)) return false;
    if (f.onSaleOnly && (m.savings_vs_apple || 0) < 20) return false;
    return true;
  });
  const col = BROWSE_COLS.find((c) => c.key === f.sort) || BROWSE_COLS[8];
  rows.sort((a, b) => {
    const x = col.sort(a);
    const y = col.sort(b);
    return (x > y ? 1 : x < y ? -1 : 0) * f.dir;
  });
  return rows;
}

const pill = (v) => `<span class="score-pill ${v >= 78 ? 'hi' : v >= 58 ? 'mid' : ''}">${v.toFixed(0)}</span>`;

function renderBrowse() {
  const rows = browseRows();
  $('#browse-sub').textContent = `Showing ${rows.length} of ${M.length} brand-new configurations. Tap any MacBook to compare every retailer offer against Apple Store MSRP.`;
  const mc = $('#browse-mobile-count');
  if (mc) mc.textContent = `${rows.length} MacBooks`;

  $('#browse-table thead').innerHTML =
    '<tr>' +
    BROWSE_COLS.map((c) =>
      c.key === 'cmp'
        ? `<th>${c.label}</th>`
        : `<th class="${c.cls || ''}" aria-sort="${state.browse.sort === c.key ? (state.browse.dir > 0 ? 'ascending' : 'descending') : 'none'}"><button type="button" data-sort="${c.key}">${c.label}</button></th>`
    ).join('') +
    '</tr>';

  $('#browse-table tbody').innerHTML = rows.length
    ? rows
        .map((m) => {
          const best = bestRetailerOffer(m);
          return `<tr class="is-clickable" data-open="${esc(m.id)}" tabindex="0">
            <td><div class="cell-title">${esc(m.name)}</div><div class="cell-sub">${esc(m.lineup)} · ${m.year} · ${m.weight_lb} lb</div></td>
            <td class="r"><div class="num"><b>${moneyClean(m.price)}</b></div><div class="cell-sub">${esc(best.retailer_name)}</div></td>
            <td class="r">${m.savings_vs_apple >= 10 ? `<span class="save-pill">−${money(m.savings_vs_apple)}</span><div class="cell-sub">Apple ${money(m.apple_msrp)}</div>` : `<span class="cell-sub">MSRP ${money(m.apple_msrp)}</span>`}</td>
            <td><div>${esc(m.chip_key)}</div><div class="cell-sub">${esc(scoring.chipRef(m).cores)}</div></td>
            <td><div><b>${m.ram_gb}GB</b> / ${storageLabel(m.storage_gb)}</div><div class="cell-sub">${m.ports?.sdxc ? 'SD slot' : 'No SD slot'} · ${m.active_cooling ? 'Fan' : 'Fanless'}</div></td>
            <td><div>${esc(screenLine(m))}</div><div class="cell-sub">${m.display?.peak_nits || m.display?.nits} nits</div></td>
            <td class="r">${pill(m.s.video)}</td>
            <td class="r">${pill(m.s.value)}</td>
            <td class="r">${pill(m.fit)}</td>
            <td>${cmpToggle(m)}</td>
          </tr>`;
        })
        .join('')
    : '<tr><td colspan="10" class="empty">No MacBooks match those filters.</td></tr>';

  $('#browse-cards').innerHTML = rows.length
    ? rows.map((m) => mcard(m, { why: buildWhy(m).slice(0, 2) })).join('')
    : '<p class="empty">No MacBooks match those filters.</p>';
}

// ------------------------------------------------------------------ DETAIL DRAWER
function sparkline(hist, w = 280, h = 58) {
  if (!hist || hist.length < 2) {
    return `<p class="chart-note">Price tracking started ${hist && hist[0] ? esc(hist[0][0]) : 'Dec 6, 2026'}. Every 2-day scheduled scrape records price changes here automatically.</p>`;
  }
  const ps = hist.map((x) => x[1]);
  const lo = Math.min(...ps);
  const hi = Math.max(...ps);
  const span = hi - lo || 1;
  const X = (i) => 6 + (i * (w - 12)) / (hist.length - 1);
  const Y = (p) => h - 8 - ((p - lo) * (h - 18)) / span;
  const d = hist.map((x, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)},${Y(x[1]).toFixed(1)}`).join(' ');
  const last = hist[hist.length - 1];
  return `<svg class="spark" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="Price history low ${money(lo)}, high ${money(hi)}"><path class="area" d="${d} L${X(hist.length - 1)},${h} L${X(0)},${h} Z"/><path class="line" d="${d}"/><circle cx="${X(hist.length - 1)}" cy="${Y(last[1])}" r="3.5"/></svg><div class="cell-sub">Tracked Low: ${moneyClean(lo)} · High: ${moneyClean(hi)} · ${hist.length} snapshots since ${esc(hist[0][0])}</div>`;
}

function partNotes(m) {
  const c = scoring.chipRef(m);
  const notes = [
    `<b>Chip &amp; Video Editing:</b> ${esc(m.chip_key)} (${esc(c.cores)}, ${c.bandwidth_gbs}GB/s bandwidth). ${esc(c.note)}`,
    `<b>Memory (${m.ram_gb}GB Unified):</b> Apple memory is soldered permanently. ${m.ram_gb >= 32 ? 'Massive headroom—handles multi-stream 4K edits and dozens of apps effortlessly.' : m.ram_gb >= 24 ? 'The sweet spot for hunting video timelines + Microsoft Office + future macOS AI features.' : m.ram_gb >= 16 ? 'Great for everyday Office and light 4K iMovie/CapCut edits, though 24GB gives longer-term breathing room.' : '8GB is very tight in 2026 and not recommended for video editing.'}`,
    `<b>Storage (${storageLabel(m.storage_gb)} SSD):</b> ${m.storage_gb >= 1000 ? 'Plenty of internal room for raw hunting video clips without constantly juggling external drives.' : m.storage_gb >= 512 ? 'Workable for everyday use, though 4K hunting footage fills 512GB quickly—plan on an external USB-C SSD.' : '256GB fills very fast once macOS, Office, and a few video clips are loaded.'}`,
    `<b>Cooling &amp; Ports:</b> ${m.active_cooling ? 'Active cooling fan keeps export speeds steady on longer videos.' : 'Completely silent fanless design—great for couch/lap use, may slow slightly on long 4K renders.'} ${m.ports?.sdxc ? 'Includes a built-in SDXC card slot so he can pop trail-cam or action-cam SD cards straight in!' : 'No built-in SD card slot—pair with a $12 USB-C SD card reader for camera cards.'}`,
  ];
  return notes.map((n) => `<p>${n}</p>`).join('');
}

function offersHtml(m) {
  const nonApple = (m.offers || [])
    .filter((o) => o.retailer !== 'apple')
    .sort((a, b) => (a.price ?? 1e9) - (b.price ?? 1e9));
  const apple = appleOffer(m);
  const ordered = [...nonApple, ...(apple ? [apple] : [])];

  return ordered
    .map((o) => {
      const isApple = o.retailer === 'apple';
      const diff = !isApple && o.price != null && m.apple_msrp ? m.apple_msrp - o.price : 0;
      return `<div class="offer ${isApple ? 'is-apple' : ''}">
        <div>
          <b>${esc(o.retailer_name)}</b> ${isApple ? '<span class="chip">MSRP Reference</span>' : diff >= 10 ? `<span class="save-pill">Save ${money(diff)}</span>` : ''}
          ${o.color ? `<span class="cell-sub"> · ${esc(o.color)}</span>` : ''}
          <div class="cell-sub">${o.note ? esc(o.note) : o.verification_method === 'browser-live' ? 'Verified live in browser' : 'Verified Dec 6, 2026'}${o.checked_at ? ` · ${esc(fmtDate(o.checked_at))}` : ''}</div>
          ${o.coupon_note ? `<div class="cell-sub" style="color:var(--deal)">Note: ${esc(o.coupon_note)}</div>` : ''}
        </div>
        <div style="text-align:right">
          <div class="price sm">${moneyClean(o.price)}</div>
          <div style="margin-top:4px"><a class="btn btn-sm ${!isApple && o === nonApple[0] ? 'btn-accent' : ''}" href="${esc(o.url)}" target="_blank" rel="noopener">${isApple ? 'Apple ↗' : 'Shop ↗'}</a></div>
        </div>
      </div>`;
    })
    .join('');
}

let drawerTrigger = null;
function openDrawer(id) {
  const m = BYID[id];
  if (!m) return;
  const dr = $('#drawer');
  if (dr.hidden) drawerTrigger = document.activeElement;
  const c = scoring.chipRef(m);
  const d = m.display || {};
  const p = m.ports || {};

  const specRows = [
    ['Lineup / Year', `${m.lineup} · ${m.year}`],
    ['Chip', `${m.chip_key} (${c.cores})`],
    ['Memory Bandwidth', `${c.bandwidth_gbs} GB/s unified`],
    ['Memory (RAM)', `${m.ram_gb}GB unified (non-upgradeable)`],
    ['Storage (SSD)', `${storageLabel(m.storage_gb)} NVMe SSD`],
    ['Display', `${d.size}" ${d.panel} · ${d.res} · ${d.hz}Hz · ${d.peak_nits || d.nits} nits${d.touch ? ' · Touch' : ''}`],
    ['Cooling', m.active_cooling ? 'Active fan cooling' : 'Silent fanless'],
    ['Ports', [p.thunderbolt, p.hdmi ? 'HDMI' : '', p.sdxc ? 'SDXC card slot' : '', p.magsafe ? 'MagSafe 3' : '', '3.5mm jack'].filter(Boolean).join(' · ')],
    ['Wireless', m.wireless],
    ['Battery', `${m.battery_video_h} hrs video / ${m.battery_web_h} hrs web (${m.battery_wh} Wh)`],
    ['Weight / Height', `${m.weight_lb} lb · ${m.thickness_in}"`],
    ['Audio / Camera', `${m.speakers}-speaker system · ${m.camera}`],
  ];

  dr.innerHTML = `
    <button class="btn btn-sm drawer-close" type="button" data-close-drawer>Close ✕</button>
    <div class="drawer-head">
      <div class="cell-sub">${esc(m.lineup)} · ${m.year}</div>
      <h2 id="drawer-title">${esc(m.name)}</h2>
      <div class="lcard-config">${esc(configLine(m))}</div>
      ${priceBlock(m)}
      <div class="lcard-foot">
        <button class="btn btn-sm btn-accent" type="button" data-cmp-set="a" data-id="${esc(m.id)}">Compare as A</button>
        <button class="btn btn-sm" type="button" data-cmp-set="b" data-id="${esc(m.id)}">Compare as B</button>
      </div>
    </div>
    <div class="panel"><h3>Where to Buy (vs. Apple Store)</h3>${offersHtml(m)}</div>
    <div class="panel"><h3>Scores for His Use Case</h3>${scoreBars(m, ['fit', 'video', 'everyday', 'memory', 'display', 'portability', 'value'])}</div>
    <div class="panel"><h3>Why It Works (or Doesn't)</h3><div class="partnote">${partNotes(m)}</div></div>
    <div class="panel pc">
      <div class="pros"><h4>Pros</h4><ul>${(m.pros || []).map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>
      <div class="cons"><h4>Cons</h4><ul>${(m.cons || []).map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>
    </div>
    <div class="panel"><h3>Price History</h3>${sparkline(m.history)}</div>
    <div class="panel"><h3>Full Technical Specs</h3><table class="spec-table"><tbody>${specRows.map(([k, v]) => `<tr><td>${esc(k)}</td><td>${esc(v)}</td></tr>`).join('')}</tbody></table></div>`;

  dr.hidden = false;
  $('#drawer-backdrop').hidden = false;
  dr.scrollTop = 0;
  $('.drawer-close', dr).focus();
}

function closeDrawer() {
  const dr = $('#drawer');
  if (!dr.hidden) {
    dr.hidden = true;
    $('#drawer-backdrop').hidden = true;
    if (drawerTrigger?.isConnected) drawerTrigger.focus();
  }
}

// ------------------------------------------------------------------ COMPARE
function setCompare(slot, id) {
  const other = slot === 'a' ? 'b' : 'a';
  if (state.compare[slot] === id) state.compare[slot] = null;
  else {
    if (state.compare[other] === id) state.compare[other] = state.compare[slot];
    state.compare[slot] = id;
  }
  store.set('compare', state.compare);
  updateCompareUi();
}

function updateCompareUi() {
  const n = ['a', 'b'].filter((k) => state.compare[k] && BYID[state.compare[k]]).length;
  const cc = $('#compare-count');
  const mcc = $('#mnav-compare-count');
  cc.hidden = !n;
  cc.textContent = n;
  mcc.hidden = !n;
  mcc.textContent = n;
  $$('[data-cmp]').forEach((b) => {
    const on = state.compare[b.dataset.cmp] === b.dataset.id;
    b.classList.toggle('is-on', on);
    b.setAttribute('aria-pressed', on);
  });
  const tray = $('#compare-tray');
  if (n && currentView() !== 'compare') {
    const a = BYID[state.compare.a];
    const b = BYID[state.compare.b];
    tray.innerHTML = `<span><b>A</b> ${a ? esc(a.short_label) : '—'} &nbsp;<b>B</b> ${b ? esc(b.short_label) : '—'}</span><a class="btn btn-sm" href="#compare">${n === 2 ? 'Compare' : 'Pick 2nd'}</a><button class="x" type="button" data-clear-compare aria-label="Clear comparison">✕</button>`;
    tray.hidden = false;
  } else {
    tray.hidden = true;
  }
  if (currentView() === 'compare') renderCompare();
}

function pickerHtml(slot) {
  const sel = state.compare[slot];
  const groups = TIERS.map(
    (t) =>
      `<optgroup label="${esc(t.label)}">${M.filter((m) => m.price >= t.min && m.price <= t.max)
        .sort((a, b) => a.price - b.price)
        .map((m) => `<option value="${esc(m.id)}" ${sel === m.id ? 'selected' : ''}>${esc(m.name)} · ${m.ram_gb}GB/${storageLabel(m.storage_gb)} · ${moneyClean(m.price)}</option>`)
        .join('')}</optgroup>`
  ).join('');
  const m = BYID[sel];
  return `<span class="slot">MACBOOK ${slot.toUpperCase()}</span>
    <select id="pick-${slot}" data-pick="${slot}" aria-label="Choose MacBook ${slot.toUpperCase()}"><option value="">Choose a MacBook…</option>${groups}</select>
    ${m ? `${priceBlock(m, true)}<div class="cell-sub">${esc(configLine(m))}</div>` : '<p class="cell-sub">Tap A / B on any MacBook card or pick from the dropdown.</p>'}`;
}

function renderCompare() {
  $$('.picker').forEach((p) => {
    p.innerHTML = pickerHtml(p.dataset.slot);
  });
  const a = BYID[state.compare.a];
  const b = BYID[state.compare.b];
  const body = $('#compare-body');

  if (!a || !b) {
    const pairs = [
      ['mbp14-m6-24-1tb', 'mbp14-m5pro15-24-1tb', 'M6 (24GB/1TB, $2,089) vs M5 Pro (24GB/1TB, $2,374) — is Pro worth +$285?'],
      ['mba15-m5-24-1tb', 'mbp14-m6-24-1tb', '15" Air M5 (24GB) vs 14" Pro M6 (24GB) — big screen vs Pro screen + SD slot'],
      ['mba15-m5-16-1tb', 'mba15-m5-24-1tb', '15" Air 16GB/1TB ($1,399.99) vs 24GB/1TB ($1,699) — is 24GB RAM worth +$299?'],
      ['mbp14-m5pro15-24-1tb', 'mbp16-m5pro18-24-1tb', '14" M5 Pro vs 16" M5 Pro — portable vs giant timeline screen'],
    ].filter(([x, y]) => BYID[x] && BYID[y]);

    body.innerHTML = `<div class="panel"><h3>Popular Holiday Matchups</h3><p class="sub">Tap any pair to compare instantly:</p><div class="chips" style="margin-top:10px">${pairs
      .map(([x, y, label]) => `<button class="btn btn-sm" type="button" data-pair="${x}|${y}">${esc(label)}</button>`)
      .join('')}</div></div>`;
    return;
  }

  const ca = scoring.chipRef(a);
  const cb = scoring.chipRef(b);
  const pa = [];
  const pb = [];
  if (Math.abs(a.price - b.price) >= 20) (a.price < b.price ? pa : pb).push(`${money(Math.abs(a.price - b.price))} cheaper right now`);
  if (Math.abs(ca.video_index - cb.video_index) >= 6) (ca.video_index > cb.video_index ? pa : pb).push(`Faster video chip (${ca.video_index > cb.video_index ? a.chip_key : b.chip_key})`);
  if (a.ram_gb !== b.ram_gb) (a.ram_gb > b.ram_gb ? pa : pb).push(`${Math.max(a.ram_gb, b.ram_gb)}GB RAM vs ${Math.min(a.ram_gb, b.ram_gb)}GB`);
  if (a.storage_gb !== b.storage_gb) (a.storage_gb > b.storage_gb ? pa : pb).push(`${storageLabel(Math.max(a.storage_gb, b.storage_gb))} SSD vs ${storageLabel(Math.min(a.storage_gb, b.storage_gb))}`);
  if (!!a.ports?.sdxc !== !!b.ports?.sdxc) (a.ports?.sdxc ? pa : pb).push('Built-in SD card slot for hunting cameras');
  if (!!a.active_cooling !== !!b.active_cooling) (a.active_cooling ? pa : pb).push('Active fan cooling for sustained 4K exports');
  if (Math.abs((a.display?.size || 0) - (b.display?.size || 0)) >= 0.7) ((a.display?.size || 0) > (b.display?.size || 0) ? pa : pb).push(`Larger ${Math.max(a.display.size, b.display.size)}" screen`);
  if (Math.abs((a.weight_lb || 0) - (b.weight_lb || 0)) >= 0.3) ((a.weight_lb || 0) < (b.weight_lb || 0) ? pa : pb).push(`${Math.abs(a.weight_lb - b.weight_lb).toFixed(1)} lb lighter`);

  const fitW = a.fit >= b.fit ? a : b;
  const fitL = fitW === a ? b : a;
  const exp = a.price >= b.price ? a : b;
  const chp = exp === a ? b : a;
  const priceDiff = exp.price - chp.price;

  const verdict = `<div class="verdict">
    <div class="panel">
      <p class="headline"><b>Overall pick: ${esc(fitW.name)} (${fitW.ram_gb}GB/${storageLabel(fitW.storage_gb)})</b> — Fit ${fitW.fit.toFixed(0)} vs ${fitL.fit.toFixed(0)}.</p>
      ${priceDiff >= 20 ? `<p class="sub" style="margin-top:6px">Spending <b>${money(priceDiff)} more</b> on the ${esc(exp.short_label)} buys ${exp.s.video > chp.s.video + 6 ? 'stronger video editing & exports' : exp.s.display > chp.s.display + 6 ? 'a significantly better screen' : exp.ram_gb > chp.ram_gb ? 'more unified RAM headroom' : 'upgraded specs & features'}.</p>` : ''}
    </div>
    <div class="verdict-grid">
      <div class="verdict-box a"><h4>Why pick A · ${esc(a.short_label)}</h4>${pa.length ? `<ul>${pa.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : '<p class="cell-sub">Very closely matched to B.</p>'}</div>
      <div class="verdict-box b"><h4>Why pick B · ${esc(b.short_label)}</h4>${pb.length ? `<ul>${pb.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : '<p class="cell-sub">Very closely matched to A.</p>'}</div>
    </div>
  </div>`;

  const bars = `<div class="panel"><h3>Scores Side by Side <span class="cell-sub">(A left, B right)</span></h3><div class="cat-bars">${[{ key: 'fit', label: 'Overall fit' }, ...CATS]
    .map((c) => {
      const va = c.key === 'fit' ? a.fit : a.s[c.key];
      const vb = c.key === 'fit' ? b.fit : b.s[c.key];
      return `<div class="cat-row"><span class="${va === vb ? '' : 'win'}">${esc(c.label)}</span>
        <div class="side a"><div class="bar"><span style="width:${va.toFixed(0)}%"></span></div><b class="${va > vb ? 'win' : ''}">${va.toFixed(0)}</b></div>
        <div class="side b"><div class="bar"><span style="width:${vb.toFixed(0)}%"></span></div><b class="${vb > va ? 'win' : ''}">${vb.toFixed(0)}</b></div></div>`;
    })
    .join('')}</div></div>`;

  const R = (label, fn, better) => {
    const va = fn(a);
    const vb = fn(b);
    let wa = false;
    let wb = false;
    if (better) {
      const x = better(a);
      const y = better(b);
      if (x != null && y != null && x !== y) {
        wa = x > y;
        wb = y > x;
      }
    }
    return `<tr><td class="k">${esc(label)}</td><td class="a ${wa ? 'is-win' : ''}">${va}</td><td class="b ${wb ? 'is-win' : ''}">${vb}</td></tr>`;
  };
  const G = (label) => `<tr class="grp"><td colspan="3">${esc(label)}</td></tr>`;

  const table = `<div class="table-wrap"><table class="grid-table spec-compare">
    <thead><tr><th></th><th style="color:var(--accent)">A · ${esc(a.short_label)}</th><th style="color:var(--cool)">B · ${esc(b.short_label)}</th></tr></thead>
    <tbody>
      ${G('Pricing vs. Apple')}
      ${R('Best street price', (m) => `<b>${moneyClean(m.price)}</b> <span class="cell-sub">(${esc(m.price_retailer)})</span>`, (m) => -m.price)}
      ${R('Apple Store MSRP', (m) => money(m.apple_msrp))}
      ${R('Savings vs. Apple', (m) => (m.savings_vs_apple >= 10 ? `${money(m.savings_vs_apple)} (${Math.round(m.savings_pct)}%)` : 'None'), (m) => m.savings_vs_apple)}
      ${G('Performance & Video')}
      ${R('Chip', (m) => `${esc(m.chip_key)} <span class="cell-sub">${esc(scoring.chipRef(m).cores)}</span>`, (m) => scoring.chipRef(m).video_index)}
      ${R('Memory Bandwidth', (m) => `${scoring.chipRef(m).bandwidth_gbs} GB/s`, (m) => scoring.chipRef(m).bandwidth_gbs)}
      ${R('Single-core (Office feel)', (m) => scoring.chipRef(m).gb7_st.toLocaleString(), (m) => scoring.chipRef(m).gb7_st)}
      ${R('Multi-core (Exports)', (m) => scoring.chipRef(m).gb7_mt.toLocaleString(), (m) => scoring.chipRef(m).gb7_mt)}
      ${R('Cooling', (m) => (m.active_cooling ? 'Active fan' : 'Fanless'), (m) => (m.active_cooling ? 1 : 0))}
      ${G('Memory & Storage')}
      ${R('Unified RAM', (m) => `${m.ram_gb}GB`, (m) => m.ram_gb)}
      ${R('SSD Storage', (m) => storageLabel(m.storage_gb), (m) => m.storage_gb)}
      ${G('Screen, Ports & Battery')}
      ${R('Display', (m) => `${esc(screenLine(m))} · ${m.display?.peak_nits || m.display?.nits} nits`, (m) => m.s.display)}
      ${R('SD Card Slot', (m) => (m.ports?.sdxc ? 'Yes (SDXC)' : 'No (needs adapter)'), (m) => (m.ports?.sdxc ? 1 : 0))}
      ${R('Ports', (m) => esc([m.ports?.thunderbolt, m.ports?.hdmi ? 'HDMI' : '', m.ports?.magsafe ? 'MagSafe 3' : ''].filter(Boolean).join(' · ')))}
      ${R('Weight', (m) => `${m.weight_lb} lb`, (m) => -m.weight_lb)}
      ${R('Battery (video)', (m) => `${m.battery_video_h} hrs`, (m) => m.battery_video_h)}
    </tbody></table></div>`;

  body.innerHTML = verdict + bars + table;
}

// ------------------------------------------------------------------ GUIDE
function renderGuide() {
  $('#explainers').innerHTML = [
    [
      'Why we are skipping Apple.com',
      'Apple hiked MacBook prices in June 2026 and almost never discounts its own store. Authorized retailers like Best Buy, Amazon, Expercom, and Abt Electronics sell the exact same brand-new, sealed Apple warranty MacBooks for $150 to $500 less.',
      'deal',
    ],
    [
      'Why 24GB RAM + 1TB SSD matters',
      'Unlike some Windows laptops, Apple solders both RAM and SSD onto the chip—you can never upgrade them later. 4K hunting clips eat 512GB fast, and 24GB RAM guarantees smooth video timelines + Office multitasking for 5+ years.',
      '',
    ],
    [
      'The hunting-video secret: SD Card Slot',
      'Every 14" and 16" MacBook Pro has a built-in SDXC card slot on the side. He can pull the SD card straight out of a trail camera, GoPro, or DSLR and edit immediately—zero dongles to lose in a truck or backpack.',
      '',
    ],
    [
      'M5 Air vs. M6 Pro vs. M5 Pro',
      'A base M5 MacBook Air easily handles Microsoft Office and light 4K cuts, but has no fan or SD slot. The Late-2026 14" M6 MacBook Pro adds a 2nm chip (+31% multi-core), 120Hz XDR screen, fan, and SD slot. Stepping up to M5 Pro doubles memory bandwidth (307GB/s) for heavier 4K grading.',
      'cool',
    ],
    [
      'What about the new PROLED Touch MacBook Pro?',
      'Apple launched thinner PROLED touchscreen MacBook Pros in October 2026 starting at $2,899+. Gorgeous display, but you pay $700–$900 extra over the standard Liquid Retina XDR M5 Pro with the exact same chip speed.',
      'cool',
    ],
    [
      'Skip the $699 MacBook Neo for video',
      'Apple\'s MacBook Neo uses an iPhone A18 Pro chip with only 8GB fixed RAM. Fine for basic web browsing, but too cramped for video editing—included here only as a comparison baseline.',
      'deal',
    ],
  ]
    .map(([h, p, cls]) => `<div class="explainer ${cls}"><h4>${esc(h)}</h4><p>${esc(p)}</p></div>`)
    .join('');

  const chips = Object.entries(REF.chips).sort((a, b) => b[1].video_index - a[1].video_index);
  $('#chip-table').innerHTML = `<div class="table-wrap" style="box-shadow:none"><table class="grid-table">
    <thead><tr><th>Apple Chip</th><th style="min-width:170px">Video &amp; Creator Index</th><th class="r">GB7 Multi</th><th class="r">Bandwidth</th><th class="r">Lowest Street</th><th>Plain-English Take</th></tr></thead>
    <tbody>${chips
      .map(([k, c]) => {
        const matches = M.filter((m) => m.chip_key === k);
        const from = matches.length ? Math.min(...matches.map((m) => m.price)) : null;
        return `<tr>
          <td><b>${esc(k)}</b><div class="cell-sub">${esc(c.cores)}</div></td>
          <td><div class="tierbar"><div class="bar"><span style="width:${c.video_index}%;background:${CHIP_COLORS[c.family] || 'var(--accent)'}"></span></div><b class="num">${c.video_index}</b></div></td>
          <td class="r num">${c.gb7_mt.toLocaleString()}</td>
          <td class="r num">${c.bandwidth_gbs} GB/s</td>
          <td class="r num">${from ? `<button class="lcard-title num" style="font-size:0.86rem;font-family:var(--font-mono)" type="button" data-chip-filter="${esc(c.family)}">${moneyClean(from)}</button>` : '—'}</td>
          <td class="cell-sub">${esc(c.note)}</td>
        </tr>`;
      })
      .join('')}</tbody></table></div>`;

  $('#ref-sources').innerHTML = `<p>${esc(REF._about)}</p><ul>${(REF.sources || [])
    .map((s) => `<li><a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.label)}</a></li>`)
    .join('')}</ul>`;
}

// ------------------------------------------------------------------ FRESHNESS MODAL
function renderFreshness() {
  const iso = DATA.prices_as_of || DATA.generated_at;
  const hours = (Date.now() - new Date(iso).getTime()) / 36e5;
  const el = $('#freshness');
  el.classList.remove('is-aging', 'is-stale');
  if (hours >= 96) el.classList.add('is-stale');
  else if (hours >= 54) el.classList.add('is-aging');
  $('#freshness-text').textContent = `${ago(iso)} · ${M.length} Macs`;
}

function openStatusModal() {
  const sc = DATA.scrape || {};
  const list = (DATA.retailer_status || [])
    .map((r) => `<li><b>${esc(r.name)}</b> (${esc(r.badge)}): ${esc(r.note)}</li>`)
    .join('');
  $('#modal').innerHTML = `
    <h3 id="modal-title">Price Freshness &amp; Update Schedule</h3>
    <dl class="kv">
      <dt>Last verified</dt><dd>${esc(fmtDate(DATA.prices_as_of || DATA.generated_at))}</dd>
      <dt>Configurations</dt><dd>${M.length} brand-new MacBooks (no open-box or refurbished)</dd>
      <dt>Update schedule</dt><dd>${esc(CFG.schedule || 'Every 2 days')}</dd>
      <dt>Method</dt><dd>${esc(sc.method || 'Live browser verification + cross-retailer price audit')}</dd>
    </dl>
    <div>
      <h4 style="font-size:0.9rem;margin-bottom:6px">Retailer status</h4>
      <ul style="margin:0;padding-left:18px;font-size:0.84rem;display:grid;gap:5px">${list}</ul>
    </div>
    <p class="hint">Prices unchanged between checks are preserved with their original confirmation timestamp; price drops and increases are logged to each MacBook's history chart.</p>
    <div class="modal-actions"><button class="btn btn-accent" type="button" data-close-modal>Done</button></div>`;
  $('#modal-backdrop').hidden = false;
}

function closeModal() {
  $('#modal-backdrop').hidden = true;
}

// ------------------------------------------------------------------ ROUTING & EVENTS
const VIEWS = ['picks', 'deals', 'browse', 'compare', 'guide'];
const currentView = () => {
  const h = (location.hash || '').replace('#', '');
  return VIEWS.includes(h) ? h : 'picks';
};

function route() {
  const v = currentView();
  VIEWS.forEach((x) => {
    $(`#view-${x}`).hidden = x !== v;
  });
  $$('.tabs a, .mobile-nav a').forEach((a) => a.classList.toggle('is-active', a.dataset.view === v));
  ({
    picks: () => {
      renderPrefs();
      renderPicks();
    },
    deals: renderDeals,
    browse: () => {
      renderFilters();
      renderBrowse();
    },
    compare: renderCompare,
    guide: renderGuide,
  })[v]();
  updateCompareUi();
}

function savePrefs() {
  store.set('prefs', state.prefs);
  scoring.fit(M, state.prefs.weights);
}

function bind() {
  window.addEventListener('hashchange', () => {
    closeDrawer();
    route();
    window.scrollTo(0, 0);
  });

  document.addEventListener('click', (e) => {
    const t = e.target.closest(
      '[data-open],[data-cmp],[data-cmp-set],[data-sort],[data-preset],[data-qpill],[data-close-drawer],[data-close-modal],[data-clear-compare],[data-pair],[data-chip-filter],.seg-btn,#swap-btn,#freshness,#theme-btn,#prefs-toggle,#reset-prefs,#show-all-macs'
    );
    if (!t) return;
    if (t.matches('[data-cmp]')) {
      e.stopPropagation();
      setCompare(t.dataset.cmp, t.dataset.id);
      return;
    }
    if (t.matches('[data-cmp-set]')) {
      setCompare(t.dataset.cmpSet, t.dataset.id);
      closeDrawer();
      if (state.compare.a && state.compare.b) location.hash = '#compare';
      return;
    }
    if (t.matches('[data-open]')) {
      openDrawer(t.dataset.open);
      return;
    }
    if (t.matches('[data-sort]')) {
      const k = t.dataset.sort;
      state.browse.dir = state.browse.sort === k ? -state.browse.dir : ['name', 'price'].includes(k) ? 1 : -1;
      state.browse.sort = k;
      renderBrowse();
      return;
    }
    if (t.matches('[data-preset]')) {
      const p = PRESETS.find((x) => x.id === t.dataset.preset);
      state.prefs.preset = p.id;
      state.prefs.weights = { ...p.w };
      savePrefs();
      renderPrefs();
      renderPicks();
      return;
    }
    if (t.matches('[data-qpill]')) {
      state.prefs.quickFilter = t.dataset.qpill;
      savePrefs();
      renderPicks();
      return;
    }
    if (t.matches('[data-close-drawer]')) {
      closeDrawer();
      return;
    }
    if (t.matches('[data-close-modal]')) {
      closeModal();
      return;
    }
    if (t.matches('[data-clear-compare]')) {
      state.compare = { a: null, b: null };
      store.set('compare', state.compare);
      updateCompareUi();
      return;
    }
    if (t.matches('[data-pair]')) {
      const [a, b] = t.dataset.pair.split('|');
      state.compare = { a, b };
      store.set('compare', state.compare);
      renderCompare();
      updateCompareUi();
      return;
    }
    if (t.matches('[data-chip-filter]')) {
      state.browse.chip = t.dataset.chipFilter;
      location.hash = '#browse';
      return;
    }
    if (t.matches('.seg-btn')) {
      state.yAxis = t.dataset.y;
      $$('.seg-btn').forEach((b) => b.classList.toggle('is-on', b === t));
      renderScatter();
      return;
    }
    if (t.id === 'swap-btn') {
      state.compare = { a: state.compare.b, b: state.compare.a };
      store.set('compare', state.compare);
      renderCompare();
      return;
    }
    if (t.id === 'freshness') {
      openStatusModal();
      return;
    }
    if (t.id === 'theme-btn') {
      const cur = document.documentElement.dataset.theme || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
      const nx = cur === 'dark' ? 'light' : 'dark';
      document.documentElement.dataset.theme = nx;
      store.set('theme', nx);
      return;
    }
    if (t.id === 'prefs-toggle') {
      const panel = $('#prefs-panel');
      const open = panel.classList.toggle('is-open');
      t.setAttribute('aria-expanded', String(open));
      t.textContent = open ? 'Hide filters' : 'Adjust filters';
      return;
    }
    if (t.id === 'reset-prefs') {
      state.prefs = { ...DEFAULT_PREFS, weights: { ...DEFAULT_PREFS.weights }, musts: { ...DEFAULT_PREFS.musts } };
      savePrefs();
      renderPrefs();
      renderPicks();
      return;
    }
    if (t.id === 'show-all-macs') {
      state.prefs.budget = 5500;
      state.prefs.minRam = 0;
      state.prefs.minSsd = 0;
      state.prefs.quickFilter = 'all';
      state.prefs.musts = Object.fromEntries(MUSTS.map((x) => [x.id, false]));
      savePrefs();
      renderPrefs();
      renderPicks();
    }
  });

  document.addEventListener('input', (e) => {
    const t = e.target;
    if (t.id === 'budget-max') {
      state.prefs.budget = +t.value;
      $('#budget-out').textContent = money(+t.value);
      savePrefs();
      renderPrefs();
      renderPicks();
      return;
    }
    if (t.dataset.weight) {
      state.prefs.weights[t.dataset.weight] = +t.value;
      t.nextElementSibling.textContent = t.value;
      state.prefs.preset = 'custom';
      $$('.preset').forEach((p) => p.classList.remove('is-on'));
      savePrefs();
      renderPicks();
      return;
    }
    if (t.id === 'f-q') {
      state.browse.q = t.value;
      renderBrowse();
    }
  });

  document.addEventListener('change', (e) => {
    const t = e.target;
    if (t.id === 'pref-ram') {
      state.prefs.minRam = +t.value;
      savePrefs();
      renderPrefs();
      renderPicks();
      return;
    }
    if (t.id === 'pref-ssd') {
      state.prefs.minSsd = +t.value;
      savePrefs();
      renderPrefs();
      renderPicks();
      return;
    }
    if (t.dataset.must) {
      state.prefs.musts[t.dataset.must] = t.checked;
      savePrefs();
      renderPrefs();
      renderPicks();
      return;
    }
    const map = { 'f-lineup': 'lineup', 'f-chip': 'chip', 'f-ram': 'minRam', 'f-ssd': 'minSsd', 'f-size': 'size', 'f-retailer': 'retailer' };
    if (map[t.id]) {
      state.browse[map[t.id]] = t.value;
      renderBrowse();
      return;
    }
    if (t.id === 'f-sale') {
      state.browse.onSaleOnly = t.checked;
      renderBrowse();
      return;
    }
    if (t.id === 'browse-mobile-sort') {
      const [s, d] = t.value.split(':');
      state.browse.sort = s;
      state.browse.dir = +d;
      renderBrowse();
      return;
    }
    if (t.dataset.pick) {
      state.compare[t.dataset.pick] = t.value || null;
      store.set('compare', state.compare);
      renderCompare();
      updateCompareUi();
    }
  });

  $('#drawer-backdrop').addEventListener('click', closeDrawer);
  $('#modal-backdrop').addEventListener('click', (e) => {
    if (e.target === e.currentTarget) closeModal();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeModal();
      closeDrawer();
    }
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('tr[data-open], circle[data-open]')) {
      e.preventDefault();
      openDrawer(e.target.dataset.open);
    }
  });
}

async function init() {
  const theme = store.get('theme', null);
  if (theme) document.documentElement.dataset.theme = theme;
  bind();
  try {
    const [dataRes, refRes] = await Promise.all([
      fetch(`data/macbooks.json?ts=${Date.now()}`, { cache: 'no-store' }),
      fetch('data/reference.json'),
    ]);
    DATA = await dataRes.json();
    REF = await refRes.json();
    M = DATA.macbooks || [];
    BYID = Object.fromEntries(M.map((m) => [m.id, m]));
    scoring = createScoring(REF);
    scoring.compute(M, state.prefs.weights);
    renderFreshness();
    route();
  } catch (err) {
    $('#banner').hidden = false;
    $('#banner').textContent = `Could not load MacBook deal data (${err.message}).`;
  }
}

init();
