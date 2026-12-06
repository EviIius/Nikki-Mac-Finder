// Quick Node regression test for Nikki's MacBook Finder scoring & data schema
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createScoring, bestRetailerOffer, savingsVsApple } from './assets/scoring.mjs';

const dir = path.dirname(new URL(import.meta.url).pathname);
const ref = JSON.parse(fs.readFileSync(path.join(dir, 'data/reference.json'), 'utf8'));
const data = JSON.parse(fs.readFileSync(path.join(dir, 'data/macbooks.json'), 'utf8'));

assert.ok(Array.isArray(data.macbooks) && data.macbooks.length >= 15, 'Expected at least 15 MacBook configurations');

const scoring = createScoring(ref);
scoring.compute(data.macbooks);

const seenIds = new Set();
for (const m of data.macbooks) {
  assert.ok(m.id && !seenIds.has(m.id), `Duplicate or missing id: ${m.id}`);
  seenIds.add(m.id);
  assert.ok(ref.chips[m.chip_key], `Missing chip_key in reference.json: ${m.chip_key}`);
  assert.ok(typeof m.apple_msrp === 'number' && m.apple_msrp > 0, `Invalid apple_msrp for ${m.id}`);
  assert.ok(Array.isArray(m.offers) && m.offers.length >= 1, `Missing offers for ${m.id}`);
  const best = bestRetailerOffer(m);
  assert.ok(best.url && best.url.startsWith('https://'), `Invalid best offer url for ${m.id}`);
  assert.ok(Number.isFinite(m.fit) && m.fit >= 0 && m.fit <= 100, `Invalid fit score for ${m.id}: ${m.fit}`);
  assert.ok(savingsVsApple(m) >= 0, `Negative savings for ${m.id}`);
}

const top = [...data.macbooks].filter((m) => m.price <= 2400 && m.ram_gb >= 16).sort((a, b) => b.fit - a.fit);
console.log(`PASS: Verified ${data.macbooks.length} MacBook configs.`);
console.log('Top 3 under $2,400:');
top.slice(0, 3).forEach((m, i) => {
  console.log(`  #${i + 1} ${m.name} (${m.ram_gb}GB/${m.storage_gb}GB) — $${m.price} at ${m.price_retailer} (save $${m.savings_vs_apple} vs Apple $${m.apple_msrp}) · fit ${m.fit.toFixed(1)}`);
});
