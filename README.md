# LoroPlanner — Building an AI-Operated Travel Platform, Solo

**A production travel-planning platform that shows the *total* cost of a trip — hotels, food, transport, and tickets — before you ever pick a date. ~11 Go microservices, two TypeScript/React frontends, and a custom AI content pipeline that generated 1,400+ attractions of structured, 12-language data. Designed, built, and shipped by one engineer in ~10 months.**

> **Role:** Solo founder & engineer — backend, frontend, AI pipeline, infrastructure, product.
> **Live:** [loroplanner.com](https://loroplanner.com)
> **Stack:** Go (gRPC + GraphQL), PostgreSQL, Redis, Next.js 16, React 19, TypeScript, a custom MCP server, Claude Opus.
> **Contact:** levriabov12345678@gmail.com
> 📄 **Prefer a PDF?** [Download the case study](CASE_STUDY.pdf)

---

## TL;DR — the numbers

| | |
|---|---|
| **Live coverage** | 3 French regions — Centre-Val de Loire, Île-de-France, Normandy |
| **Published content** | **193 cities · 816 attractions · 386 itineraries** |
| **Generated (in review)** | 2 more regions (Bretagne, Hauts-de-France) — **1,426 attractions total** in the system |
| **Languages** | 12, modeled at the database level |
| **Backend** | ~11 Go microservices (gRPC internally, a GraphQL gateway for clients) |
| **AI pipeline** | type a name → one autonomous run fills *every* field in 12 languages in **10–25 min** |
| **Built in** | ~10 months solo (Jun 2025 – Mar 2026), ~40 h/week |
| **Cost to run** | **~$70/month** idle ($50 AWS + $20 Vercel); AI inference is pay-per-use, **$0 when idle** |
| **Early traction** | **~3k visitors/month, +28% MoM**, ~87% organic search — zero paid acquisition |

**What this case study demonstrates:** that I can architect a real distributed backend, ship a polished product frontend, *and* build an AI system that produces production content at scale — while exercising the judgment to know exactly where to trust the model and where to keep a human in the loop.

---

## 1. The problem

Trip planning has a specific, maddening gap: **you can't find out what a trip will cost until you've almost booked it.** Prices hide behind date pickers. Hotels, trains, museum tickets, and meals live on a dozen different sites. Answering a simple question — *"roughly what does a week in the Loire Valley cost, and what would I actually see?"* — takes 15–25 hours of research across fragmented sources.

**LoroPlanner answers that question in seconds.** It pre-computes complete, itemized trip costs from reusable building blocks, so you can compare itineraries and adjust your comfort level *before* committing to anything.

---

## 2. What I built

A traveler browses ready-made itineraries — say, a **14-day Loire Valley trip** — and immediately sees a day-by-day plan with a running total cost. Every attraction, transfer, hotel night, and meal is already priced.

![14-day Loire Valley itinerary with day-by-day plan and running cost](assets/route_main.png)

Under the hood, nothing is a static "package." Everything is assembled from **atomic building blocks** — the "lego" model:

```mermaid
flowchart TD
    A[Attractions<br/>cost · duration · hours · coords] --> R1[City-day route]
    C[Cities<br/>hotel/food/transport prices] --> R1
    T[Transport links<br/>train · car · taxi · bike] --> R2
    R1 --> R2[Multi-city day trip]
    R2 --> R3[Multi-day itinerary]
    R3 --> OUT[Personalized plan +<br/>full itemized cost breakdown]
    style OUT fill:#2563eb,color:#fff
```

Finite blocks, infinite combinations. Update one attraction's ticket price and every itinerary that uses it re-costs automatically. Each block carries structured data in 12 languages, so the same content powers the site in every market.

---

## 3. System architecture

The platform is a domain-driven set of Go microservices behind a single GraphQL gateway, with two TypeScript frontends and an AI "content plane" that feeds the same typed API a human would.

```mermaid
flowchart LR
    subgraph Clients
      WEB[Next.js 16 customer site<br/>loroplanner.com]
      ADM[React 19 admin SPA]
    end

    subgraph ContentPlane["AI content plane"]
      OPUS[Claude Opus]
      MCP[Custom MCP server<br/>80+ typed tools]
      OPUS --> MCP
    end

    WEB --> GQL[GraphQL gateway / BFF]
    ADM --> GQL
    MCP --> GQL

    subgraph Services["Go microservices (gRPC)"]
      GEO[geography]
      ATT[attractions]
      ITI[itineraries<br/>+ cost engine]
      TRA[transport]
      PIC[pictures]
      SEO[seo]
      MAP[maps]
      OTH[translator · ai-gateway · support]
    end

    GQL --> GEO & ATT & ITI & TRA & PIC & SEO & MAP & OTH
    Services --> PG[(PostgreSQL<br/>JSONB · GIN indexes)]
    GQL --> REDIS[(Redis<br/>cache + APQ)]
    Services -. telemetry .-> OTEL[OpenTelemetry]
```

**Stack at a glance:**

| Layer | Technology |
|---|---|
| Customer app | Next.js 16 (App Router), React 19, TypeScript, Tailwind, Apollo + GraphQL codegen, `next-intl` |
| Admin app | React 19, MUI v7, Vite 6, React Router v7, Apollo + codegen, React Hook Form + Zod |
| API | GraphQL gateway (gqlgen) as a BFF; gRPC between services |
| Services | Go 1.21+, ~11 services, request-scoped dataloaders over pooled gRPC |
| Data | PostgreSQL 15 (JSONB, GIN-indexed arrays, custom enums), Redis (caching + APQ) |
| Codegen | `buf` (protobuf), `sqlc` (SQL→Go), `gqlgen` (GraphQL), `graphql-codegen` (TS) |
| AI | Claude Opus + a bespoke 80+-tool MCP server |
| Observability | OpenTelemetry (traces/metrics/logs), liveness/readiness health checks |
| Testing | Go unit tests + Testcontainers (Postgres) for integration |
| Infra | AWS + Vercel, Docker, Kubernetes-ready |

The rest of this document goes deep on the three things I'm most proud of: the **AI content pipeline**, the **cost engine**, and the **product frontends** — then the engineering practices that make it production-grade.

---

## 4. Deep dive 1 — The AI content pipeline *(the core of this project)*

A travel platform lives or dies on content. Comprehensive, accurate, multilingual data for hundreds of cities and thousands of attractions is normally the work of a content team over many months. I needed to produce it solo. So I built a pipeline where **the unit of human effort is a single name.**

### How it works

```mermaid
flowchart TD
    IN["Human input: one name<br/>(an attraction, city, or itinerary)"] --> CMD[One command]
    CMD --> RUN["One autonomous Claude Opus run — 10–25 min"]
    RUN --> W["Researches the entity on the web<br/>Fills EVERY field: 12-language name + descriptions,<br/>tickets, visitor-kind discounts, opening hours,<br/>coordinates, tags, interesting facts"]
    W --> MCP["Writes everything via the MCP server<br/>(typed, validated API calls — never raw DB writes)"]
    MCP --> DB[("Saved as 'ready for review'")]
    DB --> REV["Light human pass in admin:<br/>open form · spot-check · flip status"]
    REV --> PUB["Published — live in 12 languages"]
    style IN fill:#2563eb,color:#fff
    style PUB fill:#16a34a,color:#fff
```

I type an entity name. One command then runs **unattended for 10–25 minutes**, researches the place, and fills *every* field — name and descriptions in all 12 languages, ticket types with per-visitor-kind discounts, opening hours, coordinates, tags, and verified interesting facts — then marks the record **ready for review**. My job afterward is light: open the (large) form, spot-check, and flip it to **ready to publish**.

The result of that effort asymmetry is visible in the admin panel — over **1,400 attractions** generated this way:

![Admin attractions table showing 1 of 1,426 attractions with publish status](assets/admin_attraction_list.png)

### The key engineering decisions

**1. The model writes through a typed API, never to the database.**
I built a custom **MCP (Model Context Protocol) server** in TypeScript — an Apollo GraphQL client exposing **80+ tools** (`create_city`, `createAttraction`, `update_seo`, `search_regions`, …) with type-safe generated operations, multi-environment config, JWT auth, and fail-closed error handling. The model never dumps free text into a table; every write is a validated API call that passes the same checks a human action would. This is the difference between "AI content" as a liability and as a maintainable asset.

**2. The commands are specifications, not prompts.**
Each command encodes real domain logic. For example, building a city-day itinerary derives intensity from attraction count, computes the start time from the first attraction's opening hours, sets visit durations from per-type defaults, deduplicates tags against a canonical registry, authors SEO titles per language (intent-matched, not literally translated, under 60 characters), and writes native-quality descriptions per language with explicit anti-cliché style rules — then reads the record back to verify it.

**3. I built the sophisticated version, measured it, and chose the simpler one.**
My first architecture was multi-agent: specialized subagents (a city creator, an attraction creator, a translator, a dedicated **expert-reviewer** that validated price hierarchies, coordinate bounds, and official-source-only data) with cheaper models for mechanical work and stronger models for review. **In practice it was slow and it hallucinated.** So I retired it in favor of a single Opus run per entity, which proved both faster and more reliable. The validation rules the reviewer encoded didn't go to waste — they live on as constraints baked into the generation prompts and my review checklist.

> I consider this the most important thing in the project. The lesson a client should take from it: *I'll reach for the advanced approach, but I'll measure it against a simple one and ship whatever actually works — not whatever is most impressive on paper.*

**4. The honest limit is data, not the model.**
The real ceiling on full automation isn't model capability — it's **source data quality.** For long-tail small attractions, opening hours and ticket prices genuinely conflict across sites — sometimes between two pages of the *same* official site. No agent cleverness resolves contradictory ground truth. So the pipeline is *designed* around it: AI produces a complete first draft fast, and a human verifies the high-variance fields (hours, tickets, discounts) before publishing. The human-in-the-loop step is a deliberate quality gate, not an afterthought.

---

## 5. Deep dive 2 — The cost engine

The product's promise — *"see the total cost before you pick dates"* — is only as good as the math behind it. Costs are computed by hierarchical aggregation over the lego blocks, in a tested Go service (`itineraries`).

**Hierarchy:**
- **City-day** — attraction entrance fees + local transport (on-foot / car / transit), pre-computed.
- **Multi-city day** — aggregates city-days plus inter-stop transport.
- **Multi-day trip** — collects all cities, picks a **main currency** (the country where the most days are spent), fetches exchange rates, and sums:
  - **Accommodation** — per night × nights, by tier (hostel → 5★), with a **city → region → country price fallback** when a specific city lacks data.
  - **Food** — per meal × daily meal weighting × days, by style (supermarket → good restaurant).
  - **Transport** — local (summed from sub-itineraries) plus inter-city: car (fuel × consumption × distance + tolls), public (recommended or cheapest), taxi (rate × km), or rental.
  - **Tickets** — summed across all attractions, honoring per-visitor-kind discounts and free categories.

No prices are hardcoded — everything flows from the data layer, and currencies are normalized at each aggregation point (with a direct → reverse → via-EUR fallback). The logic is covered by unit tests (price-fallback chains, currency conversion, meal multipliers, worked end-to-end examples).

The traveler sees the output as an adjustable breakdown — change the hotel tier or meal style and the total recomputes live:

![Total trip cost with adjustable hotel tier, food style, and per-traveler breakdown](assets/route_total_budget.png)

…down to a single day, with transport options and per-traveler, visitor-kind-aware pricing:

![Per-day cost breakdown with transport options and per-traveler discounts](assets/route_cost_per_day.png)

---

## 6. Deep dive 3 — The product frontends

### Customer site (Next.js 16, React 19)

A server-rendered, SEO-first app — 53 page types, 182 components — consuming the GraphQL API through Apollo with fully typed generated hooks.

- **Cost UX** — the adjustable breakdowns above, with preferences (hotel tier, food style, transport mode, traveler count + ages) stored locally so there's no forced login, plus live currency conversion.
- **Itinerary experience** — a day timeline with ranked transport options and a clean custom region map of the route:

![Day timeline with ranked transport options and walking plan](assets/route_day_plan_with_tranport.png)

![Custom region map showing city stops, day trips, and route](assets/route_map.png)

- **Content pages** — richly structured attraction and city pages (hours, tickets with discount categories, coordinates, official links, interesting facts), each a strong SEO landing page:

![Attraction planning page for Château de Chenonceau](assets/attraction_page.png)

![Attraction within an itinerary with ticket and visitor-kind selection](assets/route_attraction_in_timeline.png)

- **SEO & i18n at scale** — per-page metadata, JSON-LD structured data, **27 dynamically generated sitemaps**, locale routing (5 locales live, 12 modeled).

### Admin SPA (React 19, MUI, Vite)

The content operations cockpit — full CRUD for 23 entity types, a typed translation system, and a publish workflow (*ready for review → ready to publish → published*).

Its centerpiece is a **visual route builder**: sequence attractions and the app **recomputes time and cost live** — picking recommended tickets, auto-routing transport between stops (including the return leg to the city center), and rendering it all on a map. The same itinerary's cost rolls up in the admin view:

![Admin itinerary view with cost breakdown and map](assets/admin_itiniary.png)

The transport layer is a real graph model, not a lookup table — nodes and connections across a region:

![Region transport graph model over a map of France](assets/admin_tranport_graph_model.png)

---

## 7. Engineering practices

The platform is built to production standards, not demo standards:

- **Performance & caching** — Redis with a typed cache adapter, per-entity TTLs, **single-flight stampede protection**, batch get/set, prefix invalidation, and **Automatic Persisted Queries** on the GraphQL layer. Request-scoped **dataloaders** over pooled gRPC connections avoid N+1 fan-out.
- **API safety** — query-complexity limiting, request-size limits, rate limiting, CORS and security headers.
- **Observability** — OpenTelemetry traces, metrics, and structured logs (OTLP), custom business metrics (e.g. itinerary-creation success/latency), and `/health` · `/live` · `/ready` endpoints with per-component status that maps correctly to HTTP codes.
- **Type safety end-to-end** — `buf`/protovalidate for service contracts, `sqlc` for type-safe SQL, `gqlgen` for the schema, `graphql-codegen` for the clients. The compiler catches what would otherwise be runtime bugs.
- **Testing** — Go unit tests plus **Testcontainers** spinning real Postgres for isolated integration tests.
- **Data modeling** — JSONB/per-language translation storage, `TEXT[]` geography arrays with **GIN indexes** for fast filtering, custom enums, and versioned up/down migrations.

---

## 8. Results

- **Shipped and live** at [loroplanner.com](https://loroplanner.com).
- **3 regions published** — 193 cities, 816 attractions, 386 itineraries — with **2 more generated** and in review (1,426 attractions total).
- **12-language** content from a single data model; 5 locales live on the site.
- **~10 months, solo**, from zero to a running multi-service platform with a working AI content factory.
- **~$70/month** to operate at idle, with AI cost incurred only during content generation — a deliberately cost-conscious architecture.

### Early traction — and proof the SEO thesis works

The strategy was always SEO-led: comprehensive, multilingual content as an organic-search moat, with zero paid acquisition. The early numbers (last 30 days) bear it out — modest, but real and growing:

![Analytics: ~3k visitors in the last 30 days, +28% month-over-month, mostly organic search](assets/analitics_month.png)

- **~3,000 visitors / month, +28% month-over-month** — entirely organic.
- **~87% from search** (Google 62%, Bing 14%, DuckDuckGo 11%) — no ads, no paid promotion.
- **Multilingual landing pages already ranking** — top entry pages span Russian, Chinese, English, and French, validating that the 12-language content model captures international long-tail search, exactly as intended.

This is an early-stage signal, not a victory lap — but it shows the architecture and content strategy translate into real, compounding organic traffic.

---

## 9. What this means for a client

| If you need… | …here's the evidence |
|---|---|
| **An AI agent / automation system** that does real work, safely | A custom 80+-tool MCP server + an autonomous generation pipeline that produced 1,400+ structured, multilingual records — with typed-API guardrails and a human-in-the-loop quality gate. And the judgment to drop a multi-agent design that didn't pay off. |
| **A full product shipped solo, end to end** | A live, polished consumer site + admin panel + backend + infra, built alone in ~10 months. |
| **Serious backend / distributed systems** | ~11 Go microservices, gRPC + GraphQL BFF, a tested cost engine, single-flight caching, OpenTelemetry, Testcontainers, end-to-end codegen. |

I build systems that are correct, observable, cost-efficient, and honest about their limits — and I ship them.

**Let's talk:** levriabov12345678@gmail.com

---

## Appendix — service & stack inventory

**Go services:** `graphql` (gateway/BFF), `geography`, `attractions`, `itineraries` (cost engine), `transport`, `pictures`, `maps`, `translator`, `ai-gateway`, `seo`, `support` — plus shared loader libraries and per-service protobuf contracts.

**Languages modeled:** EN, DE, ES, FR, IT, JA, KO, PL, PT, RU, TR, ZH.

**Codegen toolchain:** `buf` + protovalidate, `sqlc`, `gqlgen`, `graphql-codegen`.

**Frontends:** Next.js 16 / React 19 customer app; React 19 / MUI / Vite admin SPA.

*Note: code excerpts, internal endpoints, and credentials are intentionally omitted or genericized. Figures reflect the platform as of March 2026.*
