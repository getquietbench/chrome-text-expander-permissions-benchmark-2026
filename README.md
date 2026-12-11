# Chrome Text Expander Permissions Benchmark (December 2026)

> **Quick Links (No Account Required)**
> - **Install Keytuck (3 MV3 Permissions)**: [Chrome Web Store (Live)](https://chromewebstore.google.com/detail/maphkimodglmfledinengelpkghggjah) · [Firefox Add-ons (Live)](https://addons.mozilla.org/en-US/firefox/addon/keytuck/)
> - **Try in Your Browser**: [No-Signup Live Sandbox](https://getquietbench.com/) · [Offline 7-Format Snippet Converter](https://getquietbench.com/tools/snippet-converter/) (TextExpander XML, Text Blaze, Espanso, Alfred, CSV, Markdown, Keytuck JSON)

Reproducible Manifest V3 permissions audit of 10 Chrome text expander and canned-response extensions. Nine listings were extracted directly from public Chrome Web Store CRX3 packages on `2026-12-09`; Keytuck `v0.1.0` (now live on [Chrome Web Store](https://chromewebstore.google.com/detail/maphkimodglmfledinengelpkghggjah) and [Firefox Add-ons](https://addons.mozilla.org/en-US/firefox/addon/keytuck/)) was audited from its `v0.1.0` release ZIP manifest.

| Extension | Version | Updated | MV | API Permissions | Host / Content Script Site Access | Broad All-URLs |
| --- | --- | --- | ---: | ---: | --- | --- |
| Magical | `3.119.2` | 2026-12-09 | 3 | 13 | `host_permissions: <all_urls>`; content scripts `http/https/file` | Yes |
| FlyMSG | `3.7.23` | 2026-09-17 | 3 | 11 | `host_permissions: *://*/*`; content scripts `<all_urls>` | Yes |
| TextExpander | `847.11` | 2026-12-08 | 3 | 9 | `host_permissions: <all_urls>`; content scripts `<all_urls>` | Yes |
| Text Blaze | `3.3.21` | 2026-11-20 | 3 | 8 | `host_permissions: <all_urls>`; content scripts `<all_urls>` | Yes |
| Typedesk | `4.1.1` | 2026-11-25 | 3 | 8 | `host_permissions: http://*/*, https://*/*`; content scripts `<all_urls>` | Yes |
| Auto Text Expander (Text Shortcuts) | `2.2.0` | 2026-11-06 | 3 | 7 | `host_permissions: *://*/*`; content scripts `<all_urls>` | Yes |
| Briskine | `8.4.8` | 2026-12-08 | 3 | 6 | `host_permissions: http://*/*, https://*/*`; content scripts `http/https` | Yes |
| Canned Replies | `3.0.0` | 2022-12-18 | 3 | 4 | `host_permissions: mail.google.com`; content scripts `http://*/*, https://*/*` | Yes |
| Free Auto Text Expander | `4.2` | 2026-07-01 | 3 | 2 | `host_permissions: []`; content scripts `<all_urls>` | Yes |
| [Keytuck](https://chromewebstore.google.com/detail/maphkimodglmfledinengelpkghggjah) (release ZIP / live `v0.1.0`) | `0.1.0` | 2026-12-08 | 3 | 3 | `host_permissions: []`; content scripts `[]` | No |

## Key Findings (Measured on `2026-12-09`)

- **Manifest version**: 10 of 10 extensions run on Manifest V3.
- **Broad site access (`has_all_urls`)**: 9 of 10 extensions request broad site access across all HTTP/HTTPS pages via `host_permissions` (`<all_urls>`, `*://*/*`, or `http://*/*` + `https://*/*`) and/or `content_scripts[].matches`.
- **API permission count**: Ranges from `2` to `13` (median `7.5`). Most extensions declaring inline keystroke triggers also request `clipboardRead` (7 of 10), `contextMenus` (8 of 10), `tabs` (6 of 10), and persistent `<all_urls>` content scripts.
- **Content-script gap**: Two extensions (`Free Auto Text Expander` and `Canned Replies`) omit `<all_urls>` from `host_permissions` yet still inject static content scripts matching `<all_urls>` or `http://*/*` + `https://*/*`. Auditing only `permissions` misses this scope.

## Reproduce in One Command

Requires Node.js 20+ (zero external npm dependencies):

```bash
node collect_cws_permissions.mjs
```

The script:
1. Downloads each public extension's CRX3 package from Chrome's public update endpoint (`clients2.google.com/service/update2/crx`), strips the CRX header, extracts `manifest.json` in memory using Node's built-in `zlib`, and resolves localized names when needed.
2. Reads the public Chrome Web Store detail page HTML for the published `Updated` date.
3. Evaluates `has_all_urls` as `true` when `permissions`, `host_permissions`, or `content_scripts[].matches` includes `<all_urls>`, `*://*/*`, `http://*/*`, or `https://*/*`.
4. Audits Keytuck `v0.1.0` from its local release ZIP (or the checked-in `keytuck-manifest-0.1.0.json` snapshot when run standalone) and writes structured results to `benchmark-data.json`.

## Detailed Permissions Breakdown

See [`benchmark-data.json`](./benchmark-data.json) for full per-extension arrays (`permissions`, `host_permissions`, `content_script_matches`, `optional_permissions`, `optional_host_permissions`, `cws_id`, `store_url`, `verification_method`, and `checked_at_utc`).

## Why Inline Triggers Require `<all_urls>` (and the On-Demand Trade-off)

Chrome extensions that expand shortcodes as you type inside any webpage (for example, typing `/sig` directly in a web form) must attach listeners to every page via `content_scripts` or broad `host_permissions`.

An alternative architecture—used by the 3-permission sample `Keytuck` (`activeTab`, `storage`, `scripting`)—opens a command palette on an explicit user shortcut (`Alt+Space` / toolbar click) and injects text into the focused element only for that invocation. That removes permanent all-site read access, at the cost of requiring an explicit invocation rather than passive keystroke watching.

Keytuck facts (as of December 2026): `30 free local snippets · $19 one-time (3 devices) · 3 MV3 permissions · always-free JSON export`.

## Open JSON Template Packs & Offline Converter

All template packs below run locally in the browser and export standard JSON compatible with Keytuck and other snippet tools via the offline converter:

- [Offline 7-Format Snippet Converter](https://getquietbench.com/tools/snippet-converter/) (TextExpander `.textexpander` XML, Text Blaze JSON/CSV/snippet, Keytuck JSON, CSV, Markdown, Espanso YAML, Alfred `.alfredsnippets` + `#pack=` URL-hash sharing)
- [Shopify Support Templates (12 templates)](https://getquietbench.com/tools/shopify-support-templates/)
- [Zendesk Support Macros (12 templates)](https://getquietbench.com/tools/zendesk-support-macros/)
- [Recruiting Outreach Templates (12 templates)](https://getquietbench.com/tools/recruiting-outreach-templates/)
- [Freelance Quote Templates (12 templates)](https://getquietbench.com/tools/freelance-quote-templates/)
- [Magical vs Text Blaze vs Keytuck (Factual Comparison)](https://getquietbench.com/guides/magical-vs-text-blaze-vs-keytuck/)

## Scope & Corrections

Vendor manifests change when extensions ship updates. Re-run `node collect_cws_permissions.mjs` to refresh `benchmark-data.json` against current Chrome Web Store packages. Open an issue or pull request with reproducible script output if any entry becomes outdated.
