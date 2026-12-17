# Chrome Text Expander Privacy & Permissions Audit (2026)

[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)

A **zero-dependency, reproducible Manifest V3 CRX3 permissions auditor** and public benchmark of 10 Chrome text expander / canned response extensions, paired with an anonymized analysis of **377 public 1–2★ Chrome Web Store reviews**.

> **Transparency & Disclosure:** This open-source audit repository is maintained by **Quietbench**, maker of [Keytuck](https://getquietbench.com/keytuck). Every figure below is computed directly from public Chrome Web Store CRX3 packages (`manifest.json`) and public store reviews. Run `audit-crx.mjs` yourself to verify any extension. Site access reflects what an extension is *permitted* to read or inject by its manifest—we did not inspect private network traffic.

---

## Key Measured Findings (Audited Dec 9–11, 2026)

- **9 of 10** extensions declare broad site access (`<all_urls>`, `*://*/*`, or `http://*/*` + `https://*/*`) via `host_permissions` or static `content_scripts`.
- **Median API permissions:** `7.5` (range `2` to `13`).
- **The Hidden Content-Script Gap:** **2 of 10** extensions omit broad patterns from `host_permissions` (empty or Gmail-only), yet still inject static `content_scripts` across `<all_urls>` or `http/https` on every webpage.
- **377 public 1–2★ reviews** across Magical (`314`), Scribe (`32`), Text Blaze (`19`), and TextExpander (`12`) cluster around paywall cutbacks (`30.2%`), broken triggers/form conflicts (`30.0%`), intrusive AI popups (`14.3%`), forced account sign-ups (`11.1%`), and privacy/banking interference (`10.9%`).

---

## 10-Extension CRX3 Manifest V3 Permission Matrix

| Extension | Version (Checked) | API Perms | `host_permissions` | Static `content_scripts` | Broad All-Site? | Risk Tier |
| :--- | :--- | :---: | :--- | :--- | :---: | :--- |
| **Magical** | `3.119.2` (2026-12-09) | `13` | `<all_urls>` | `http://*/*`, `https://*/*`, `file:///*`, Sheets | **Yes** | `BROAD_SITE_ACCESS` |
| **FlyMSG** | `3.7.23` (2026-09-17) | `11` | `*://*/*` | `<all_urls>`, Google Docs, Outlook | **Yes** | `BROAD_SITE_ACCESS` |
| **TextExpander** | `847.11` (2026-12-08) | `9` | `<all_urls>` | `<all_urls>`, SSO/app domains | **Yes** | `BROAD_SITE_ACCESS` |
| **Text Blaze** | `3.3.21` (2026-11-20) | `8` | `<all_urls>` | `<all_urls>` | **Yes** | `BROAD_SITE_ACCESS` |
| **Typedesk** | `4.1.1` (2026-11-25) | `8` | `http://*/*`, `https://*/*` | `<all_urls>` | **Yes** | `BROAD_SITE_ACCESS` |
| **Auto Text Expander** | `2.2.0` (2026-11-06) | `7` | `*://*/*` | `<all_urls>`, Google Docs | **Yes** | `BROAD_SITE_ACCESS` |
| **Briskine** | `8.4.8` (2026-12-08) | `6` | `http://*/*`, `https://*/*` | `http://*/*`, `https://*/*` | **Yes** | `BROAD_SITE_ACCESS` |
| **Canned Replies** | `3.0.0` (2022-12-18) | `4` | `https://mail.google.com/*` | `http://*/*`, `https://*/*`, Gmail | **Yes** | **`HIDDEN_GAP`** |
| **Free Auto Text Expander** | `4.2` (2026-07-01) | `2` | `[]` *(none)* | `<all_urls>` | **Yes** | **`HIDDEN_GAP`** |
| **Keytuck** *(Quietbench)* | `0.2.1` *(0.1.0 audited, same 3 perms)* | `3` | `[]` *(none)* | `[]` *(none)* | **No** | **`MINIMAL_LOCAL`** |

Full structured dataset: [`data/benchmark-2026-12.json`](data/benchmark-2026-12.json).

---

## 377 Public 1–2★ User Review Pain Clusters (Dec 11, 2026 Sample)

Sample: `377` English 1–2★ reviews (`287` one-star, `90` two-star) across Magical (`314`), Scribe (`32`), Text Blaze (`19`), and TextExpander (`12`). Author identifiers are stripped. Reviews may match more than one category.

| Rank | User Complaint Theme | Matches | Share of 377 |
| :---: | :--- | :---: | :---: |
| 1 | Paywalls / cut free limits / price hikes | `114` | `30.2%` |
| 2 | Broken triggers / form conflicts / update regressions | `113` | `30.0%` |
| 3 | Intrusive AI popups / floating overlays | `54` | `14.3%` |
| 4 | Forced account sign-up to use or export | `42` | `11.1%` |
| 5 | Privacy / broad site access / banking login interference | `41` | `10.9%` |
| 6 | Subscription cancellation friction / unresponsive support | `30` | `8.0%` |
| 7 | Export lock-in / lost template libraries | `27` | `7.2%` |

Structured review summary & anonymized quotes: [`data/reviews-summary-377.json`](data/reviews-summary-377.json).

---

## Reproduce the Audit Locally (Zero Dependencies, Node 20+)

```bash
# Run unit tests & verify benchmark summary math
npm test

# Re-verify the committed 10-extension benchmark dataset
node audit-crx.mjs --verify-benchmark

# Inspect any local manifest.json
node audit-crx.mjs --manifest path/to/manifest.json

# Inspect any local .zip or .crx extension package
node audit-crx.mjs --zip path/to/extension.zip

# Fetch and audit any public Chrome Web Store extension live by its 32-char ID
node audit-crx.mjs --cws iibninhmiggehlcdolcilmhacighjamp
```

---

## Interactive Web Checker & Offline Migration

- Interactive 10-extension privacy lookup: `https://getquietbench.com/tools/extension-privacy-checker/`
- 100% offline 7-format snippet converter (Magical, Text Blaze, TextExpander, Espanso, PhraseExpress, Alfred, Markdown): `https://getquietbench.com/tools/snippet-converter/`

## License

[MIT](LICENSE)
