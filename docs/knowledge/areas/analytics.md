# Analytics and review prompt

Tags: `analytics`, `telemetry`, `review`, `privacy`, `opt-out`, `attempts`, `funnel`

Paths: `src/core/analytics/`, `src/core/review/`, `src/storage/telemetryStore.ts`,
`src/storage/privacyNotice.ts`, `src/platform/telemetryClient.ts`,
`src/platform/reviewPrompt.ts`, `src/state/useUsageTelemetry.ts`,
`src/components/ReviewPrompt.tsx`, `src/components/PrivacyNotice.tsx`

## Intent

Measure how the tuner is used without audio, names, or ads. Ask for a store
rating after three successful sessions. Settings controls usage statistics.
The rating prompt uses local session counts independently of that switch.
Events stay off until the current privacy
policy (`2026-12-30`) is accepted from the in-app banner. The banner links to
`https://anystring.app/privacy.html` and shows on web, PWA, and the native shell.

## Existing events

`app.open`, `screen.view`, `mic.start`, `mic.error`, `tuning.select`,
`tuning.save`, `session.end`, `review.request`.

Custom tunings travel as `preset: "custom"` or `"draft"`. Session length is a
bucket. Locale is a language subtag. Frequencies and custom names never leave
the device.

Ingest is TelemetryDeck (`POST https://nom.telemetrydeck.com/v2/`) with a
SHA-256 client hash. App id is `__TELEMETRY_APP_ID__` from `TELEMETRYDECK_APP_ID`.
A blank id is a no-op (CI, local without secrets).

Public App Store counts are a separate server snapshot
(`npm run store:ratings:publish`, ingest v3). They are not sent by the app.
`store.ratings` carries the total. `store.reviews` carries the written-review
count and text. `store.country` carries one storefront, labeled with its star
or its average. The time on those signals is the report run. Written reviews
keep the date Apple published inside the text.

## Audio health

`audio.health` contains only `platform`, `version`, `action` and `result`.
The same consent and transport gates apply as for tuning attempts. There are
no device labels, error strings, audio values or extra identifiers. Local
hints and recovery keep working with analytics disabled.

Group counts by platform and version. For `capture-stall` (no callbacks)
and `capture-interruption` (stream lost), `retrying` records an automatic
rebuild and `recovered` requires a fresh callback from a live, unmuted track, including a silent one.
`failed` includes expiry, rejected opens and a later loss with the retry
budget already spent. Report that count separately. A Stop, app exit or
opt-out can leave a retry without a result. These counts cannot establish
individual recovery outcomes or tuning success.

`capture-busy` with `hint` counts unreadable microphone opens. Divide by
`mic.error` counts for the share among reported open errors. `capture-clipping`
with `hint` fires at most once per graph. Compare with `mic.start` counts as
an approximate incidence per open, subject to interruptions, consent changes
and event loss. Keep these panels separate from v1 and v2.

`capture-idle` records at most one `idle` and one `active` per capture graph.
Count each result relative to reported `mic.start` events for the same build
and platform. This approximates how often window copying slows down and
returns to full rate. A preview, change of noise floor or invalid sample can
also restore full rate. Neither event identifies a played note, an attempt
outcome or saved energy. Hidden and opted-out intervals and missing events
can leave transitions unpaired.

## What v1 measures

Keep `session.end` in a separate historical panel. `stepSession` accumulates any
displayed hit or downward pass over one uninterrupted React listening interval.
A single displayed reading suffices. The display can retain a lock out to 14¢.
An unresolved unison alone does not count. The end event takes the **last**
instrument and screen. Guitar hit → bass → Stop therefore reports bass success.
`sessionID` belongs to the transport instance and can span many microphone cycles.

Autostart can be silent. A transition through starting can split a cycle.
Background time can inflate a soft-resumed session. A page killed while listening
may never report an end. Events dropped before consent are not replayed and
v1 can report an end for a cycle that began before consent. The local review
counter still uses this same v1 success rule, independently of the network.

In the supplied 30-day sample, 526/995 = 52.86% of **received v1 ends**
had a hit, 469 had none, and 72 of those were in the ≥300 s bucket.
These counts cannot recover player intent, the number of users, missing ends
or the number of instruments tuned. Do not backfill v2 from them.

## Tuning attempts v2

`src/core/analytics/attempt.ts` processes fresh windows from
`src/state/useAttemptTelemetry.ts`. Schema version is in the event prefix.
Each event repeats a random in-memory `attemptId`, `platform`, bundled `version`,
selected `instrument`, `mode` (strings/chromatic), `selection`
(auto/manual/nearest) and `origin`. In chromatic mode the instrument is only
the previous selection. Use mode as the primary split.

