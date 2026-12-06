# Nikki's MacBook Finder — Holiday 2026

A mobile-first, GitHub Pages website built to help Nikki find the best brand-new Christmas 2026 MacBook deal for her boyfriend — tailored for comfortable everyday Microsoft Office use and 4K hunting video editing, and benchmarked directly against Apple's June-2026 MSRP hikes.

**Live site:** https://eviiius.github.io/Nikki-Mac-Finder/

## What's Inside

| Section | What it does |
| --- | --- |
| **Top Picks** | Ranked recommendations for everyday Microsoft Office + hunting video editing, with a budget slider, RAM/SSD minimum selectors, quick thumb filter chips (iPhone-friendly), and best picks per budget tier. |
| **Deals vs Apple** | Biggest dollar and percentage savings off Apple Store MSRP, interactive Price vs. Capability best-value chart, chip price ladder, and retailer verification status. |
| **Browse All** | Full searchable, filterable catalog of brand-new MacBook Neo, MacBook Air (M4/M5), and MacBook Pro (M5, M6, M5 Pro, M5 Max, and PROLED XDR Touch) configurations. |
| **Compare** | Side-by-side A vs. B comparison with plain-English verdict, score bars, and spec-by-spec winners (including Apple MSRP savings and SD card slot / active cooling checks). |
| **Buyer's Guide** | Jargon-free guide explaining Apple's 2026 lineup, why 24GB RAM + 1TB SSD matters, why the MacBook Pro's built-in SD card slot is a game-changer for hunting cameras, and full Apple Silicon benchmarks. |

## How Prices Stay Updated

- **Zero bot-blocking Python scrapers & zero third-party trackers:** Every listing is verified directly via live browser checks against exact configuration product pages (Best Buy, Amazon M5 Air, Expercom, Abt Electronics, and Apple Store US as the MSRP reference). No blanket category links or unverified tracker prices are used.
- **Automated 2-day refresh:** Re-check live prices every two days, preserving unchanged offers while updating changed prices and appending new points to each configuration's price history chart, then commit and republish to GitHub Pages.
- **Brand-new only:** Open-box, refurbished, and third-party marketplace listings are excluded.

## Run Locally & Verify

```bash
python3 -m http.server -d site 8000   # preview locally
node site/test_app.mjs                # verify JSON schema & scoring engine
```

## Deploying to GitHub Pages

1. Push to `main`.
2. In GitHub repo **Settings → Pages → Build and deployment**, set **Source** to **GitHub Actions** (the included `.github/workflows/pages.yml` automatically deploys `site/` on every push to `main`).