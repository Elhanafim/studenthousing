# Source directory

The source registry is seeded from `src/lib/collector/sources-registry.ts` and kept in
`HousingSource`. The first checks were made on **10 December 2026** (the Overpass
servers again on 11 December). A second review on **13 December 2026** approved the
official directory of the ONOUSC and the official sites of two housing operators.
Each review is also stored in `SourcePermission`, so the admin "Sources" tab shows who
decided what, and when.

A registry entry with `reviewedOn` is applied once to a source already in the database,
at the next seed (production runs the seed on each deploy). It is never applied to a
source an administrator has reviewed or edited: their decision stands.

The decision for each source comes from `evaluateCompliance()` (see ARCHITECTURE.md).
A source collects only when it is **APPROVED and active**.

## Integrated (approved, active, collecting)

| Source | Data | Licence / basis | How | Pace |
|---|---|---|---|---|
| **Wikidata** (`wikidata`) | Universities and higher-education institutions in Morocco: name, kind (public or private, where stated), city, website | CC0. Wikimedia User-Agent policy followed (identified agent) | One SPARQL query per run to `query.wikidata.org` (adapter `wikidata-universities`) | 2 s minimum; every 30 days |
| **OpenStreetMap** (`openstreetmap`) | University residences, dormitories, internats and foyers mapped in OSM, with any gender tag | ODbL. "© les contributeurs d'OpenStreetMap" is shown on every page that displays these data. Overpass usage rules followed | Overpass API, one POST per tile: 12 regions in 138 tiles of at most 1° (adapter `osm-overpass`) | 10 s minimum; weekly |
| **ONOUSC** (`onousc`) | The 30 public cités universitaires (city, name, gender, address, switchboard, services) and 35 private residences, Dar Taliba and Dar Talib (city, name, sector) | Official site of a public office; robots.txt allows every page; no terms published. Facts only, no text, no photos, a link to the office's page | Its two public tables, `/reseaux-des-cites-universitaires` and `/residences-privees-et-dour-attaliba` (adapter `onousc-directory`) | 5 s minimum; weekly |
| **Bayt Al Maârifa** (`bayt-al-maarifa`) | Its residences in Rabat, Casablanca, Meknès and El Jadida: facilities, girls' and boys' pavilions | Operator's own site; robots.txt allows every page; no terms published. Facts only. `www.baytalmaarifa.ma` has an invalid certificate, so only `baytalmaarifa.ma` is read | One page per residence (adapter `residence-website`) | 5 s minimum; weekly |
| **Al Akhawayn University** (`aui-housing`) | Housing on its Ifrane campus | University's own site; robots.txt allows the housing page; the privacy policy says nothing on reuse. Facts only, no names of people | One page (adapter `residence-website`) | 5 s minimum; weekly |

Overpass servers, tried in this order (`OVERPASS_ENDPOINTS` overrides the list):

| Server | State on 11/12/2026 |
|---|---|
| `overpass-api.de` | Connections reset from our network |
| `overpass.private.coffee` | Answered `200` with a database runtime error. Its operator invites any use, commercial included |
| `maps.mail.ru` | Intermittent: some answers, some `504`, some empty results |

## Reviewed, waiting for a decision (PENDING_REVIEW, inactive)

These can be activated from the admin once the missing review is done. Activation
needs the terms read and recorded, a permission status (with evidence where it is
granted), and for HTML sources the pages to read set in the source configuration.

