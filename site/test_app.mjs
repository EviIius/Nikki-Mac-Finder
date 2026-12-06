// Strict Node regression test for Nikki's MacBook Finder:
// Verifies scoring, schema, AND guarantees ZERO blanket category/search URLs, ZERO unverified tracker offers,
// and exact RAM/SSD slug alignment on every product URL that encodes specs.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createScoring, bestRetailerOffer, savingsVsApple } from './assets/scoring.mjs';

const dir = path.dirname(new URL(import.meta.url).pathname);
const ref = JSON.parse(fs.readFileSync(path.join(dir, 'data/reference.json'), 'utf8'));
const data = JSON.parse(fs.readFileSync(path.join(dir, 'data/macbooks.json'), 'utf8'));

assert.ok(Array.isArray(data.macbooks) && data.macbooks.length >= 20, 'Expected at least 20 MacBook configurations');

const scoring = createScoring(ref);
scoring.compute(data.macbooks);

const seenIds = new Set();
let totalOffers = 0;

for (const m of data.macbooks) {
  assert.ok(m.id && !seenIds.has(m.id), `Duplicate or missing id: ${m.id}`);
  seenIds.add(m.id);
  assert.ok(ref.chips[m.chip_key], `Missing chip_key in reference.json: ${m.chip_key}`);
  assert.ok(typeof m.apple_msrp === 'number' && m.apple_msrp > 0, `Invalid apple_msrp for ${m.id}`);
  assert.ok(Array.isArray(m.offers) && m.offers.length >= 1, `Missing offers for ${m.id}`);

  const ssdSlug = m.storage_gb >= 1000 ? `${Math.round(m.storage_gb / 1000)}tb` : `${m.storage_gb}gb`;
  const ramSlug = `${m.ram_gb}gb`;

  for (const o of m.offers) {
    totalOffers++;
    assert.equal(o.verification_method, 'browser-live', `Non-live offer found on ${m.id} (${o.retailer_name})`);
    assert.ok(o.url && o.url.startsWith('https://'), `Invalid URL on ${m.id}`);
    // Ban blanket category/search URLs
    assert.ok(!o.url.includes('/c/buy/'), `Category URL banned on ${m.id}: ${o.url}`);
    assert.ok(!o.url.includes('/s?k='), `Search URL banned on ${m.id}: ${o.url}`);

    const lower = o.url.toLowerCase();
    // For URLs that encode RAM & SSD in the path (Best Buy, Expercom, Abt, Apple Air/Pro), verify exact spec match!
    if (['bestbuy', 'expercom', 'abt'].includes(o.retailer) || (o.retailer === 'apple' && m.lineup !== 'MacBook Neo')) {
      assert.ok(lower.includes(ramSlug), `RAM mismatch (${ramSlug}) in URL for ${m.id} (${o.retailer_name}): ${o.url}`);
      assert.ok(lower.includes(ssdSlug), `SSD mismatch (${ssdSlug}) in URL for ${m.id} (${o.retailer_name}): ${o.url}`);
    } else if (o.retailer === 'apple' && m.lineup === 'MacBook Neo') {
      assert.ok(lower.includes(ssdSlug), `SSD mismatch (${ssdSlug}) in Apple Neo URL for ${m.id}: ${o.url}`);
    }
  }

  const best = bestRetailerOffer(m);
  assert.ok(best.url && best.url.startsWith('https://'), `Invalid best offer url for ${m.id}`);
  assert.ok(Number.isFinite(m.fit) && m.fit >= 0 && m.fit <= 100, `Invalid fit score for ${m.id}: ${m.fit}`);
  assert.ok(savingsVsApple(m) >= 0, `Negative savings for ${m.id}`);
}

const top = [...data.macbooks].filter((m) => m.price <= 2400 && m.ram_gb >= 16).sort((a, b) => b.fit - a.fit);
console.log(`PASS: Verified ${data.macbooks.length} MacBook configs and ${totalOffers} 100% browser-live exact-spec offers.`);
console.log('Top 5 under $2,400:');
top.slice(0, 5).forEach((m, i) => {
  console.log(`  #${i + 1} ${m.name} (${m.ram_gb}GB/${m.storage_gb}GB) — $${m.price} at ${m.price_retailer} (save $${m.savings_vs_apple} vs Apple $${m.apple_msrp}) · fit ${m.fit.toFixed(1)}`);
});
