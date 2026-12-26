# Sun Center

Sun Center is a timezone-aware solar observatory for Ústí nad Labem. It presents apparent topocentric Sun position, daily solar events, seasonal movement, and year-scale patterns in a technical dashboard designed to keep the data visual and readable.

## Phase 1

The stable Phase 1 dashboard is the **Today** view. It includes:

- live apparent solar altitude and azimuth
- altitude and azimuth movement rates
- shadow length factor and bearing
- timezone-aware date selection and local clock
- sunrise, solar noon, sunset, and civil/nautical/astronomical twilight
- exact solar-maximum altitude at upper culmination
- a five-minute apparent-altitude profile and native SVG daily arc
- DST-aware hourly movement summaries (23, 24, or 25 real hourly samples)

## Phase 2A

### Year

- one computed record for every local civil date, including leap day
- yearly daylight, local-clock sunrise/sunset, maximum-altitude, and daylight-tempo SVG graphs
- interactive selected-date readouts and Astronomy Engine equinox/solstice markers
- longest and shortest day summaries
- seasonal tempo: daylight gained/lost, solar sunrise/sunset shift, and maximum-altitude change per day
- daylight comparisons with the calculated summer solstice, winter solstice, and previous equinox
- explicit DST steps on the sunrise/sunset chart rather than smoothed clock times

### Altitude milestones

The Today view finds rising and descending crossings for apparent solar altitudes 40°, 30°, 20°, 15°, 10°, 5°, and 0°. A ten-minute scan brackets candidate roots, the true daily apparent-altitude maximum is independently refined and inserted into the brackets, and bisection then refines each crossing to within 0.5 seconds. Unreachable thresholds remain unavailable. For the current civil date, the dashboard also identifies the next milestone and whether the Sun is rising or descending.

### Compare

Compare mode supports two to four arbitrary dates plus presets for today, one month ago, both solstices, and both equinoxes. It provides:

- a compact event/daylight/maximum-altitude table
- differences relative to the primary date
- distinct native SVG series for each selected date
- solar-altitude overlays normalized by each date's actual elapsed civil-day duration
- visible 23-hour, 24-hour, and 25-hour day durations

## Phase 2B

### Time Explorer

The Today view has one observation-time source of truth: a selected civil date, a `LIVE`/`INSPECT` mode, and an effective instant. Today opens in live mode and updates from the real clock. Dragging the time scrubber, stepping time, or selecting either visualization enters inspect mode; **NOW** returns to today's local date and resumes live updates. A newly selected non-today date opens at its calculated solar noon when available. Altitude, azimuth, movement rates, direction, shadows, altitude milestones, and both visualization markers all derive from the same effective instant.

The scrubber is an elapsed-instant timeline from the first valid instant of the local date to the start of the next date. For example, 6 September 2026 in `America/Santiago` runs from 01:00 to 00:00 the following day. It is not an `HH:mm` value and does not assume 86,400 seconds. Europe/Prague spring and autumn transition dates therefore have 23-hour and 25-hour tracks. The repeated autumn hour occupies two separate positions and displays its UTC offset when needed. Dawn, sunrise, solar noon, sunset, and dusk markers are positioned by their absolute instants.

### Sun Path

The interactive native-SVG Sun Path uses a conventional polar sky-dome projection: horizon at the outer circle, zenith at the center, north at top, and east at right. Radial distance is linear in zenith angle (`90° − altitude`) and angular position follows Astronomy Engine's compass azimuth. The selected date path can be clicked or keyboard-stepped to inspect its exact sampled instant; hover reports local time, altitude, and azimuth. Calculated sunrise, solar noon, and sunset are marked.

Selected, summer-solstice, and winter-solstice paths can be toggled independently. Solstice dates come from Astronomy Engine `Seasons()`, not fixed calendar dates, and reference paths are visually subordinate. The path geometry is memoized by date/year, so live clock ticks move only the current marker.

The dome represents only the visible hemisphere. When the selected Sun is below the horizon, Sun Center does not place it falsely inside the dome: a dashed horizon-edge indicator preserves its azimuth while the telemetry and path status report its exact negative altitude.

## Local horizon and direct sun

Select a station, then open **Today → Direct sun → Edit horizon**. Stand at the spot you want to model. Enter the compass bearing of each corner of the skyline, clockwise from true north (east 90°, south 180°), and its angle above horizontal in degrees. For a roof spanning east, try these four points.

