# Collection report

Every number here was measured in the database or counted in the run logs. Nothing is
estimated. The runs were made from a development environment against a local PostgreSQL copy
of the schema, through the environment's outbound proxy, with the same code and pace as production.
**Production has not been collected yet**: these figures show what the first production runs can be expected to find.

Snapshot: **11 December 2026, 10:37 UTC**, when the OpenStreetMap run stopped at tile 96 of 138.
The development session that ran it allows a process at most 2 hours. The job keeps its cursor,
so the next scheduler tick takes the job back once its lease expires and carries on from tile 97.

## Geography and registry (seed)

| | Count |
|---|---|
| Regions | 12, in the brief's priority order |
| Cities | 84, each with a region, an Arabic name and coordinates (32 also have spelling variants) |
| Sources registered | 30 |
| — approved and active | 2 (Wikidata, OpenStreetMap) |
| — pending review | 13 |
| — blocked | 15 (7 platforms whose terms or robots.txt forbid collection, 5 social and messaging apps, 2 editorial directories, 1 manual channel) |

## Universities — Wikidata (`SYNC_UNIVERSITIES`)

| Run | Requests | Results received | Created | Unchanged | Rejected |
|---|---|---|---|---|---|
| 10/12 21:22 UTC | 1 | 98 | 84 | 0 | 14 |
| 10/12 21:27 UTC (rerun, same data) | 1 | 98 | 0 | 84 | 14 |

- The 14 rejections all have the same reason: "Emplacement au Maroc non identifié". The item had no coordinates in Morocco and no city we could match, so it was not attached to a guessed city.
- Of the 84 kept, all 84 have a city.
- Kind as stated in Wikidata: 6 public, 4 private, 74 not stated (left `UNKNOWN`, not guessed).
- 73 have an official website.

## Residences — OpenStreetMap (`DISCOVER_RESIDENCES`)

The run covers the 12 regions in 138 tiles of at most 1°: one Overpass query per tile, sent to the next server when one fails, with at least 10 s between two requests to the same server.
It started on 11/12 at 08:14 UTC.

| | Where the run stopped |
|---|---|
| Tiles done | 96 of 138. Complete: the first 10 regions, Casablanca-Settat to Guelmim-Oued Noun. In progress: Laâyoune-Sakia El Hamra (9 of 15). Not reached: Dakhla-Oued Ed-Dahab |
| Requests to Overpass servers | At least 431: the logs record 333 failed requests, and each of the 98 tile answers took at least one more. The job's own counter shows 361, because requests made after the last checkpoint of a failed attempt were not added to it (fixed since, see below) |
| OSM elements received / kept by the housing filter | 63 / 41. The other 22 were places named after a cité but not housing (pharmacies, shops, mosques, clinics…), former residences, and one element in Guelmim-Oued Noun |
| Of the 41 kept | 30 created, 6 updates to an already known residence, 5 rejected ("Ville marocaine non identifiée": no city could be matched, so none was guessed) |
| **Residences in the database** | **30** |
| — approved automatically (public) | **12**. Rabat: Cité universitaire Souissi, Souissi I, Souissi II, الحي الجامعي الدولي. Also Cité universitaire Al Massira (Kénitra), Cité universitaire (Fès), Résidence universitaire (Meknès), Cité universitaire (Taza), Cité universitaire de Tétouan, Cité universitaire Cadi Ayyad (Marrakech), Cité universitaire (Errachidia), Maison de l'étudiant (Kasba Tadla) |
| — waiting for an admin (`NOT_CONFIRMED`) | **17**. ENSIAS buildings A–E (Rabat), Résidences n°1–6 (El Jadida), Berrechid girls' and boys' dormitories and Foyer féminin, "H - Bâtiment d'hébergement" (Casablanca), "NAKHIL 4" (Meknès), "Dar Taliba" (Oujda) |
| — rejected | 1: "Ancienne résidence étudiante" (Fquih Ben Salah), a former residence. The filter added during the run now rejects such names automatically |
| Gender policy set | 3, all from explicit OSM tags or names (2 female only, 1 male only). The other 27 are `NOT_SPECIFIED`, and the public pages say nothing about gender for them. "Dar Taliba" usually means a girls' hostel, but nothing in its data says so, so it is not set |
| By region (total / public) | Casablanca-Settat 10 / 0 · Rabat-Salé-Kénitra 10 / 5 · Fès-Meknès 4 / 3 · Béni Mellal-Khénifra 2 / 1 · Tanger-Tétouan-Al Hoceïma 1 / 1 · Marrakech-Safi 1 / 1 · Drâa-Tafilalet 1 / 1 · Oriental 1 / 0 · Souss-Massa 0 |

What an admin must decide for the 17 pending ones: whether a school's dormitory (ENSIAS,
Berrechid), a girls' hostel or an unnamed building counts as student accommodation that
students can apply to. The engine does not decide that from a tag.

