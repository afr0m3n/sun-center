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

### Saved stations

With at least two stations saved, expand **Today → Saved stations** below Time Explorer. Move the slider to inspect each station's local date, time, UTC offset, solar altitude and azimuth at the same instant. **NOW** resumes live updates. The highlighted row marks the active station. These readings omit local horizon profiles. **Compare** still compares dates at the active station.

Try two fictional stations, Hill (50° N, 14° E, `Europe/Prague`) and Island (28° N, 16° W, `Atlantic/Canary`). With Hill active on 25 October 2026, inspect the first 02:30, then press **+1 hour**. Both clocks repeat, and their offsets distinguish the two instants.

| UTC | Hill | Island |
| --- | --- | --- |
| 00:30 | 02:30 UTC+02:00 | 01:30 UTC+01:00 |
| 01:30 | 02:30 UTC+01:00 | 01:30 UTC+00:00 |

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

### Will the garden still get sun at 18:00?

Choose a station, set **Year selected date** in **Year** and expand **Annual direct sun map**. The map uses the station's local calendar and current horizon, including an unsaved preview. The default query checks exactly 18:00:00 on each date. Select the first or last matching date to see its windows. Check the count too, since obstacles can split the season into separate stretches.

Try a synthetic garden at 50° N, 14° E, 0 m in `Europe/Prague`. For 2026 with a flat horizon, 224 dates have sun at 18:00, from March 11 to October 20. To model a roof to the west, open **Today → Direct sun → Edit horizon** and preview these (azimuth, altitude) pairs in degrees. Use (230, 0), (240, 25), (280, 25) and (290, 0). In **Year**, select 2028. Expect **71 dates** at 18:00, first May 21 and last July 30. **Blocked** measures the daylight lost to the skyline across all hours, about 524 h 20 min for this roof in 2028.

- Read dates left to right and local times from midnight at the top. Gold means direct sun, blue means blocked, dark navy means night and pink means unavailable. Each canvas column represents one of 365 or 366 dates. A row samples the start of a minute. Scaling can hide short events, so use **Date**, **Local time** and **Direct sun windows** for precision. **Monthly totals** gives a text alternative with the number of dates used.
- Click or tap, then fine-tune with the fields. With the map focused, use Left/Right for days, Up/Down for minutes, Shift+Up/Down for hours and Home/End for the first/last date. **Reset to 18:00** restores the query. **Inspect** opens the selected instant in Today. Use **Back to annual direct sun map** to return.
- The query uses the daily model's windows directly. At 18:00, `[17:00,18:00)` misses and `[18:00,19:00)` matches. A repeated minute counts once if either occurrence has sun. Inspect lists both offsets separately. Missing minutes and skipped dates have no Inspect target. Totals add elapsed milliseconds before rounding, including both occurrences and half-hour clock changes. Skipped dates contribute nothing.
- The daily search samples every 30 seconds. Short openings or obstructions can fall between samples even though isolated boundaries are refined to 1 ms. The model assumes one continuous interval per date. In `America/St_Johns` on October 28–29, 2006, a clock rollback crossed midnight. The model assigns 1,440 and 1,500 minutes to the two dates instead of 1,499 and 1,441. The map cannot recover missing intervals from those daily records.

The annual horizon worker starts locally on expansion. **Cancel**, collapse or leave Year to stop a pending calculation. Reopen to start again or use **Retry** after an error. One completed year stays in memory across visits to Today. Moving or switching stations, changing time zone, year, horizon points or preview state invalidates it. Renaming a station, changing the query, moving the cursor and switching themes reuse the result.

### When should I take coffee outside every weekend?

In **Year → Annual direct sun map**, wait for the map and expand **Regular sun planner** below **Monthly totals**. Choose **Find best starts** to try 45 minutes on Saturdays and Sundays throughout the year, starting between 08:00 and 12:00 at the station.

