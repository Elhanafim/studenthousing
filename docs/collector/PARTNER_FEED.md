# Partner listing feed — format version 1

For agencies, residence operators and platforms that agree **in writing** to have
their listings shown on Bayt-Talib. This is the only way listings from a site whose
terms forbid automated collection can appear here. The adapter is
`src/lib/collector/adapters/partner-feed.ts`, and this document follows its schema.

## What the partner provides

An HTTPS URL that returns JSON pages:

```json
{
  "version": 1,
  "listings": [ { "...": "one object per listing, see below" } ],
  "next": "https://partner.example/feed?page=2"
}
```

- `version`: must be `1`.
- `listings`: at most 1,000 objects per page.
- `next`: the URL of the next page. Omit it or set `null` on the last page.
- Optional bearer token. We send `Authorization: Bearer <token>`; the token never appears in our code or database (see *Setting it up*).
- Our requests carry `User-Agent: BaytTalibCollector/1.0 (+https://<our domain>/collecte)`. They follow the pace configured for the source, at most one every second.

## Listing object

Only `id`, `url` and `title` are required. **Send nothing you do not know**: a missing
field stays empty on our side, and we never guess it.

| Field | Type | Notes |
|---|---|---|
| `id` | string ≤ 200 | **Required.** Stable id of the listing in your system |
| `url` | URL | **Required.** Public page of the listing. Students are sent there |
| `title` | string ≤ 500 | **Required** |
| `description` | string ≤ 20,000 | Shown only as far as the agreement allows (full text or excerpt) |
| `price` | number ≥ 0 | Rent amount |
| `currency` | string | Default `MAD`. Another currency is recorded as sent, but no monthly rent is derived from it, so the card says "Loyer non indiqué" |
| `period` | `month` \| `week` \| `day` \| `year` | Default `month`. `day` prices are treated as holiday lets |
| `deposit`, `agency_fee` | number ≥ 0 | MAD |
| `charges` | string ≤ 300 | What the charges cover |
| `utilities_included` | boolean | |
| `min_duration_months` | integer > 0 | |
| `type` | string ≤ 60 | e.g. `room`, `studio`, `apartment`, `colocation`, `residence` (French and Arabic words are understood) |
| `bedrooms`, `bathrooms` | integer ≥ 0 | |
| `size_m2` | number > 0 | |
| `furnished` | boolean | |
| `amenities` | string[] (≤ 40, each ≤ 40) | e.g. `wifi`, `parking`, `climatisation` |
| `city` | string | Moroccan city. Matched against our list of 84 cities and their aliases |
| `neighborhood`, `address` | string | The address is shown only for business advertisers |
| `lat`, `lng` | number | Ignored if outside Morocco. Rounded to about 200 m for private landlords |
| `published_at` | ISO 8601 date or date-time | **Original publication date.** It drives the "Publiée il y a…" label. Do not send the date of your export |
| `updated_at`, `expires_at`, `available_from` | ISO 8601 | |
| `availability` | `available` \| `unavailable` | Omit if unknown |
| `images` | `{url, attribution?}[]` (≤ 30) | Displayed only if the agreement covers images (`imagePolicy`) |
| `contact` | object | `type` (`business` \| `private`), `name`, `phone`, `email`, `url`. For `private`, nothing is published: only a one-way hash is kept, for duplicate detection |
| `booking_url` | URL | |

An object that does not match the schema is skipped. The run's log shows the number
skipped, and the rest of the page is still imported.

## Complete or partial feeds

If the feed always lists **every** active listing, set `feedIsComplete: true`. A
listing missing from a complete run is then queued for verification. It is never removed
on that basis alone: its page has to be gone on three checks over at least 48 hours.
Otherwise, availability comes only from `availability` and from verifying `url`.

## Setting it up (admin)

1. Record the agreement in the source:
   - permission status `GRANTED`;
   - the evidence (who signed, the date, a reference to the agreement);
   - the content policy and image policy it allows.
2. Put the token in an environment variable, e.g. `PARTNER_ACME_TOKEN`, in Vercel (Production) and in `.env` for the CLI.
3. Source config:
   ```json
   { "url": "https://partner.example/feed", "tokenEnv": "PARTNER_ACME_TOKEN", "feedIsComplete": true, "maxPages": 50, "allowedHosts": ["partner.example"] }
   ```
   `tokenEnv` must be the variable's **name** (upper case, digits, `_`), never the token itself.
4. Adapter `partner-feed`, then run "Tester" in the admin (a dry run, nothing stored). Once it is approved, activate the source.

Removing a partner: deactivate the source. Its listings disappear from the public
pages at once, because those pages require the source to be active and approved. The rows stay in the
database for the audit trail.