| Source | Category | robots.txt (10/12/2026) | What is missing | Recommended path |
|---|---|---|---|---|
| Twenty Campus | Residence operator | Allows all pages | On 13/12 its residence and city sitemaps listed French cities only: no Moroccan page to read | Ask the operator, or list a Moroccan page once one exists |
| Université Cadi Ayyad — hébergement (`sustainable.uca.ma`) | University | Public pages allowed | Its cités in Marrakech already come from the ONOUSC list | Nothing to add for now |
| Université Internationale de Rabat | University | On 13/12 `www.uir.ac.ma` had an invalid TLS certificate | Everything | Not read while the certificate is invalid (never bypassed); or ask the university |
| AMCI — international cité | Public institution | 403 to automated requests | — | **Manual verification only.** The site refuses robots, and that refusal is respected |
| Casita | Aggregator | Allows all except `/api/` | Terms page 404 | Ask for partner access (feed), not page reading |
| Dorms.com | Aggregator | Cloudflare content signals (search=yes, ai-train=no) | Terms page 404 | Partner feed |
| OpenSooq Maroc | Classifieds | Part of the paths disallowed | Terms page 410 | Written permission first |
| Logic-Immo Maroc | Marketplace | robots.txt 404 | Terms not read | Partner feed |
| Dyar.ma | Marketplace | Content signals `use=reference`; site in error 522 | Everything | Partner feed |
| Home in Morocco | Agency | Content signals `use=reference`; home page 404 | Everything | Partner feed |

## Blocked: automated collection not permitted

These domains are also listed in `PROHIBITED_DOMAINS` (`compliance.ts`), so they cannot be activated without a
reviewed code change, backed by a written agreement or an official API.

| Source | Why (as found on 10/12/2026) | Only route |
|---|---|---|
| Avito.ma | Home page answers HTTP 403 to automated requests; no public API | Partnership / partner feed |
| Mubawab | Terms forbid extraction and "aspiration" of the database | Partnership |
| Agenz | Terms forbid extracting any data without prior written authorization | Written authorization |
| Sarouty | Terms forbid reusing the site's documents on another portal without consent | Agreement |
| MarocAnnonces | robots.txt: `User-agent: *` / `Disallow: /` | Agreement |
| HousingAnywhere | Terms forbid robots, crawlers and scraping | Partnership |
| Yakeey | Cloudflare protection: HTTP 403 to automated requests | Agreement |

## Discovery and manual verification only

| Source | Use |
|---|---|
| Facebook (groups, Marketplace), Instagram, TikTok, Telegram, WhatsApp, X, LinkedIn | A person may look at public pages to find a residence or an agency, then verify it on that operator's own site. The engine has no adapter for them, never logs in, and never reads private groups or personal profiles |
| 9rayti.com, Etudiant.ma | Editorial guides and directories: leads, to be verified by hand on each residence's own site |
| Operators writing to us (`provider-submissions`) | An operator sends its information to the address on `/collecte#gestionnaires`. An admin enters it, and it is published after validation |

## Candidate discovery (optional)

The `DISCOVER_SOURCES` job (admin, "Pilotage" tab) searches the web with the Brave Search API, using French and Arabic queries for every university city.
It needs `BRAVE_SEARCH_API_KEY`; without the key, it does nothing. The results only become inactive
`PENDING_REVIEW` candidates without an adapter. Prohibited domains and domains already
registered are skipped. A candidate becomes a source only after the review described in MAINTENANCE.md.

## Adapters available for an approved source

| Adapter | For | Configuration (`HousingSource.config`) |
|---|---|---|
| `partner-feed` | A partner's listings under a written agreement | `url`, `tokenEnv` (name of the env var that holds the token), `feedIsComplete`, `maxPages`. Format: PARTNER_FEED.md |
| `rss-feed` | An agency's or residence's RSS / Atom feed | `feeds[]` |
| `jsonld-sitemap` | A permitted site that describes its listings in schema.org JSON-LD | `sitemaps[]` (optional, otherwise read from robots.txt), `include` (URL pattern), `maxPagesPerRun` |
| `residence-website` | An operator's own public pages | `residences[]`: `externalId`, `name`, `city`, `pages[]` (at most 10 each) |
| `onousc-directory` | The ONOUSC's two public tables | `pages[]` (optional; defaults to the two pages) |
| `osm-overpass` | OpenStreetMap | `allowedHosts` |
| `wikidata-universities` | Wikidata | — |

Every adapter also accepts `allowedHosts`, and a request to any other host is refused.
