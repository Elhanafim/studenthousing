# Collection report

Every number here was measured in the database or counted in the run logs. Nothing is
estimated. The runs were made from a development environment against a local PostgreSQL copy
of the schema, through the environment's outbound proxy, with the same code and pace as production.
**Production has not been collected yet**: these figures show what the first production runs can be expected to find.

Snapshot: **11 December 2026, 08:38 UTC**. The OpenStreetMap run was still in progress at that time.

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

| | At the snapshot |
|---|---|
| Tiles done | 19 of 138: Casablanca-Settat 6/6, Rabat-Salé-Kénitra 4/4, Fès-Meknès 9/9 |
| Residences in the database | 24 |
| — approved automatically (public) | 7: Cité universitaire Souissi, Souissi I, Souissi II and الحي الجامعي الدولي (Rabat), Cité universitaire Al Massira (Kénitra), Cité universitaire (Fès), Résidence universitaire (Meknès) |
| — waiting for an admin (`NOT_CONFIRMED`) | 16: ENSIAS buildings A–E (Rabat), Résidences n°1–6 (El Jadida), Berrechid dormitories and foyer, "H - Bâtiment d'hébergement" (Casablanca), "NAKHIL 4" (Meknès) |
| — rejected | 1: "Ancienne résidence étudiante" (Fquih Ben Salah), a former residence. The filter added since rejects this case automatically |
| Gender policy set | 3, all from explicit OSM tags or names (2 female only, 1 male only). The other 21 are `NOT_SPECIFIED` and the public pages say nothing |
| By region | Casablanca-Settat 10, Rabat-Salé-Kénitra 10, Fès-Meknès 3, Béni Mellal-Khénifra 1 |

What an admin must decide for the 16 pending ones: whether a school's dormitory (ENSIAS,
Berrechid) or an unnamed building counts as student accommodation that students can apply to.
The engine does not decide that from a tag.

### Overpass availability (counted in the logs of the current run, since 11/12 08:14 UTC)

| Server | Failures counted | Kind |
|---|---|---|
| overpass.private.coffee | 26 | 25 × HTTP 200 carrying a database runtime error, 1 × 504 |
| overpass-api.de | 22 | Connection reset (network) |
| maps.mail.ru | 9 | HTTP 504 |

Only maps.mail.ru returned data during these runs. On 4 occasions no server answered for a
tile, and the job retried later from that tile. An empty answer cannot be told apart from an
area with nothing mapped, so empty tiles will be looked at again by the next weekly run.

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