1. Adjust the dates within the selected year, the days of the week and the earliest and latest starts. Both ranges include their endpoints. Starts fall on quarter hours within one day. The latest start limits when you begin, so a 12:00 start can run until 12:45. Choose 15, 30, 45, 60, 90 or 120 minutes.
2. Run the search. **Best starts** lists up to five times with at least one match, ordered by most matching dates and then earliest start. **Compare any start** includes times with zero matches. Open **Monthly matches** to see how the season affects your choice.
3. Set **Show** to **Misses** or **Matches** and page through ten dates at a time. Each row gives the continuous sun from that start, capped at the requested length. A miss can mean night or shade at the start, a short window, crossing the date boundary, a missing clock time or an unavailable date.
4. **Inspect** opens the exact occurrence in Today. **Back to annual direct sun map** keeps the comparison and page. Editing a filter clears the previous results. **Reset to weekends** restores the example. Searches reuse the completed map. Changing the station, year or active horizon resets the planner when the map data changes.

Try the flat garden above in 2026. **08:15** is the earliest start that works on **104 of 104** weekend dates. Compare **08:00** and select **Misses**. On January 3 and 4 the Sun is still below the horizon at the start. These are clear-sky estimates subject to the daily sampling limits above.

To check the arithmetic by hand, give three ordinary dates one sun window each. A full 45 minutes must fit in one window on the same local date. Finishing exactly at the window or day boundary works. Starting at the window end or spanning even a 1 ms gap fails.

| Direct sun window | 08:00 start | 08:15 start | 08:30 start |
|---|---:|---:|---:|
| 08:00–09:00 | 45 min | 45 min | 30 min |
| 08:15–09:00 | 0 min | 45 min | 30 min |
| 08:30–09:15 | 0 min | 0 min | 45 min |
| Matching dates | 1/3 | 2/3 | 1/3 |

The planner measures elapsed time across clock changes using the annual windows. A repeated start shows both offsets and counts once if either succeeds. **Preferred** marks the first success or the longest unsuccessful attempt. Missing times and skipped dates stay in the denominator without an Inspect button. Unavailable dates are also counted separately. If a rollback briefly returns to yesterday, the attempt stops at that boundary, even if the recorded window continues.

### How many more weekend mornings can I get by changing the start twice?

After **Find best starts**, open **Seasonal sun plan** below the best fixed starts. It appears when at least one date matches. **Maximum start time changes** defaults to two. Compare the four limits from zero to three, then select one to see how many changes it actually uses. Each block gives the local start and the first and last selected dates, inclusive. Only dates that pass the filters count. Saturday and Sunday count separately.

Try a synthetic garden at 50° N, 14° E, elevation 0 m, in `Europe/Prague`. In **Today → Direct sun → Edit horizon**, preview four points at (bearing, altitude) in degrees. Use (115, 0), (120, 70), (150, 70) and (155, 0). In **Year**, select **2028**, open **Annual direct sun map → Regular sun planner**, choose **Reset to weekends** and **Find best starts** (08:00–12:00, 45 minutes).

The best fixed time is **12:00** with **86 of 106** dates. One change adds nothing. With two changes you gain **20 weekend days** and lose none. A third change adds nothing, so the plan stays the same.

| Selected dates in 2028 | Local start | Matches |
|---|---|---:|
| Jan 1 – Mar 25 | 10:45 | 25/25 |
| Mar 26 – Sep 17 | 08:00 | 51/51 |
| Sep 23 – Dec 31 | 11:30 | 30/30 |

Use **Seasonal dates** to page through **Gained**, **Lost** or **Still missed** dates. Each row shows what happened at both starts. **Inspect** opens the chosen occurrence and offset in Today. Return with **Back to annual direct sun map** to keep the limit, category and page. **Compare any start** changes only the regular comparison. Net gain always equals dates gained minus dates lost against the best fixed time.