No residence was found after 10:11 UTC: the tile answers since then, in Guelmim-Oued Noun and
Laâyoune-Sakia El Hamra, held 1 element, which the housing filter did not keep.

**Gaps that are not facts about Morocco.** 76 of the 98 tile answers were empty: Souss-Massa
(8 tiles), five of the six Marrakech-Safi tiles, and every tile answered in Guelmim-Oued Noun and
Laâyoune-Sakia El Hamra. Agadir, for one, has a university. Public servers sometimes answer with
an empty result while their copy of the database is incomplete:
- In an earlier run that morning, Casablanca and Rabat tiles came back empty and later gave
  data (18 elements for Rabat tile 1).
- In this run, Guelmim-Oued Noun tile 9 was empty on its first request and held one element on
  its second.

These empty tiles may therefore be server gaps rather than unmapped areas. A spot check around
Agadir got HTTP 504 and was not repeated. The weekly run queries every tile again.

### Overpass availability (counted in the logs of this run)

The logs record each failed request with its server. They do not record which server gave an answer.

| Server (tried in this order) | Failed requests | Kind |
|---|---|---|
| overpass-api.de | 132 | Connection reset (network) |
| overpass.private.coffee | 143 | 141 × HTTP 200 carrying a database runtime error, 2 × 504 |
| maps.mail.ru | 58 | HTTP 504 |

The second server is tried only when the first fails or answers with an empty result. It failed
11 more times than the first, so overpass-api.de answered with an empty result at least 11 times.

On 16 tiles no server answered. When time allows, the adapter pauses and goes round the
servers once more before giving up. Each time the job waited
(backoff from 5 minutes) and resumed from its saved cursor. It started 18 times in all: once,
then 16 times after those failures and once after pausing at the end of its time budget.

Two finished tiles were requested twice: Casablanca-Settat 6/6 and Guelmim-Oued Noun 9/10. In
each case the next tile failed, and the retry started from the tile before. The only way the
code could lose a finished tile's checkpoint was the 5-second write limit. A checkpoint that
came less than 5 s after the previous one was skipped, not delayed. This is fixed (see below).

### Fixed after this run

- A checkpoint held back by the 5-second write limit is now written before a failure is recorded,
  so a retry no longer repeats a finished tile.
- A failed discovery or verification run now saves its counts before the failure is recorded,
  so the job's request counter includes failed attempts.
- During the run, the queue was changed so that a failure counts toward the job's limit only if no
  tile was completed since the previous failure.

## Second review — official directory and operators (13 December 2026)

Three sources were approved after a review of their robots.txt and terms (SOURCES.md):
the ONOUSC's public directory, Bayt Al Maârifa's own site and Al Akhawayn's housing page.
They were run on the development database on 13 December 2026 around 14:00 UTC, with the
same code and pace as production. Seven pages were read in all.

| Run | Pages | Created | Merged into an existing entry | Unchanged | Rejected |
|---|---|---|---|---|---|
| ONOUSC | 2 | 62 | 3: Souissi I and Souissi II (Rabat) and Dar Taliba (Oujda), found earlier in OpenStreetMap | 0 | 0 |
| Bayt Al Maârifa | 4 | 0 | 4: the four residences the ONOUSC also lists | 0 | 0 |
| Al Akhawayn | 1 | 1 | 0 | 0 | 0 |
| ONOUSC, next pass | 2 | 0 | 2: the office's facilities added to Souissi I and II | 63 | 0 |

The 66 entries, in 17 cities:

| Kind | Entries | Gender stated | Phone | Address | Facilities |
|---|---|---|---|---|---|
| Public cités universitaires | 31 | 30 | 23 | 29 | 29 |
| Private student residences | 22 | 4 | 0 | 0 | 4 |
| Foyers (Dar Taliba, Dar Talib, Dar Al Aman) | 12 | 1 | 0 | 0 | 0 |
| Campus housing (Al Akhawayn) | 1 | 0 | 1 | 0 | 1 |

- No description or procedure text is stored from these sources: their policy is facts only.
- The ONOUSC's second table gives only the city, the name and the sector of each residence,
  so most private residences and foyers have no contact yet.
- Dar Taliba in Oujda had been waiting for review (OpenStreetMap did not say it houses
  students). The ONOUSC list confirms it, so it was approved, as it would have been had
  the ONOUSC found it first. An administrator's decision is never changed this way.

### Fixed during these runs

- The source that created an entry wrote its "not specified" values over what another source
  had found: the ONOUSC's next pass erased the girls' and boys' pavilions read on Bayt Al
  Maârifa's site. A value that says nothing no longer replaces anything.
