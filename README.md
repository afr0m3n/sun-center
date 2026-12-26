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
- Profiles stay in this browser under a versioned key containing station ID, coordinates and effective elevation (unknown counts as 0 m). Renaming preserves the profile. Moving the station discards any draft and selects the profile for the new position. Returning to the original position restores its saved profile. A damaged record falls back to flat with a warning. Failed saves and resets apply only in the current session.

### Reading the results

Direct sun means the apparent centre is above the interpolated skyline. Shaded time counts only periods when the centre is above 0° but blocked. The model assumes opaque obstacles down to the horizon and clear weather. Astronomical sunrise and sunset retain their separate limb and refraction calculation, so a flat profile can give slightly different times.

Windows include the start and exclude the end. Durations use elapsed UTC milliseconds between local day boundaries. The band spans the actual 23, 24 or 25 hours, with UTC offsets distinguishing repeated clock times. A window reaching the next day has no closing transition inside this day. The next change is the next detected transition within the selected day.

The live and inspected status in Direct sun and Sun Path uses the exact position at the selected instant. The daily calculation samples every 30 elapsed seconds and bisects isolated changes to 1 ms. Excursions of 30 seconds or less may be missed, including multiple crossings between samples. A single contact does not split a window. Displayed times have second resolution. The refinement precision describes the numerical search, not the accuracy of the skyline measurements. The five-second midpoint test allows half a bin plus 1 ms per threshold crossing, or 5.002 seconds for two crossings. Shade combines the errors of both thresholds.

### Local verification

1. Try the example in dark and light themes at 360 px and on a wide display. Check the time band, all window columns and offset labels. On the wide SVG, click the arc through the mask and step it with the arrow keys. A constant 45° horizon should reach halfway to the centre.
2. Compare 2026-03-29 and 2026-10-25 in Europe/Prague. Check 23 h and 25 h tracks. Activate a boundary by keyboard, check the date and time in Today and return with NOW. Switch stations while previewing and verify that the draft disappears.
3. To measure scrubbing, count calls to `getHorizonDay` and `getYearSolarStatistics` after the profile and date have settled. In an offline Chromium test with the two-obstacle profile, 20 ArrowRight presses on the Today time slider within one date added **0 daily and 0 annual calls**. The selected instant changes independently of the memoized days.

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