`calibration` is `lower`, `standard` (440 Hz) or `higher`. Treat missing values
as unknown. Compare distinct v2 starts in each group with all distinct v2
starts carrying the field. Changing A4 splits a live attempt even within one
group. The separate `tuner.calibration` event counts saved changes while
visible and opted in. It carries only the group, platform, version and
instrument. Neither event transmits the exact frequency.

| Event                | Once per ID                                                                                                                                                                                                                      |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tuning.v2.start`    | Foreground listening is available. Only origins `auto`, `user`, `restart` indicate an actual successful graph open. `resume` is a confirmed soft resume. `context` and `consent` begin independent observations of a live graph. |
| `tuning.v2.signal`   | First unsuppressed 8192-sample window with DC removed and RMS ≥0.005, independent of the quieter detector floor. Counts energy before clarity filtering. A room sound or a tap can qualify.                                      |
| `tuning.v2.pitch`    | First fresh detector estimate passing range, clarity, frequency-specific RMS, jump and three-reading publication gates, with signal.                                                                                             |
| `tuning.v2.stable`   | Three consecutive accepted measurements within ±8¢ on the same resolved string index or chromatic MIDI note.                                                                                                                     |
| `tuning.v2.complete` | Strings only. Every distinct target index reached stable in this attempt. This does not verify simultaneous tuning or user intent to tune them all.                                                                              |
| `tuning.v2.end`      | Observed boundary, with `reason`, final `outcome`, `durationMs` since start and, when a signal exists, `activeMs = durationMs - signalMs`. Active time includes pauses after the signal.                                         |
| `tuning.v2.error`    | Failed acquisition, with its own ID and `failure` (permission-denied, no-microphone, unavailable). No listening start or tuning failure inferred.                                                                                |

The 4096-sample hop at 44.1–48 kHz gives 171–186 ms between the first
and third matching readings, about 512–557 ms from cold capture including
confirmation. A gap over 250 ms, an outlier, dropout, suppressed reference
tone or different target breaks the hold. Use the current accepted estimate,
before the rolling median, UI lock, damping, downward-pass credit or checkmarks.
This avoids awarding the same transient multiple times. Windows overlap.
The criterion needs field validation on real microphones.

A tuning ID or ordered target change (including edits within one draft),
instrument, screen or auto/manual change closes the prior ID with `context`.
Choosing another manual string keeps the attempt and requires a fresh hold.
The tuning key, notes, cents, levels, frequencies and samples stay local.
Other reasons are `stop`, `background` (hidden/pagehide), `interruption`
(rebuild) and `mic-error` if a live observation ends in error. A failed
rebuild reports an interruption and a separate failed acquisition.
No synthetic Stop on cleanup. Foreground resumes never include hidden time.

Times are monotonic elapsed milliseconds from the observation start, rounded
once per milestone. Subsequent stages and the end repeat `signalMs`, `pitchMs`
and `stableMs` as available. Missing values are absent. Zero is valid.
The existing [ingest v2](https://docs.telemetrydeck.com/ingest/v2/) transport
serializes payload values as strings. The transport version is unrelated to
the event schema. The settings switch and current policy gate all sends.
Disabling statistics discards the attempt without sending a final event and
invalidates pending digests. Re-enabling starts fresh. Already dispatched
requests cannot be recalled. No queue, audio log or durable attempt ID.
Keepalive helps on page exit but does not guarantee delivery.

## Dashboard v2 query plan

Use the Anystring app, production events only and a complete UTC start interval
[A,B). Wait until at least B + 24 h to reduce right censoring. Read through
a recorded cutoff C ≥ B + 24 h. Re-run with a longer follow-up to check
sensitivity. Keep short observations. Split by platform, version, instrument
and mode. Show selection, origin and end reason as secondary filters.
Give every rate its numerator and denominator. Display N/A at zero denominator.

### TelemetryDeck queries

For a live distribution of received ends, paste this [TQL groupBy](https://docs.telemetrydeck.com/tql/query-types/groupBy/)
in a new insight scoped to this app. The [theta sketch](https://docs.telemetrydeck.com/tql/query-elements/aggregators/)
counts approximate distinct IDs. The time filter here is receipt of the end.
Use `tuning.v2.error` and replace the last two dimensions with `failure` and
`origin` for the microphone panel. Use `tuning.v2.start` grouped by `origin`
for listening availability. Never subtract independent sketches to infer loss.

```json
{
  "queryType": "groupBy",
  "granularity": "all",
  "filter": { "type": "selector", "dimension": "type", "value": "tuning.v2.end" },
  "dimensions": [
    {
      "type": "default",
      "dimension": "platform",
      "outputName": "platform",
      "outputType": "STRING"
    },
    {
      "type": "default",
      "dimension": "version",
      "outputName": "version",
      "outputType": "STRING"
    },
    {
      "type": "default",
      "dimension": "instrument",
      "outputName": "instrument",
      "outputType": "STRING"
    },
    {
      "type": "default",
      "dimension": "mode",
      "outputName": "mode",
      "outputType": "STRING"
    },
    {
      "type": "default",
      "dimension": "reason",
      "outputName": "reason",
      "outputType": "STRING"
    },
    {
      "type": "default",
      "dimension": "outcome",
      "outputName": "outcome",
      "outputType": "STRING"
    }
  ],
  "aggregations": [
    { "type": "thetaSketch", "fieldName": "attemptId", "name": "Attempts" }
  ]
}
```

For cohort metrics, use this [TQL scan](https://docs.telemetrydeck.com/tql/recipes/listing-events/)
over [A,C) in the same app and production scope. The API also requires the
organization's namespace and app filters. Split into smaller contiguous
intervals if a limit is reached, combine them **before** grouping and check
for truncation. The [event filter](https://docs.telemetrydeck.com/tql/query-elements/filters/) excludes v1 and never needs client identifiers.

```json
{
  "queryType": "scan",
  "limit": 10000,
  "columns": [
    "__time",
    "type",
    "attemptId",
    "origin",
    "platform",
    "version",
    "instrument",
    "mode",
    "selection",
    "signalMs",
    "pitchMs",
    "stableMs",
    "activeMs",
    "durationMs",
    "outcome",
    "reason",
    "failure"
  ],
  "filter": {
    "type": "regex",
    "dimension": "type",
    "pattern": "^tuning\\.v2\\.(start|signal|pitch|stable|complete|end|error)$"
  }
}
```

### Cohort calculation

The following SQL is for the scan result `events` with UTC receipt times
normalized to epoch milliseconds. Bind `:a` and `:b` in the same units.
It uses standard window functions and runs locally in SQLite.
Check for missing IDs, conflicting dimensions or multiple different ends on
one ID before computing rates. Investigate those rows separately.

```sql
WITH attempts AS (
  SELECT "attemptId", platform, version, instrument, mode, origin,
         MIN(CASE WHEN type='tuning.v2.start' THEN __time END) AS opened,
         MIN(CASE WHEN type='tuning.v2.error' THEN __time END) AS failed,
         MAX(CASE WHEN type='tuning.v2.end' THEN 1 ELSE 0 END) AS ended,
         MAX(CASE WHEN type='tuning.v2.complete' OR outcome='complete' THEN 1 ELSE 0 END) AS done,
         MIN(CAST(NULLIF("signalMs",'') AS BIGINT)) AS s,
         MIN(CAST(NULLIF("pitchMs",'') AS BIGINT)) AS p,
         MIN(CAST(NULLIF("stableMs",'') AS BIGINT)) AS h,
         MAX(CAST(NULLIF("activeMs",'') AS BIGINT)) AS active_ms,
         MAX(selection) AS selection, MAX(outcome) AS result,
         MAX(reason) AS reason, MAX(failure) AS failure
  FROM events
  WHERE "attemptId" IS NOT NULL AND "attemptId" <> '' AND type LIKE 'tuning.v2.%'
  GROUP BY "attemptId", platform, version, instrument, mode, origin
), cohort AS (
  SELECT *, h-s AS latency
  FROM attempts WHERE opened >= :a AND opened < :b
), ranked AS (
  SELECT *, ROW_NUMBER() OVER (
    PARTITION BY platform, version, instrument, mode
    ORDER BY CASE WHEN latency IS NULL THEN 1 ELSE 0 END, latency
  ) AS pos,
  COUNT(latency) OVER (PARTITION BY platform, version, instrument, mode) AS n
  FROM cohort
)
SELECT platform, version, instrument, mode,
       COUNT(*) AS starts, COUNT(s) AS signals, COUNT(p) AS pitches, COUNT(h) AS hits,
       SUM(done) AS completions, SUM(ended) AS ends, SUM(1-ended) AS unknown_ends,
       SUM(CASE WHEN origin IN ('auto','user','restart') THEN 1 ELSE 0 END) AS opens,
       SUM(CASE WHEN s IS NULL THEN ended ELSE 0 END) AS silent,
       SUM(CASE WHEN s IS NOT NULL THEN ended ELSE 0 END) AS active_ends,
       SUM(CASE WHEN p IS NOT NULL THEN ended ELSE 0 END) AS pitched_ends,
       SUM(CASE WHEN s IS NOT NULL AND p IS NULL THEN ended ELSE 0 END) AS no_pitch,
       SUM(CASE WHEN p IS NOT NULL AND h IS NULL THEN ended ELSE 0 END) AS no_hit,
       SUM(CASE WHEN h IS NOT NULL THEN ended ELSE 0 END) AS stable_ends,
       SUM(ended * done) AS complete_ends,
       AVG(CASE WHEN 2*pos BETWEEN n AND n+2 THEN latency END) AS median_ms,
       MAX(CASE WHEN 10*pos >= 9*n AND 10*(pos-1) < 9*n THEN latency END) AS p90_ms