For a case with losses, try the seven-date fixture in `src/components/SeasonalSchedule.test.tsx`. June 1–2 and 6–7 have sun only from 08:00 to 08:45 UTC, June 3–5 only from 10:00 to 10:45 UTC. The four limits give **4, 5, 7, 7** matches. Switching from 08:00 to 10:00 on June 3 gains three dates but loses June 6 and 7, for a net gain of one. Returning to 08:00 on June 6 recovers both dates.

### How do I put matching dates on my phone?

1. In **Year → Annual direct sun map → Regular sun planner**, choose the weekdays, date range and duration, then **Find best starts**. Open **Calendar export (.ics)** below **Compare any start**.
2. Choose **Fixed** to use the start selected in **Compare any start**, or **Seasonal** to use the daily starts for the chosen **Maximum changes**. The seasonal limit is shared with **Seasonal sun plan**.
3. Set **Export from** and **Export through** within the search dates. Both station dates are included. Narrowing the range keeps the original plan. Pagination and the **Show** and **Seasonal dates** filters only affect the lists.
4. Check the count, duration and first and last intervals in the station's time zone. Open **Skipped dates and reasons** for selected days without a usable interval. A repeated time uses the planner's preferred successful occurrence once. Missing or unconfirmed times are skipped. Download is disabled if no dates qualify.
5. Choose **Download .ics** to save `direct-sun.ics` locally. In a calendar app that supports iCalendar import, select the file from Downloads, choose the destination calendar and confirm the import. If your phone offers an **Open with** menu, you can select the calendar app there.

The browser creates the file without contacting a calendar service or opening an app. Each event represents a geometric possibility under the current horizon. Weather is unknown. The file omits station details and coordinates. Times are stored in UTC, so a phone set to another zone may show a different time or date.

**Import once into a separate calendar.** The file is a snapshot. Later changes to the plan do not update imported events. Identical UTC intervals keep their IDs, but some apps create duplicates on repeat imports. To replace a plan, remove the previous batch from its dedicated calendar first.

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

#### Annual map walkthrough and measurements

1. Use the flat 2026 garden above with the browser in `America/Los_Angeles`. At 360 px, try both themes with reduced motion enabled. Tab to the map heading, press Enter, cancel during progress and reopen. Tap a date, check the selection with the arrow keys and expand **Monthly totals**. Check all 12 rows and repeat on a wide screen.
2. Select March 29 at 02:30. Expect **Unavailable** and no minute Inspect. Select October 25 at 02:30 and inspect each occurrence in turn. Today should show UTC+02:00 and UTC+01:00 respectively. Return after each, reset the time and collapse. Check that the old buttons disappear. In an isolated offline Chromium 156 component test, this round trip used one worker. The map and table fit at 360 and 1280 px in both themes.
3. For the workload below, use the same station and year. The dense profile has one point per integer bearing 0–359 with altitude `(bearing * 17) % 70` degrees. Time from just before worker construction to the first progress message (one day computed) and the complete result (first usable map data). The worker sends progress counts only until completion.

| 2026 profile | First progress | All 365 days | Windows | Direct | Blocked | Days at 18:00 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Flat | 72.3 ms | 4.64 s | 365 | 4453h 18m 42s | 0s | 224 |
| Dense | 51.7 ms | 7.10 s | 12,737 | 1573h 51m 27s | 2879h 27m 15s | 57 |

These are single offline runs in sandboxed headless Chromium 156 with the Vite worker loaded from an in-memory data URL. Timings use `performance.now()` and include message delivery but exclude rendering. In a separate dense run, calling `terminate()` at day five returned within one clock tick (0 ms measured), with no further message during the next second. This measures the call, not thread teardown. Results vary by machine.

Run `TZ=America/Los_Angeles npm test --offline -- src/astronomy/horizonYear*.test.ts src/components/HorizonYear*.test.tsx` to check the model, independent Intl readings, canvas projection, Inspect, worker races and calculation counts.

