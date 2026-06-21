# LoroPlanner — Case Study Data Dossier

> **Purpose:** Source-of-truth data + facts for the LoroPlanner case study (portfolio piece for freelance fullstack + AI engineering work).
> **Deliverable format chosen:** Polished Markdown + exported PDF.
> **Audience:** Balanced — skimmable outcomes for non-technical founders up top; technical depth below for CTOs/leads.
> **Confidentiality:** "Most, but sanitize." Show architecture, screenshots, metrics, representative code. Hide secrets, internal URLs, exact agent prompts.
> **Status:** Data-gathering complete. This file is the dossier + proposed outline. Final case study not yet written.

---

## 0. One-line positioning (the hook)

> *A solo engineer built a production-grade, AI-assisted travel platform — ~11 Go microservices, two TypeScript/React frontends, and a custom AI content pipeline (a 80+-tool MCP server + an in-product "Populate with AI" feature) that generated 1,400+ attractions with full 12-language structured data — then shipped it live at loroplanner.com with a human-in-the-loop review workflow.*

The distinctive claim for freelance clients: **not "I used AI to code faster," but "I engineered an AI system that produces real production content at scale — and I know exactly where to trust it and where to put a human in the loop."** That last part (judgment about AI's limits) is what separates a senior AI engineer from a prompt hobbyist in 2026.

---

## 1. Project facts (verified from the codebase)

| Item | Detail |
|---|---|
| Live URL | loroplanner.com (customer), `api.loroplanner.com` (GraphQL — internal, sanitize) |
| Built by | Solo founder/engineer (fullstack + AI pipeline + content strategy) |
| Timeline | **June 2025 → March 2026 (~10 months), solo, ~40 h/week.** Slower at first, accelerating over time. |
| Domain | Travel planning with **pre-calculated total trip cost** (accommodation + food + transport + attraction tickets) shown *before* date selection |
| Core idea | "Lego-block" architecture: atomic units (attractions, cities, transport, regional cost data) assembled into city-day → multi-city-day → multi-day itineraries |
| Languages | 12 (EN, DE, ES, FR, IT, JA, KO, PL, PT, RU, TR, ZH) at the DB level |
| Coverage (published) | **3 French regions live: Centre-Val de Loire, Île-de-France, Normandy** → **193 cities, 816 attractions, 386 itineraries published.** |
| Coverage (pipeline) | **Bretagne + Hauts-de-France** generated & near-ready (not yet published). Admin holds **1,426 attractions total** (published + draft) — i.e. roughly the published 816 plus ~610 in review. |
| Ops cost | **~$70/month idle infra** ($50 AWS backend + $20 Vercel serving *thousands* of pages). **AI cost is on-demand only** — incurred while generating content, **$0 when idle.** *(This is a headline efficiency stat — see framing in §6.)* |
| Contact (for now) | levriabov12345678@gmail.com (owner will finalize name/brand/contact later) |

---

## 2. The three narrative threads

The case study should braid three proof-threads. Each answers a different buyer question.

1. **"Can you architect real backend systems?"** → The Go microservices platform (§3).
2. **"Can you build and ship polished product UX?"** → The two frontends (§4).
3. **"Can you build AI systems, not just call an API?"** → The agentic content factory (§5). **← lead with this; it's the differentiator.**

Plus a meta-thread: **"Can one person actually ship?"** → Yes, end-to-end, live (§6 outcomes).

### Emphasis weighting (owner decision)

Target freelance work, in priority order: **(1) AI agents / automation** *(lead — strongest, most unique)*, **(2) Fullstack product MVPs** *(the shipped-solo story)*, **(3) Go / backend / microservices** *(the platform depth)*. The case study should foreground the AI agent system, then prove "can ship a real product solo," with backend rigor as the credibility backbone. De-prioritize (but don't drop) the SEO/content-platform angle.

---

## 3. Backend — Go microservices platform (verified)

**Stack:** Go 1.21+, gRPC (inter-service), GraphQL BFF (client-facing), PostgreSQL 15 + JSONB, Redis, AWS SQS, OpenTelemetry. Codegen via `buf` (proto), `sqlc` (SQL→Go), `gqlgen` (GraphQL). Docker, K8s-ready.

**Services (~11, all implemented):**

| Service | Responsibility |
|---|---|
| `graphql/` | GraphQL gateway / BFF — aggregates all services, dataloaders, caching |
| `geography/` | Countries, macroregions, regions, subregions, cities, languages, currencies, prices |
| `attractions/` | Attractions, tags, visitor categories, ticket pricing |
| `itiniaries/` | City-day / multi-city-day / multi-day itinerary orchestration + **cost engine** |
| `transport/` | Transport nodes, routes, segments, lines; public/car/taxi/bike pricing |
| `pictures/` | Image management + metadata (Unsplash/Wikimedia sourcing) |
| `maps/` | Mapping / geocoding |
| `translator/` | Translation service |
| `ai-gateway/` | AI service integration (assistant features) |
| `seo/` | SEO metadata + structured-data generation |
| `support/` | Support / feedback |

Plus shared loader libs (`base-loader`, `geography-loaders`, `attraction-loader`, `transport-loader`, `itiniaries-loader`, `pictures-loader`, `articles-loader`) and matching `-proto` contract repos.

### 3a. The cost-calculation engine (a centerpiece — show this)

Location: `itiniaries/internal/service/itinerary/` (`populate_itinerary.go`, `helpers_simple.go`). Tested (11 `_test.go` files incl. `example_calculation_test.go`, `get_city_prices_test.go`, `convert_currency_test.go`, `food_multiplier_test.go`).

Hierarchical "lego" aggregation:
- **Level 1 — City-day:** entrance fees + local transport (on-foot/car/transit) pre-calculated & stored.
- **Level 2 — Multi-city-day:** aggregates city-days + inter-stop transport.
- **Level 3 — Multi-day trip:** `PopulateItinerary()` collects all cities → determines **main currency** (country with most days) → fetches exchange rates → computes:
  - **Accommodation:** per-day × days, by tier (hostel→5★), with **city→region→country price fallback**.
  - **Food:** per-meal × daily meal weights × days, by style (supermarket→good restaurant).
  - **Local transport:** summed from sub-itineraries (on-foot/car/transit).
  - **Inter-city transport:** car (fuel/L × consumption × distance + tolls), public (recommended/cheapest), taxi (rate/km), car rental.
  - **Entrance fees:** summed across all attractions.
  - Sets availability flags (`byCarOnly`, `byPublicTransitOnly`).
- **No hardcoded prices** — everything from loaders; currency normalized at aggregation points (direct → reverse → via EUR fallback).

### 3b. Engineering depth worth highlighting

- **Caching sophistication:** Redis typed-cache adapter (prevents double-marshaling), per-entity TTLs (Country 5m … Language 24h, Route 1h), **single-flight cache-stampede protection**, batch get/set, `DeleteByPrefix` invalidation, transport-loader **multi-strategy caching** per route type.
- **APQ (Automatic Persisted Queries)** in the GraphQL layer (Redis-backed) — reduces payload on repeat queries.
- **Query complexity limiting**, request-size limiting, rate limiting, CORS/security headers.
- **Request-scoped dataloaders** via factory pattern over **pooled gRPC connections** (Min 2 / Max 20, health-checked, max-age 1h) — avoids N+1 and connection leaks.
- **Observability:** OpenTelemetry traces + metrics + logs (OTLP), custom metrics (`itinerary_create_success_total`, gRPC call-duration histograms), `otelslog` structured logging.
- **Health checks:** `/health`, `/live`, `/ready` with per-component status (Redis roundtrip, gRPC connection state), critical vs non-critical degradation → correct HTTP codes.
- **Testing:** Testcontainers (`postgres:15-alpine`) for integration tests; isolated DB per test with truncate-between.
- **DB design:** custom enums, JSONB/per-language translation columns, `TEXT[]` geography arrays with **GIN indexes**, conditional/composite indexes, numbered up/down migrations.

---

## 4. Frontend — two apps (verified; more complete than old docs claim)

> ⚠️ Old pitch docs say the customer app is "5% complete." **This is stale.** Actual: customer ~70%, admin ~85%. Use the real numbers.

### 4a. Customer app — `next-js-client/` (live)

- **Next.js 16.1.6, App Router, React 19.1.1, TypeScript (strict), Tailwind 3.** Apollo Client 3.13 + GraphQL codegen (typed hooks). `next-intl` for i18n.
- **53 page files, 129 components, 182 TSX total.** 46 dynamic page types.
- **Page taxonomy:** country / macroregion / region / subregion / city / attraction / city-day-itinerary / multi-city-day-itinerary / multi-day-itinerary (+ list/collection variants), all under `[locale]`.
- **Cost UX (the product's soul):** `ItineraryCostSummary.tsx`, `PriceDisplay.tsx`, `useItineraryCostSummary()` hook. User-adjustable parameters (stored in localStorage, no login): **hotel tier, food style, transport mode, traveller count**, with **live currency conversion** (`CurrencyContext`). Per-person vs single-traveller pricing.
- **SEO:** dynamic `generateMetadata()` per page, JSON-LD (`StructuredData.tsx`), **27 dynamic XML sitemaps**, dynamic `robots.ts`, locale routing (5 locales live: en/ru/fr/de/zh; 12 message files prepared).
- **Maps:** country/region/macroregion interactive maps + mini-maps (Mapbox GL).
- **MVP posture:** read-only, local-preference storage, no registration (intentional until traction).

### 4b. Admin SPA — `admin/`

- **React 19.1, MUI v7, Vite 6, React Router v7, Apollo 3.13 + codegen, React Hook Form + Zod.** 576 TSX files.
- **Visual route builder** (`data/cityDayItineraries/create/components/ItineraryBuilder.tsx`, ~403 lines): sequence attractions via `useFieldArray`; **auto time recalculation** across the day (start + durations + breaks + inter-stop transport); **live cost totals** (`SummarySection.tsx`) picking recommended tickets + best transport mode by distance; `TransportBlock.tsx` auto-routes between attractions (`useFindOrCreateTransportBetweenAttractions`) incl. auto return-to-center leg; live `ItineraryMap.tsx`.
- **CRUD for 23 entity types**, consistent structure (list/create/edit/view + queries/mutations/hooks/fragments).
- **Shared component library** (`components/common/`, 35 files): form layouts, translation displays, status/boolean chips, SEO editor, map viewers.
- **i18n:** en/ru with typed translation keys.
- **Publish/preview workflow:** draft → "ready to publish" → publish, with archive/unpublish; status chips.

---

## 5. The AI content pipeline — the differentiator (lead with this)

> **Owner correction (important — this supersedes the original multi-agent framing).** The final, shipped pipeline is **single-agent + human-in-the-loop**, not multi-agent. A sophisticated subagent/orchestration system was *built and tried*, then **deliberately abandoned** because it was slow and hallucinated. The honest evolution story is *more* impressive than the original pitch, because it shows engineering judgment about AI's real limits. Frame it that way.

This is what most engineers cannot show: a custom AI system that produced **1,400+ attractions** of structured, 12-language, costable content that's live in production — plus the judgment to know where to *stop* trusting the model.

### 5a. What actually ships (the production pipeline)

```
HUMAN INPUT:  just the entity name  (e.g. an attraction, city, itinerary)   ← that's the entire human input
        │
        ▼
   ONE command  →  ONE Claude Opus run, fully autonomous for 10–25 minutes
        │          • researches the entity (web)
        │          • fills EVERY field: 12-language name + descriptions, tickets,
        │            visitor-kind discounts, timetable, coordinates, tags, facts
        │          • writes it all via MCP tools, marks status = "ready for review"
        ▼
   Custom 80+-tool MCP server  ──>  typed GraphQL API  ──>  Go services  ──>  Postgres
        │
        ▼
   LIGHT HUMAN PASS in admin  ──>  open the (large) form, spot-check, flip status
        │                          (occasionally add a picture/Google rating or fix a
        │                           conflicting hours/ticket field) → "ready to publish"
        ▼
   PUBLISH  ──>  live on loroplanner.com in 12 languages
```

- **Input is one name. Output is a complete, publishable, 12-language entity.** The human types essentially nothing else; the command runs **10–25 minutes** unattended and returns a fully populated record marked **ready for review**. This effort asymmetry is the headline: *minutes of autonomous work per entity, ~1,400+ entities, near-zero per-entity human authoring.*
- **One model call does the whole entity.** No agent hand-offs. Opus returns a complete, schema-shaped object in a single run.
- **The model never touches the DB directly** — it writes through the **custom 80+-tool MCP server** (`mcp-server/`: TypeScript, Apollo GraphQL client, `graphql-codegen` for type safety, multi-env, JWT auth, fail-closed on error). Everything is a **typed, validated API call**, not free-text dumped into a database.
- **The human pass is intentionally light** — usually just opening the form, a spot-check, and a status change to *ready to publish*; sometimes adding a picture/rating or fixing a field where sources conflict (see §5d). Status flow: **ready for review → ready to publish → published.** The point: the generation is trusted enough that review is fast, while a human still gatekeeps the data-quality-sensitive fields.

### 5b. Why multi-agent was dropped (the senior-engineer lesson)

A full subagent system exists in the repo (`cityCreator`, `attractionCreator`, `expert-reviewer`, `translator`, `web-searcher`, model-tiered haiku/sonnet) — evidence of real orchestration design. **In practice it was slow, hallucination-prone, and ineffective**, so it was retired in favor of the single-Opus pass + human review.

This is a **strong** freelance signal, not a weakness: *"I built the sophisticated thing, measured it, and chose the simpler, more reliable architecture."* It's the antidote to AI-hype — exactly what a paying client wants from someone they're trusting with an AI budget. The validation rules that the `expert-reviewer` agent encoded (price hierarchies, realistic ranges, coordinate bounds, official-source-only verification, per-language script checks) didn't go to waste — they live on as **domain constraints baked into the generation prompts and the human review checklist.**

### 5c. Domain logic encoded in the commands (not just "ask the model")

The commands are specifications, not one-liners. E.g. `createCityDayItinerary`: intensity from attraction count (1–3 calm / 4–6 average / 7+ intensive); start time from the first attraction's opening hours; visit durations from `minutesToVisitAverage` with type-based defaults; tag dedupe against a canonical registry; **SEO titles authored per language** (intent-matched, <60 chars, not literal translation); **descriptions written natively per language** with explicit anti-cliché style rules + in-prompt good/bad examples; final read-back verification.

### 5d. The honest hard problem — data quality (feature this; it builds trust)

The real limiter on full automation **isn't the model — it's the source data.** For long-tail small attractions, **timetables and ticket prices conflict across sites — sometimes even between different pages of the same official site.** No amount of agent cleverness fixes contradictory ground truth. So the pipeline is explicitly designed around it: AI produces a complete first draft fast; a human verifies the high-variance fields (hours, tickets, discounts) against the official source before publishing.

Putting this *in* the case study is a credibility multiplier: it shows the owner understands data provenance and designs for it, rather than pretending AI output is ground truth.

### 5e. Why this is strong portfolio material (summary)

- Real modern AI-engineering stack: **MCP tool design, typed-API generation, prompt-as-spec, guardrails/validation, human-in-the-loop curation** — shipped, at 1,400+ entities.
- Demonstrated **judgment**: built multi-agent, measured it, chose reliability.
- Demonstrated **honesty about limits**: designs around data-quality reality instead of over-claiming autonomy.
- Throughput: ~10 months solo took coverage from zero to **3 published regions + 2 in review (1,426 attractions generated)** — a content volume that would take a human team many months.

---

## 6. Outcomes / metrics (collect real numbers — see §8)

Confirmed metrics to feature (all real):
- **Published:** 3 French regions (Centre-Val de Loire, Île-de-France, Normandy) → **193 cities, 816 attractions, 386 itineraries.**
- **In review:** Bretagne + Hauts-de-France generated; **1,426 attractions total** in admin (published + draft).
- **12 languages** in the data model; 5 locales live on the customer site (en/ru/fr/de/zh).
- **Built solo in ~10 months** (Jun 2025 – Mar 2026, ~40 h/week).
- **Engineering scale:** ~11 Go services, 80+ MCP tools, ~576 admin TSX files, 182 customer TSX files, 27 sitemaps, 23 admin-managed entity types.
- **Cost efficiency:** ~$70/mo idle infra; AI pay-per-use (see below).
- *(Optional, if available):* traffic/SEO numbers (indexed pages, GSC impressions) — even modest real numbers beat big fake ones.

### The cost-efficiency headline (confirmed by owner — use this prominently)

> **~$70/month to run a multilingual platform serving thousands of pages** — $50 AWS (backend) + $20 Vercel (frontend). **AI inference is pay-per-use: it costs money only while generating new content and is $0 while idle.**

Framing for the case study: this proves **cost-conscious architecture**, not just "it works." For a freelance client the message is *"I build systems that are cheap to operate, and I treat AI as an on-demand tool, not an always-on cost center."* Pairs naturally with the model-tiering decision (haiku for mechanical work, sonnet only for review) in §5c — same theme: spend where it matters.

---

## 7. Sanitization checklist (before anything is published)

Secrets / sensitive items found during exploration — **must redact/rotate**:

- [ ] `admin/.env` — **Mapbox token** and **Google Maps API key** (rotate if ever committed/shared).
- [ ] `claude-admin/credentials.json` and `token.json` — admin login + JWT (gitignored; never show).
- [ ] Internal URLs: `api.loroplanner.com/query`, `images.loroplanner.com` — replace with generic labels in diagrams.
- [ ] Local filesystem paths in docs (e.g. `C:\Users\Lev\...`) — strip.
- [ ] When showing agent prompts/commands: show **representative excerpts**, not full files; remove auth specifics.
- [ ] Confirm no real customer/PII data in any screenshot.

---

## 8. Open questions / inputs (status)

**Resolved:** coverage numbers ✓, region names ✓, timeline ✓ (Jun 2025–Mar 2026, 40h/wk solo), target work ✓ (AI agents → fullstack MVP → backend), cost numbers ✓ (~$70/mo, AI on-demand), contact ✓ (email for now), AI-pipeline reality ✓ (single-Opus + human review; multi-agent abandoned), data-quality challenge ✓ (source conflicts), customer screenshots ✓ (10 delivered, §11).

**Still nice to have (not blocking a first draft):**
1. **One AI-pipeline visual** — a screenshot of "Populate with AI" in action (admin), or a Claude Code `createAttraction` run, or an attraction's **edit/review screen** showing the AI-filled fields a human verifies. The pipeline is the lead story but has no visual yet (the delivered admin shots are list/itinerary/transport). High value.
2. **Any real traffic/SEO/analytics** (even modest) — indexed pages, GSC impressions.
3. **A concrete "data conflict" example** (optional) — a real attraction where official-site pages disagreed on hours/price. Would make §5d vivid.
4. **Final name/brand** for the cover (using email only for now, per owner).

---

## 9. Proposed case study structure (outline for the Markdown/PDF)

A layered STAR-style narrative. Skimmable top, deep below. Target ~6–10 pages PDF with diagrams + screenshots.

1. **Cover / TL;DR** — title, one-line positioning, role ("Solo fullstack + AI engineer"), live link, 4–5 headline stats. *(For the skimmer.)*
2. **The problem** — trip cost is invisible until you commit to dates; planning takes 20+ hrs. 2–3 sentences, no fluff.
3. **What I built** — the product in 3 sentences + 1 hero screenshot (cost-breakdown page). The "lego-block" idea in one diagram.
4. **System architecture** — the big diagram (frontends → GraphQL BFF → gRPC services → Postgres/Redis; MCP + agents as a side "content plane"). Stack table. *(Technical readers anchor here.)*
5. **Deep dive 1 — The AI content pipeline** *(the star — lead with this per target-work weighting)* — the single-Opus + MCP + human-review pipeline diagram (§5a); the "built multi-agent, measured it, chose reliability" judgment story (§5b); the data-quality reality (§5d). Frame: "AI generates a complete typed draft; a human verifies the high-variance fields; then it publishes." Volume: 1,426 attractions generated.
6. **Deep dive 2 — The cost engine** — the hierarchical lego aggregation + city→region→country price fallback + multi-currency. Shows domain modeling + correctness focus. Pair with the `route_total_budget` / `route_cost_per_day` screenshots.
7. **Deep dive 3 — The frontends** — customer cost-adjuster UX + admin route builder, with screenshots. SEO/i18n at scale (12 languages, 27 sitemaps, 5 live locales).
8. **Engineering practices** — caching/single-flight, observability, testcontainers, codegen pipeline, health checks. A credibility bullet list for technical buyers.
9. **Results** — coverage, throughput, scale numbers (real), what shipped, live link.
10. **What this proves for a client** — explicit mapping: "If you need X (agent system / Go backend / fullstack MVP), here's the evidence." Call to action + contact.
11. **(Optional) Appendix** — full stack list, service inventory, links.

---

## 10. Build plan

1. ✅ Real numbers locked. ✅ 10 screenshots delivered (1 AI-pipeline visual still nice-to-have).
2. **→ Next: draft `CASE_STUDY.md` per §9 outline** (lead with the AI pipeline). Can start now; the missing AI screenshot can slot in later.
3. Produce diagrams (system architecture, lego-block assembly, AI pipeline §5a) — Mermaid in Markdown, or exported PNGs for the PDF.
4. Sanitize per §7.
5. Export to PDF (Markdown → PDF via clean print stylesheet — `pandoc` or a Markdown-to-PDF tool; confirm what's installed).
6. Owner review pass.

---

## 11. Screenshot shot list (owner to capture)

### Delivered (in `./assets/`, reviewed) — and where each goes in the case study

| File | What it shows | Best used for |
|---|---|---|
| `route_main.png` | 14-day Loire-Valley day-by-day timeline, ~€1864/person, 3★ hotel, public transport, all tickets; each day = attractions with FREE/paid badges | **Hero image** (§3 "What I built") + the lego-block multi-day output |
| `route_total_budget.png` | "Total Trip Cost": price range, total for 2 travellers (€3308.47), **tier selector** (hostel→5★), **food dropdowns** (breakfast/lunch/dinner), per-traveller costs, Add Traveller | **Cost engine deep dive (§5/cost)** — the product's soul; the adjustable-cost UX |
| `route_cost_per _day.png` | Single-day cost breakdown with transport mode options (Train/Car/Taxi), per-traveller w/ visitor-kind discounts (students/seniors/children) | Cost engine — per-day granularity + discount modeling |
| `route_day_plan_with_tranport.png` | "Your Day Timeline": transport-mode tabs, ranked train/car/taxi options with prices, multi-leg routing, walking timeline w/ attraction cards | Frontend deep dive — transport routing UX |
| `route_attraction_in_timeline.png` | Attraction-in-itinerary: Château d'Azay-le-Rideau, UNESCO badge, facts, hours, **ticket selection w/ visitor-kind discounts** (EU 18-25 free, etc.), per-visitor total | Frontend — ticket/visitor-kind depth (great detail) |
| `route_map.png` | Clean custom SVG region map: city stops (orange), day trips (teal), route (dashed), region border | Frontend — the lego-block route visualized |
| `attraction_page.png` | Standalone attraction page (Chenonceau): breadcrumb hierarchy, description, one-day/multi-day plan tabs, hours, ticket price, coordinates + Google Maps, official site link | Frontend / SEO — the canonical content page type |
| `admin_itiniary.png` | Admin itinerary view: transport/accommodation/food cost breakdown + day-by-day + real Google map of a Normandy route | Admin / cost engine — the editor side of itineraries |
| `admin_attraction_list.png` | Admin attractions table reading **"1–10 of 1,426"**: status (Ready to publish / Published), Google rating, tags; **"Populate with AI" guide text visible** | **AI pipeline deep dive (§5)** — proves scale + the human-review workflow |
| `admin_tranport_graph_model.png` | "Region Transport Map": transport-node graph over France, colored line network, region highlighted | Engineering depth — the transport data model is real, not hand-waved |

### Still missing (nice-to-have, would strengthen the lead story)

- **The AI command mid-run** — a Claude Code terminal showing the `createAttraction` (or similar) command working through MCP tool calls during its 10–25 min run. This is the compelling AI visual. Save as `ai_command_run.png`. *Redact tokens/paths.* *(Note: the admin review form itself is "just a huge form" — not worth a screenshot; the terminal run tells the story.)*
- *(optional)* `language_switch.png` — any page in a non-EN locale (RU/FR/ZH) to make i18n tangible.

---

*Dossier compiled from direct exploration of `C:\Users\Lav\Desktop\pc\travel-planner` + owner corrections + 10 delivered screenshots, on 2026-06-21. All technical claims trace to real files or owner statements.*