| Azimuth | Altitude | Feature |
| --- | --- | --- |
| 75° | 0° | Clear sky before the roof |
| 80° | 25° | Left corner |
| 100° | 25° | Right corner |
| 105° | 0° | Clear sky after the roof |

Use **+ Add point** for each extra row. **Preview** updates the Sun Path mask, the gold time band, direct and shaded totals, and Compare. Editing another value returns to the saved profile until you preview again. **Save horizon** keeps the preview, **Cancel** discards it, and **Reset this station** immediately restores a flat horizon for this station alone.

- Enter up to 360 distinct bearings in any order. Azimuth must be 0–360° and altitude 0–90°. Both 0° and 360° mean north, so entering both is a duplicate. Heights interpolate linearly between neighbours, including across north. An empty profile is 0° everywhere. One point sets the same height in every direction.
- **Preview example** loads two fictional obstacles only on request. For a synthetic station at 50° N, 14° E in Europe/Prague on 2026-06-21, expect three windows and about 13 h 36 min of direct sun. The example stays unsaved until you choose to save it.
- Select a coloured segment to inspect its start. Select either time in the table to inspect that boundary. Tab and Enter or Space work on the same buttons. **Compare** shows windows for two to four dates and opens the corresponding date and instant in **Today → INSPECT**. **NOW** resumes live updates.
- Profiles stay in this browser under a versioned key containing station ID, coordinates and effective elevation (unknown counts as 0 m). Renaming preserves the profile. Switching stations or moving a station selects a separate profile. Unfinished drafts stay in memory for their original station and position until you save, cancel, reset or reload. A damaged record falls back to flat with a warning. Failed saves and resets apply only in the current session.

### Find a continuous stretch of sun

Open **Today → Direct sun → Seven-day direct sun planner**. The first row is the observation date at the active station. The next six follow its local calendar. The station's time zone above the filters applies to both clock times and weekdays, even when your browser is in another zone.

1. Choose **Weekdays** (Monday–Friday), **Weekend** or **All days**. Use the individual checkboxes to adjust the selection. Clearing every day leaves no matches.
2. Keep **All day** or choose **Custom range**. For sun after work, try **Weekdays** with 16:00–18:00. For weekend mornings, try **Weekend** with 08:00–12:00. The start is included and the end excluded. Missing or equal times show an error and clear the winner.
3. Set **Minimum continuous sun** to 0, 30, 60 or 120 minutes. Each stretch must reach the minimum **after** clipping to your hours. **Best of the week** marks the longest qualifying stretch. Ties favour the earlier UTC start.
4. Choose **Inspect** to focus Time Explorer at the exact start of the qualifying stretch. The week now begins on that date. **Reset filters** restores all seven days, all day and 0 minutes. Filters stay in the mounted planner while collapsed and are never saved.

Each band spans the day's actual elapsed time. The background segments, window count and **total** cover all direct sun. Highlights and **eligible** count only qualifying stretches. Expand **Original sun windows** to check the unfiltered times when using a custom range or excluding a day. Short intersections appear as **Below minimum**. Sums and comparisons use elapsed milliseconds before rounding to seconds. For example, 1,799,999 ms displays as 30 minutes but falls below a 30-minute minimum.

| Synthetic direct sun | Available hours | Total | Eligible at 60 min | Eligible at 120 min |
| --- | --- | --- | --- | --- |
| 14:40–17:10 | 16:00–18:00 | 150 min | 16:00–17:10 (70 min) | None |
| 08:00–08:30 and 09:00–09:45 | 08:00–12:00 | 75 min | None | None |

**Overnight hours** apply separately to each selected date. Selecting only Monday with 22:00–02:00 includes Monday 00:00–02:00 and Monday 22:00–midnight. Tuesday morning requires selecting Tuesday. Even uninterrupted polar daylight splits at midnight.

**Clock changes** skip missing minutes and include both occurrences of repeated minutes. With synthetic all-day sunlight in `Europe/Prague`, 01:45–03:15 lasts 30 minutes on 2026-03-29 and 150 minutes on 2026-10-25. On the latter date, 02:15–02:45 gives two separate 30-minute stretches, first UTC+02:00 and then UTC+01:00. Neither meets a 60-minute minimum. Times include offsets and an end on another date includes that date.