#### Regular sun planner checks

- Run `TZ=America/Los_Angeles npm test --offline -- src/astronomy/horizonSchedule.test.ts src/components/HorizonSchedule.test.tsx src/components/HorizonYear.test.tsx`. The tests include the three windows above and an independent walk through UTC minutes using `Intl` for Prague, Lord Howe and Newfoundland.
- At 320 px, Tab to **Regular sun planner**, press Enter, then Tab to **Find best starts** and press Enter. Expand the monthly summary, change **Show** with the arrow keys and activate **Inspect**. In an isolated offline Chromium 156 component check with synthetic dates and system fonts, both themes fit without horizontal scrolling.
- For a search benchmark, prepare the 2028 garden year once with the 360-point profile above (12,781 direct sun windows). Select all 366 dates, all weekdays, 00:00–23:45 and 45 minutes. Warm up `getHorizonSchedule` once, then time 21 calls on the same year with `performance.now()`. The median for all 96 starts was **289 ms** in one offline Node 20.19.2 run, excluding annual calculation and rendering. **13:30** led with **44/366**. Timings vary by machine.

#### Seasonal plan checks

- Run `TZ=America/Los_Angeles npm test --offline -- src/astronomy/{horizonSchedule,seasonalSchedule}.test.ts src/components/{HorizonSchedule,SeasonalSchedule,HorizonYear}.test.tsx` in Bash. The ranking test checks all 4,096 four-date, three-start match matrices against all 81 daily assignments. The full-year test uses four distinct quarterly windows and checks all 96 starts.
- At 320 px in both themes, Tab to **Seasonal sun plan**, press Enter, use the arrow keys to change the limit and select **Gained** under **Seasonal dates**. Check focus and activate **Inspect**. A component test counts one regular search and one seasonal calculation across 20 limit changes and reopening the detail.

The first expansion uses every candidate from `getHorizonSchedule`, including starts outside the top five. For each date, limit and ending time, the optimizer compares continuing with switching from the previous date's best plan under the next lower limit. Ties favor fewer changes, then the lexicographically earlier sequence of block times, then earlier change dates. A return to a previous time is allowed. Each path holds at most four block starts. For D selected dates and C candidates, the four limits together take **O(D × C) time** and **O(C) working memory**. The cached plans add **O(D)** space and reference the existing **O(D × C)** daily rows. Switching limits selects a cached plan.

For an isolated benchmark, reuse the 2028 dense-profile search above (366 dates × 96 starts). Call `getSeasonalSchedule(result)` once to warm up, then time 21 calls on the same result with `performance.now()`. One offline Node 20.19.2 run took **16.87 ms median** (15.69–18.67 ms) per call for all four plans including daily reconstruction. The scores were **44, 54, 64, 64**. This excludes the annual model, fixed search and rendering. Timings vary by machine.

#### Calendar export checks without an account

- In the synthetic 2028 Prague garden example above, select **Seasonal**, two changes and March 25–26. Expect two 45-minute events, Saturday at 10:45 UTC+01:00 and Sunday at 08:00 UTC+02:00. Open the downloaded file in a local text editor. Count two `BEGIN:VEVENT` lines and compare the UTC fields below. No import is required.

| Station date | DTSTART | DTEND |
|---|---|---|
| March 25 | `20280325T094500Z` | `20280325T103000Z` |
| March 26 | `20280326T060000Z` | `20280326T064500Z` |

- Run `TZ=America/Los_Angeles npm test --offline -- src/astronomy/scheduleCalendar.test.ts src/components/ScheduleCalendar.test.tsx`. The tests read the downloaded Blob independently, check both Prague clock changes and compare a synthetic leap year's 366 UTC intervals and unique IDs across two downloads (16,470 minutes per file).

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

## Deployment

See the [static deployment guide](docs/deployment.md) for build instructions, release checks and rollback.
