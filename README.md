# Portfolify AI

**Your Portfolio. Built by AI. Ready to Impress.**

An AI-powered portfolio builder: bring a resume PDF, a reference site, or nothing at all, and leave with a published portfolio, a live editor, a shareable link, and a standalone HTML export.

Live: https://portfolify-ytqmy3en.manus.space

## Highlights

- **Four ways in** — upload a resume PDF (AI extraction), type it manually, analyse a public portfolio URL, or combine a reference URL with a resume upload (design from the site, content from the PDF).
- **Reference design engine** — a pasted URL is rendered in headless Chromium (1440×900), scrolled to load lazy content, then measured: section wrappers and headings, navigation links and position, layout system, container width, heading/body typefaces and sizes, button and card shapes, spacing rhythm, and desktop → 390 px responsive rules. The result is a visible **design blueprint** (sections, nav, layout, type, colours, components, warnings) — never a copy of the site's code, text, images or branding. The generated portfolio is rebuilt as an original theme from that blueprint; no template selection is required. Four optional combinations follow: keep the measured design, keep the layout with another palette (ink & gold, paper & rust, navy & brass, forest & sand), apply the reference's style to any Portfolify template structure, or customise it in the editor. If sections or navigation cannot be read, the blueprint says so and falls back to heading-based inference instead of claiming a full analysis.
- **3,909 rooms** — five hand-built layout engines recomposed across 48 palettes, eight type systems and four corner styles, with search, filters, "show more" and "surprise me" in the wizard, editor and dashboard.
- **Template marketplace** — step 3 of the wizard is a Figma-Community-style browser of **20 curated, hand-composed templates** (Atlas, Monograph, Terminal-01, Prism, Ledger, Studio Grid, Cobalt, Paper Trail, Signal, Lumen, Dataframe, Frame, Harbor, Neon Ledger, Quill, Circuit, Atelier, Northwind, Aperture, Index). Each is a genuinely different layout recipe — hero style, navigation (top/rail/side/floating/none), heading treatment, project grid, skills treatment and section order — not a recolour. Search, 10 category filters, 10 style filters, sort by featured/popular/newest/A–Z, favourites (persisted locally) and a preview modal with desktop and mobile renders plus design specs. "Use this template" keeps every entered field and switches the generated portfolio to that layout.
- **Your own palettes** — build one in the palette studio (three colour pickers plus a live preview) or capture it straight from a design: an inspiration card, an analysed reference site, or any screenshot you upload. Each palette adds 96 dark or 64 light rooms to the live gallery, badged "Custom" and filterable with "My palettes".
- **Profile photo** — upload a portrait at step 1 or in review; it is cropped square, downscaled and rendered beside the headline in the themes that use a portrait.
- **Live inspiration feed** — real portfolios sampled from the public [developer-portfolios](https://github.com/emmabostian/developer-portfolios) directory, screenshotted, palette-matched to a theme, searchable, and one click from "use this look".
- **Review-first editing** — every extracted field is editable, addable and removable; the extraction prompt forbids inventing employers, dates, metrics or awards.
- **Visual editor** — live canvas with desktop (1280 px), tablet (834 px) and mobile (390 px) previews, drag-and-drop section order plus up/down controls, hide/show, remove and re-add any section, undo/redo with Ctrl+Z / Ctrl+Shift+Z, accent colour, heading and body typefaces, six background presets or any custom colour with automatic light/dark text contrast, corner radius, text scale and autosave to browser storage (with published copies kept in sync).
- **PDF résumé export** — one click renders a real A4 PDF from the portfolio (name, contact, profile, skills, projects, experience, education, certifications, achievements), generated server-side with ReportLab, theme-accented and downloadable — not a print dialog.
- **Publishing** — real shareable URLs with update and unpublish, plus a standalone single-file HTML export that works offline (and falls back to the hosted API for server features).
- **Portfolio score** — every portfolio is graded out of 100 across story, proof, credentials, contact and structure, with the fixes that recover the most points. Deterministic: it reads only what you wrote, and runs the same way on the server for the public badge.
- **Job-posting match** — paste a real posting and see which named requirements you already cover, which you do not, and the words worth adding where they are true. Missing skills can be added to the portfolio in one click.
- **Share kit** — a live score badge that re-scores itself (`/api/badge/<slug>.svg`), a README embed snippet, and a print-ready QR code (`/api/qr/<slug>.png`) for résumés and slides.
- **No accounts** — drafts live in browser storage.

## Stack

| Layer | Technology |
| --- | --- |
| Frontend | Preact 10 + esbuild, plain CSS design system |
| Backend | FastAPI (Python 3.12) |
| Storage | MySQL via PyMySQL (TLS for remote hosts) |
| AI | OpenAI-compatible chat completions (server-side credentials only) |
| Media | Pillow for palette extraction, Playwright/Chromium for screenshots |

## Project layout

```
build.mjs                 esbuild bundle + content-hashed assets + single-file export
frontend/
  src/main.jsx            routes: landing, dashboard, wizard, editor, previews
  src/components/         Landing, Dashboard, Wizard, Editor, Portfolio layouts,
                          ThemeGallery, Inspiration, Editors, Icons
  src/lib/themeEngine.js  palettes, fonts, radii, engines → 3,904 generated rooms
  src/lib/customPalettes.js  user palettes, persisted locally, expanded into rooms on the fly
  src/lib/imagePalette.js    colour-cube extraction from uploaded screenshots
  src/lib/themes.js       5 signature themes + resolveDesign/themeById
  src/portfolio.css       layout CSS driven by palette variables
  src/styles.css          app design system
server/
  main.py                 FastAPI app: extract, analyze, publish, inspiration, analytics
  db.py                   PyMySQL storage with certifi TLS
  inspiration.json        feed manifest (generated)
  static/inspiration/     portfolio screenshots (generated)
scripts/sync_inspiration.py  refresh the inspiration feed
```

## Local development

```bash
npm ci
node build.mjs                  # builds dist/ and "Portfolify AI.html"

pip install -r server/requirements.txt
uvicorn server.main:app --reload --port 3000
```

Open http://localhost:3000.

### Environment

| Variable | Purpose |
| --- | --- |
| `OPENAI_API_KEY`, `OPENAI_API_BASE`, `PF_MODEL` | AI extraction, assistant and reference analysis |
| `MYSQL_HOST`, `MYSQL_PORT`, `MYSQL_USER`, `MYSQL_PASSWORD`, `MYSQL_DATABASE` | Publishing storage |

Without AI credentials the app runs in a clearly labelled local-heuristics / demo mode rather than pretending to be a model.

## Scripts

```bash
python3 scripts/sync_inspiration.py --count 36   # refresh the inspiration feed
node build.mjs                                   # rebuild bundles
```

The sync script fetches the directory README, samples entries, screenshots each site (1440×900), extracts the dominant palette, maps it to the nearest generated theme and rewrites `server/inspiration.json`. Dead links, blank screenshots and the directory's own site are skipped.

## Deployment

The included `Dockerfile` builds the frontend in a Node stage and runs the FastAPI app on `$PORT` (default 3000). Health check: `GET /api/health`.

## License

Private project — all rights reserved by the author.

## How publishing works

`POST /api/publish` creates or updates a public page at `/p/{slug}`. The first publish returns a random `editKey`; the browser stores it with the portfolio and must send it on every later update or unpublish. A different key is rejected (`409` on publish, `403` on unpublish), so nobody can overwrite or remove a link they do not own. The key is never written into the public data blob.

If a browser loses its key (cleared storage, new device), the app publishes to a fresh address instead of failing; the old page stays online until it is reclaimed with its original key.

See [docs/QA-AUDIT.md](docs/QA-AUDIT.md) for the full quality audit and backlog.

## Portfolio score and job match

`server/scoring.py` holds both features. Scoring is rule-based, not model-generated, so the same portfolio always gets the same number and a public badge never needs to leak content:

| Category | Points | What it checks |
| --- | --- | --- |
| Story & clarity | 25 | headline length, one-line intro, About depth |
| Proof of work | 30 | project count, detailed descriptions, stack/link, one real role |
| Credentials | 15 | skills, certifications, achievements |
| Contact & identity | 15 | valid email, photo, location plus a link |
| Structure | 15 | visible sections, contact section, education |

Job matching extracts named technologies and capitalised terms from the posting, weights them by how often they appear, and compares that against the portfolio text. A missing term caps the score at 99 so a full match is never claimed falsely.

Endpoints: `POST /api/score`, `POST /api/match`, `GET /api/badge/{slug}.svg`, `GET /api/qr/{slug}.png` (rate-limited, published-slug only for the last two).

## Quality setup

- `npm run lint` — ESLint (no errors allowed; warnings capped).
- `npm test` — 13 API contract tests (publish ownership, XSS escaping, SSRF guard, size limits, bot filtering, backups, sitemap, headers) using an in-memory store, no database needed.
- `npm run test:e2e` — Playwright smoke tests (landing, keyboard access to theme cards, dashboard hydration, settings, mobile overflow). Start the server first; set `PF_E2E_PUBLISH=1` to include the publish round-trip.
- `.github/workflows/ci.yml` runs lint + build, API tests and browser tests on every push.

## Storage and durability

- Drafts live in **IndexedDB** (with a localStorage migration path and a localStorage fallback for restricted browsers). A failed write raises a visible banner with a one-click export instead of silently losing work.
- Published pages live in MySQL. Each one is protected by an edit key that only the author's browser holds.
- **Backup & sync** (Settings): an optional server-side copy under a private sync code — the account substitute, since there is no sign-up or email step.

## Security

- Ownership checks on publish/update/unpublish (409 / 403), rate limits on every write endpoint.
- SSRF-guarded reference fetching (per-redirect checks, private/loopback/link-local ranges blocked, 8 s static timeout, 1.5 MB cap, 4 redirects; the browser pass is time-limited to 25 s and aborts media/font downloads).
- XSS-safe public pages (`</` escaped in the injected payload, escaped meta tags) plus a restrictive CSP, nosniff, frame and referrer policies.
- Analytics stores only referrer host + timestamp (no IPs, no cookies), filters bots, prunes raw rows after 180 days, and never exposes other customers' names.

## SEO and sharing

- `/sitemap.xml` (landing + every published portfolio), `/robots.txt`.
- Per-portfolio Open Graph/Twitter tags with a **generated 1200×630 social card** at `/api/og/{slug}.png` (theme accent, name, title).