A skipped date is marked unavailable and has no total. If selected first, its daily views stay hidden until you choose a valid date, inspect a later stretch or return to **NOW**. The underlying daily model assumes one continuous interval per date. Rare historical clock changes that briefly return to the previous date (for example, `America/St_Johns` on 2006-10-29) can misassign time between rows. Custom hours can only clip windows already in that row.

Changes to the station, observation date or active horizon (including previews, imports and resets) update the open plan. The same 30-second sampling limits as the daily view apply. The plan estimates clear-sky geometry only. It cannot predict cloud cover, energy yield or panel output.

### Transfer one horizon to another device

1. On the desktop, select **Today → Direct sun**. Finish editing with **Preview → Save horizon**, or choose **Cancel** to keep the previous profile. **Export saved horizon** downloads `sun-center-horizon.json` for the active station. Export requires a successfully stored profile, including a saved flat horizon.
2. **The file contains the exact coordinates and elevation.** Move it privately to your phone. Sun Center reads and writes the file locally. It includes no station name, internal ID, time zone or history.
3. On the phone, select or create a station with exactly the same latitude, longitude and elevation. Unknown elevation counts as 0 m. The local ID can differ. Choose **Import horizon** and select one UTF-8 JSON file up to 64 KiB (65,536 bytes).
4. Review the unsaved points and direct sun windows. If you edit the angles, choose **Preview** again. **Save horizon** replaces the active station’s profile. **Cancel** keeps the previous profile. An empty points array previews a flat horizon.

While a file is being read, **Cancel import**, another file selection, editing or switching stations invalidates the pending result. When a draft is open, save or cancel it before starting another import. If saving fails, the warning means that the change lasts only until reload and cannot be exported.

Example version 1 file for a synthetic station. These points give a 15° horizon at north. Only the fields shown are accepted. The same angle and point limits apply as in the editor.

```json
{
  "version": 1,
  "station": { "latitude": 0, "longitude": 0, "elevationMeters": 0 },
  "points": [
    { "azimuthDeg": 45, "altitudeDeg": 22.5 },
    { "azimuthDeg": 270, "altitudeDeg": 0 }
  ]
}
```

### Reading the results

Direct sun means the apparent centre is above the interpolated skyline. Shaded time counts only periods when the centre is above 0° but blocked. The model assumes opaque obstacles down to the horizon and clear weather. Astronomical sunrise and sunset retain their separate limb and refraction calculation, so a flat profile can give slightly different times.

Windows include the start and exclude the end. Durations use elapsed UTC milliseconds between local day boundaries. The band spans the actual 23, 24 or 25 hours, with UTC offsets distinguishing repeated clock times. A window reaching the next day has no closing transition inside this day. The next change is the next detected transition within the selected day.

The live and inspected status in Direct sun and Sun Path uses the exact position at the selected instant. The daily calculation samples every 30 elapsed seconds and bisects isolated changes to 1 ms. Excursions of 30 seconds or less may be missed, including multiple crossings between samples. A single contact does not split a window. Displayed times have second resolution. The refinement precision describes the numerical search, not the accuracy of the skyline measurements. The five-second midpoint test allows half a bin plus 1 ms per threshold crossing, or 5.002 seconds for two crossings. Shade combines the errors of both thresholds.

### Local verification

1. Try the example in dark and light themes at 360 px and on a wide display. Check the time band, all window columns and offset labels. On the wide SVG, click the arc through the mask and step it with the arrow keys. A constant 45° horizon should reach halfway to the centre.
2. Compare 2026-03-29 and 2026-10-25 in Europe/Prague. Check 23 h and 25 h tracks. Activate a boundary by keyboard, check the date and time in Today and return with NOW. Switch stations while previewing and verify that the draft disappears from the other station and returns at the original one.
3. To measure scrubbing, count calls to `getHorizonDay` and `getYearSolarStatistics` after the profile and date have settled. In an offline Chromium test with the two-obstacle profile, 20 ArrowRight presses on the Today time slider within one date added **0 daily and 0 annual calls**. The selected instant changes independently of the memoized days.

#### Planner walkthrough