- An unchanged entry was rewritten on every pass (63 "updated" on the ONOUSC's second pass).
  Only real changes are written now.
- Facilities from several sources now add up, instead of being kept from the first source only.
- The city a source states now wins over a town named in the street address ("route de
  Témara" in Rabat).

### Public display

Every residence is shown except those an administrator rejected. Entries still waiting
for review (OpenStreetMap entries not yet confirmed as student housing) are listed after
the approved ones, their card says "Public non confirmé", and their page is not offered to search engines (`noindex`); the sitemap lists approved
entries only. On the development database: 92 residences shown, 76 approved and 16
waiting, 1 rejected and hidden. External listings no longer follow this rule: since the
discovery agent (below), an advertisement is public only once an administrator published it.

Possible duplicates for an administrator to look at. Each is an OpenStreetMap entry in a city
where the ONOUSC lists cités under other names, so they were not merged automatically:

| City | OpenStreetMap | ONOUSC, same city |
|---|---|---|
| Rabat | "Cité universitaire Souissi" | Souissi I and II (already merged with their OpenStreetMap entries) |
| Rabat | "الحي الجامعي الدولي" (international cité) | Cité Internationale |
| Kénitra | "Cité Universitaire Al Massira KÉNITRA" | Cité universitaire Kénitra |
| Errachidia | "Cité universitaire" | Cité universitaire Errachidia |
| Tétouan | "Cite Universitaire de Tetouan" | Principale, M'diq, M'diq – Annexe |
| Marrakech | "Cité universitaire Cadi Ayyad" | Principale, Annexe |
| Fès | "Cité Universitaire" | Dhar Mahraz, Saiss I, II and III |

The OpenStreetMap entries carry the map position; the ONOUSC entries carry the address,
phone and facilities. Rejecting one hides it from the site.

## External listings

**0**. No listing source is active:
- the platforms that hold most Moroccan rental listings forbid automated collection (SOURCES.md);
- the candidates that might allow it still need their terms read and a decision recorded.

The external-listings sections of `/search`, `/rooms`, `/studios` and `/colocation` stay empty
until a partner feed or an approved source is switched on. No listing was invented to fill them,
and the test fixtures used to check the pages were removed from the database afterwards.

## Discovery agent — first sessions (13 December 2026)

Run from a development environment against a local PostgreSQL copy of the schema
(migration `20261213120000_discovery_agent` applied), through the environment's
outbound proxy, with the same code and pace as production, with
`npm run collector -- session …`. **Production has not run them.** Every figure
comes from the stored session reports, which are measured from the jobs and the
database.

| Session | Mode | Requests | Result |
|---|---|---|---|
| n° 1 | One source: ONOUSC | 2 | 65 residences created |
| n° 2 | All listing sources | 0 | **No listing source accessible**: 18 sources and the search engine reported not accessible, each with its reason (below). 0 advertisements, 0 drafts |
| n° 3 | One source: Wikidata | 1 | 85 universities created, 14 set aside (no place in Morocco identified) |
| n° 4 | One source: ONOUSC, second pass | 2 | 65 unchanged: nothing rewritten |
| n° 5 | One source: Bayt Al Maârifa | 4 | 4 residences completed (merged into the ONOUSC entries) |
| n° 6 | One source: Al Akhawayn | 1 | 1 residence created |

OpenStreetMap was not run in these sessions: its 138 tiles at 10 s per request,
with the public servers' failures, take hours (see above).

**Advertisements.** Real advertisements discovered by the agent: **0**. Drafts
created: **0**. Pictures collected: **0**. Duplicates: **0**. The reasons, as the
session report gives them:

- Avito, Mubawab, Agenz, Sarouty, MarocAnnonces, Yakeey, HousingAnywhere: blocked
  (terms, robots.txt or anti-bot protection).
- Facebook, Instagram, TikTok, Telegram, WhatsApp, 9rayti, Etudiant.ma: manual only.
- OpenSooq, Logic-Immo, Dyar, Home in Morocco: review not done (terms, robots.txt,
  permission), no adapter.
- Search engine: `BRAVE_SEARCH_API_KEY` not set in this environment.

What would bring real advertisements, in order of effort: the Brave key with a plan
that grants storage rights (leads to the advertisements on the blocked platforms,
without contacting them); manual capture of advertisements found by hand; a review
of the pending sources; partner feeds.

**Workflow checks on a separate test database** (not counted above): a URL captured
by hand on a blocked platform became a draft without any request to that site; it
was absent from `/search` until an administrator published it as a discovery card,
then present; publishing without acknowledging the warnings was refused; a file
that was not an image was refused at upload; screenshots answered 403 to a visitor
who was not signed in.

## Tests

79 tests in `tests/collector/` (61 before the discovery agent). All 79 pass against a throwaway
database. Without a database, 57 pass and the 22 database tests are skipped. No test contacts a
real website.
