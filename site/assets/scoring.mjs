// Scoring engine for Nikki's MacBook Finder (0–100 scale per category).
// Tailored for everyday Microsoft Office comfort + hunting video editing + beating Apple's MSRP.

export const CATEGORIES = ['video', 'everyday', 'memory', 'display', 'portability', 'value'];

export const DEFAULT_WEIGHTS = {
  video: 25,
  everyday: 20,
  memory: 18,
  display: 10,
  portability: 7,
  value: 20,
};

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function bestRetailerOffer(m) {
  const offers = (m.offers || []).filter((o) => o.retailer !== 'apple' && o.price != null);
  const inStock = offers.filter((o) => o.in_stock !== false);
  const pool = inStock.length ? inStock : offers;
  if (pool.length) {
    return [...pool].sort((a, b) => a.price - b.price)[0];
  }
  const apple = (m.offers || []).find((o) => o.retailer === 'apple');
  return apple || (m.offers || [])[0] || {};
}

export function appleOffer(m) {
  return (m.offers || []).find((o) => o.retailer === 'apple') || null;
}

export function bestPrice(m) {
  const o = bestRetailerOffer(m);
  return o.price ?? m.apple_msrp ?? null;
}

export function savingsVsApple(m) {
  const p = bestPrice(m);
  if (p == null || !m.apple_msrp) return 0;
  return Math.max(0, m.apple_msrp - p);
}

export function createScoring(REF) {
  let M = [];
  let weights = { ...DEFAULT_WEIGHTS };

  const chipRef = (m) =>
    (REF.chips && REF.chips[m.chip_key]) || {
      gb7_st: 3200,
      gb7_mt: 15000,
      cb24_st: 170,
      cb24_mt: 950,
      metal: 50000,
      bandwidth_gbs: 120,
      media_engines: 1,
      video_index: 40,
      cores: '?',
      tier: '?',
    };

  function memoryScore(m) {
    // Unified memory matters hugely because Apple RAM is non-upgradeable and shared with GPU/video.
    // 24GB is the sweet spot for Office + 4K hunting edits; diminishing returns above 24GB.
    const ramMap = { 8: 12, 16: 54, 24: 82, 32: 90, 36: 93, 48: 98, 64: 100 };
    const ramPts = ramMap[m.ram_gb] ?? clamp((m.ram_gb / 48) * 100, 10, 100);
    // Hunting 4K video clips chew through 256GB/512GB quickly; 1TB is the sweet spot.
    const ssdMap = { 256: 18, 512: 52, 1000: 86, 1024: 86, 2000: 96, 2048: 96, 4000: 100 };
    const ssdPts = ssdMap[m.storage_gb] ?? clamp((m.storage_gb / 2000) * 100, 15, 100);
    return clamp(0.62 * ramPts + 0.38 * ssdPts, 0, 100);
  }

  function videoScore(m) {
    const c = chipRef(m);
    const chipPts = c.video_index; // 22..100
    const memPts = memoryScore(m);
    // Active cooling prevents throttling during longer 4K hunting video exports; SDXC slot avoids dongles for trail/action cam cards.
    const thermalBonus = m.active_cooling ? 7 : 0;
    const sdBonus = m.ports && m.ports.sdxc ? 5 : 0;
    return clamp(0.60 * chipPts + 0.28 * memPts + thermalBonus + sdBonus, 0, 100);
  }

  function everydayScore(m) {
    const c = chipRef(m);
    // Single-core responsiveness makes Microsoft Office, Safari/Chrome, and macOS feel instant.
    const stPts = clamp((c.gb7_st / 4004) * 100, 40, 100);
    const ramComfort = m.ram_gb >= 24 ? 100 : m.ram_gb >= 16 ? 82 : 35;
    const batteryPts = clamp(((m.battery_video_h || 16) / 24) * 100, 45, 100);
    const speakerBonus = (m.speakers || 4) >= 6 ? 8 : 3;
    const touchIdBonus = m.touch_id !== false ? 4 : 0;
    return clamp(0.42 * stPts + 0.28 * ramComfort + 0.18 * batteryPts + speakerBonus + touchIdBonus, 0, 100);
  }

  function displayScore(m) {
    const d = m.display || {};
    const panelPts =
      d.panel === 'PROLED XDR (Touch)' ? 38
      : d.panel === 'Liquid Retina XDR' ? 32
      : 16;
    const hzPts = (d.hz || 60) >= 120 ? 18 : 6;
    const nitsPts = clamp(((d.peak_nits || d.nits || 500) / 1600) * 18, 5, 18);
    const sizePts = d.size >= 16 ? 18 : d.size >= 15 ? 16 : d.size >= 14 ? 13 : 9;
    const touchBonus = d.touch ? 8 : 0;
    return clamp(panelPts + hzPts + nitsPts + sizePts + touchBonus, 0, 100);
  }

  function portabilityScore(m) {
    // MacBooks range from 2.7 lb (Air 13 / Neo) to 4.7 lb (Pro 16)
    const wPts = clamp(((5.2 - (m.weight_lb || 3.5)) / 2.6) * 100, 15, 100);
    const tPts = clamp(((0.72 - (m.thickness_in || 0.6)) / 0.30) * 100, 15, 100);
    const bPts = clamp(((m.battery_video_h || 18) / 24) * 100, 50, 100);
    return clamp(0.55 * wPts + 0.15 * tPts + 0.30 * bPts, 0, 100);
  }

  function computeAll() {
    M.forEach((m) => {
      const best = bestRetailerOffer(m);
      m.price = best.price ?? m.apple_msrp;
      m.price_retailer = best.retailer_name || 'Apple Store';
      m.savings_vs_apple = savingsVsApple(m);
      m.savings_pct = m.apple_msrp ? (m.savings_vs_apple / m.apple_msrp) * 100 : 0;

      m.s = {
        video: videoScore(m),
        everyday: everydayScore(m),
        memory: memoryScore(m),
        display: displayScore(m),
        portability: portabilityScore(m),
        value: 0,
      };

      // Capability per dollar + real discount bonus vs Apple MSRP
      const cap = 0.42 * m.s.video + 0.28 * m.s.memory + 0.20 * m.s.everyday + 0.10 * m.s.display;
      const perfPerK = m.price ? (cap / m.price) * 1000 : 0;
      const discountBoost = clamp(m.savings_pct * 1.15, 0, 28);
      m._valRaw = perfPerK + discountBoost * 0.45;
    });

    const maxV = Math.max(...M.map((m) => m._valRaw || 0), 1);
    const minV = Math.min(...M.map((m) => m._valRaw || 0), 0);
    const span = Math.max(maxV - minV, 1);
    M.forEach((m) => {
      m.s.value = clamp(25 + ((m._valRaw - minV) / span) * 75, 0, 100);
    });

    recomputeFit();
  }

  function recomputeFit() {
    const total = CATEGORIES.reduce((acc, k) => acc + (+weights[k] || 0), 0) || 1;
    M.forEach((m) => {
      m.fit = CATEGORIES.reduce((acc, k) => acc + m.s[k] * (+weights[k] || 0), 0) / total;
    });
  }

  return {
    chipRef,
    memoryScore,
    videoScore,
    everydayScore,
    displayScore,
    portabilityScore,
    compute(models, w = DEFAULT_WEIGHTS) {
      M = models;
      weights = { ...w };
      computeAll();
      return M;
    },
    fit(models, w) {
      M = models;
      weights = { ...w };
      recomputeFit();
    },
  };
}
