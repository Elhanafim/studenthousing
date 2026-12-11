# Collection report

Every number here was measured in the database or counted in the run logs. Nothing is
estimated. The runs were made from a development environment against a local PostgreSQL copy
of the schema, through the environment's outbound proxy, with the same code and pace as production.
**Production has not been collected yet**: these figures show what the first production runs can be expected to find.

Snapshot: **11 December 2026, 10:11 UTC**. The OpenStreetMap run was still in progress at that time: regions 1–9 were complete, and region 10 (Guelmim-Oued Noun) was under way.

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

The run covers the 12 regions in 138 tiles of at most 1°, one Overpass request per tile, at least 10 s apart.
It started on 11/12 at 08:14 UTC.

| | At the snapshot |
|---|---|
| Tiles done | 80 of 138. Complete: Casablanca-Settat, Rabat-Salé-Kénitra, Fès-Meknès, Tanger-Tétouan-Al Hoceïma, Marrakech-Safi, Souss-Massa, Oriental, Béni Mellal-Khénifra, Drâa-Tafilalet. In progress: Guelmim-Oued Noun (3 of 10). Not reached yet: Laâyoune-Sakia El Hamra, Dakhla-Oued Ed-Dahab |
| Requests made by the job | 298 (every server tried counts, including failures) |
| OSM elements received / kept by the housing filter | 62 / 41. The other 21 were places named after a cité but not housing (pharmacies, shops, mosques, clinics…), or former residences |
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

**Gaps that are not facts about Morocco.** Souss-Massa (8 tiles) and five of the six Marrakech-Safi
tiles came back empty. So did 60 of the 81 tile answers overall. Agadir, for one, has a university.
Only one server answered at all, and in an earlier run that morning it returned empty results for
Casablanca and Rabat tiles that later gave data (18 elements for Rabat tile 1). These empty tiles may therefore be mirror gaps rather
than unmapped areas. A spot check around Agadir got HTTP 504 and was not repeated. The
weekly run queries every tile again.

### Overpass availability (counted in the logs of this run)

| Server | Failures counted | Kind |
|---|---|---|
| overpass.private.coffee | 116 | 114 × HTTP 200 carrying a database runtime error, 2 × 504 |
| overpass-api.de | 108 | Connection reset (network) |
| maps.mail.ru | 45 | HTTP 504 |

Only maps.mail.ru returned data. On 26 occasions no server answered a tile. Each time the job
waited and resumed from its saved cursor. Only one finished tile was requested twice: Casablanca-Settat 6/6,
whose checkpoint had not been saved when a failure followed it.
Since the queue change made during this run, a failure counts toward the job's limit
only if no tile was completed since the previous failure.

## External listings

**0**. No listing source is active:
- the platforms that hold most Moroccan rental listings forbid automated collection (SOURCES.md);
- the candidates that might allow it still need their terms read and a decision recorded.

The external-listings sections of `/search`, `/rooms`, `/studios` and `/colocation` stay empty
until a partner feed or an approved source is switched on. No listing was invented to fill them,
and the test fixtures used to check the pages were removed from the database afterwards.

## Tests

51 tests in `tests/collector/`. All 51 pass against a throwaway database. Without a database, 42
pass and the 9 database tests are skipped. No test contacts a real website.