1. Use a synthetic station at 50° N, 14° E, elevation 0 m, in `Europe/Prague` with a flat horizon. Set 2026-03-29. Tab to the planner and press Enter. Check seven dates through April 4, a 23-hour first band and matching first-day windows in Direct sun. Repeat on 2026-10-25 for a 25-hour band.
2. Use Tab and Space to select **Weekdays**, then Tab to **All day** and use the arrow keys to select **Custom range**. Try 15:00–17:00. Set the minimum to 60 minutes and check that original totals stay fixed as highlights change. Make both times equal and check that the winner and Inspect buttons disappear. Restore the range and activate a later qualifying stretch with Enter or Space. Verify focus moves to Time Explorer and **INSPECT** shows the selected date and clipped start. Choose **Reset filters**.
3. With the planner open, import this matching file for the Prague test station. The 90° profile should remove all windows. Save it, then use **Edit horizon → Reset this station** to restore the flat results.

   ```json
   {"version":1,"station":{"latitude":50,"longitude":14,"elevationMeters":0},"points":[{"azimuthDeg":0,"altitudeDeg":90}]}
   ```

4. Select 2011-12-30 and switch to a synthetic station at 14° S, 172° W in `Pacific/Apia`. Check the first row says **Local date unavailable**, followed by December 31 exactly once. Select December 29 and then December 30 directly to exercise the date picker too.
5. Check both themes, reduced motion and keyboard focus at 360 px and on a wide screen. Opening the planner should add no page-wide horizontal scroll.

#### Planner measurements

- In an offline Chromium test with a single React mount, a counter in `getHorizonDay` recorded one call with the planner closed and seven after opening. Two live ticks, a minimum change and four ArrowRight steps within the date left the count at seven. The active 90° import and flat reset each added seven calls. Development Strict Mode may repeat renders.
- In an offline Chromium test at the synthetic Apia station above, opening the planner on the skipped date took the daily call count from 1 to 7. With 12:00–13:00 selected, Space on the first **Inspect** focused Time Explorer at 2011-12-31 12:00 UTC+14:00. Changing date took the count to 14. Day presets, an individual checkbox, changing the minimum, invalid hours, resetting filters and an ArrowRight step within the date left it at 14.
- For a reproducible workload, use the Prague test station above on 2026-06-21 with one point per integer bearing from 0 to 359 and altitude `(bearing * 17) % 70` degrees. In one offline Node 20.19.2 run, `getHorizonWeek` without a cached first day took **245 ms** for seven days and 297 windows. Filtering weekdays to 16:00–18:00 gave 35 stretches. Each weekday had over an hour in total within those hours, yet no single stretch lasted 30 minutes. With that minimum, `getHorizonAvailability` took **0.78 ms** per call (median of 100 warm runs with `performance.now()`). Rendering is excluded. Timings depend on the machine.
- Run `npm test --offline -- src/astronomy/horizonWeek.test.ts src/astronomy/horizonAvailability.test.ts src/components/HorizonWeek.test.tsx src/components/HorizonAvailability.test.tsx` to check daily results, clipping against independent UTC minutes, Inspect targets and calculation counts. No elapsed-time threshold is required.

## Astronomy and time handling

Astronomical calculations use [Astronomy Engine](https://github.com/cosinekitty/astronomy) 2.1.x. Apparent Sun position is calculated from topocentric equatorial coordinates and transformed to horizontal coordinates with Astronomy Engine's normal atmospheric-refraction model. Sunrise and sunset use its dedicated limb/refraction-aware rise/set search. Twilight uses conventional solar-center altitudes, solar noon uses upper meridian transit, and seasonal events use `Seasons(year)`; calendar dates are not hardcoded.

Civil dates and IANA timezone conversion use Luxon with the selected station’s timezone. A civil day in `Europe/Prague` can contain 23, 24, or 25 elapsed hours.

Yearly sunrise and sunset changes intentionally expose two semantics:

- **local-clock change** — the difference between displayed wall-clock times, including a DST offset jump
- **absolute solar change** — the UTC interval between consecutive events minus 24 hours, which describes the day-to-day astronomical shift without mislabeling DST as a one-hour solar movement

Daylight-duration and maximum-altitude changes are direct physical differences and do not need a DST correction.

The existing numerical regression fixtures are generated from the installed Astronomy Engine version. Sun Center does not claim independent astronomical validation.

## Technology

- React 19 and TypeScript
- Vite 8
- Astronomy Engine
- Luxon
- native responsive SVG (no charting framework)
- Vitest and Oxlint

## Development

Install dependencies:

```sh
npm install
```

Start the development server:

```sh
npm run dev
```

Run validation:

```sh
npm test -- --run
npm run lint
npm run build
```

Preview the production build:

```sh
npm run preview
```