FROM ranked GROUP BY platform, version, instrument, mode
```

To count acquisition errors, keep the `attempts` CTE and replace the remainder with
`SELECT platform, version, instrument, mode, failure, COUNT(*) FROM attempts WHERE failed >= :a AND failed < :b GROUP BY platform, version, instrument, mode, failure`.
For orphans, count rows in `attempts` with `opened IS NULL AND failed IS NULL`.
A boundary or dropped start can cause an orphan. Report it separately.
For a breakdown of observed ends by selection, termination reason, outcome and
duration, keep the first two CTEs and replace the ranked CTE and final query
with the following statement, removing the comma after the cohort CTE.

```sql
SELECT platform, version, instrument, mode, selection, origin, reason, result,
       CASE WHEN active_ms IS NULL THEN 'silent'
            WHEN active_ms < 10000 THEN 'under 10s'
            WHEN active_ms < 300000 THEN '10s to under 5m'
            ELSE '5m or more' END AS band,
       COUNT(*) AS observations
FROM cohort WHERE ended=1
GROUP BY platform, version, instrument, mode, selection, origin, reason, result, band
```

For aggregated slices change **both** window partitions and the final grouping.
Never average segment percentages or percentiles.

| Panel               | Numerator / denominator or distribution                                                                                                                                                                                                                                            |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Acquisition         | `opens / (opens + errors)` and `errors / (opens + errors)`. Show error categories separately. Restrict to physical graph opens for this metric.                                                                                                                                    |
| Observed funnel     | `signals / starts`, `pitches / signals`, `hits / pitches`, strings-only `completions / hits`. Later timestamps and complete outcomes recover missing intermediate events. Include known milestones from open IDs. These are observed reach rates, subject to incomplete follow-up. |
| No signal           | `silent / ends`, including silent autostarts. Show `origin=auto` separately. Silent opens never enter the active denominator.                                                                                                                                                      |
| Active diagnostics  | `no_pitch / active_ends`, `no_hit / pitched_ends` and `(no_pitch + no_hit) / active_ends`. Split no_hit by `off-target`, `ambiguous` and `transient`. A stopped observation can reflect a user decision.                                                                           |
| Stable and complete | `stable_ends / active_ends` and strings-only `complete_ends / active_ends`. Also show observed strings-only `completions / signals` including open IDs. Chromatic completion is undefined.                                                                                         |
| Speed               | Median and nearest-rank P90 of `stableMs - signalMs` for IDs with both milestones, including open ones. Also run with `h AS latency` for start-to-hit. Report N and reach rate alongside these conditional times.                                                                  |
| Missing ends        | `unknown_ends / starts`. A missing end can mean still active, opt-out, kill or delivery loss. Never label it a failed tuning. Show missing ends by last known milestone.                                                                                                           |
| Long attempts       | Among active ends, compare the outcome mix at `activeMs >= 300000` with shorter bands. Do not remove short attempts from the headline metrics.                                                                                                                                     |

Use separate charts for data quality, mic availability, signal → pitch,
pitch → stable, and string completion. Compare bass and double bass against
guitar for detection loss, manual against auto for ambiguous or fleeting hits,
and fresh opens against resume/restart for silent capture by platform and version.
A rise in time to stable with unchanged pitch reach points to a different
investigation than a fall in pitch reach. None establishes hardware failure,
pitch accuracy, practice intent or causality without controlled recordings
or physical device tests. Monitor selection bias after renewed consent.

## Review

Three in-tune listen sessions → native StoreKit / Play In-App Review, or a web
banner with App Store and Play links. Same version is not asked twice. A new
version waits 90 days.

## Storage keys

| Key                              | Meaning                                |
| -------------------------------- | -------------------------------------- |
| `anystring.v2.analyticsEnabled`  | `'0'` opted out; missing or `'1'` on   |
| `anystring.v2.analyticsClientId` | random install id, hashed before send  |
| `anystring.v2.reviewState`       | `{ successfulSessions, lastRequest }`  |
| `anystring.v2.privacyAccepted`   | accepted policy version (`2026-12-30`) |

## See also

- [storage.md](storage.md) · [state.md](state.md) · [native-shell.md](native-shell.md)
  · [components.md](components.md)
