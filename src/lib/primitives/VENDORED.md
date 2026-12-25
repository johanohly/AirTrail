# Vendored bits-ui

This directory is the source of [bits-ui](https://github.com/huntabyte/bits-ui),
copied into AirTrail so changes to the primitives are ordinary commits here
instead of releases of a fork. App code imports it as
`#lib/primitives/index.ts`.

## Provenance

- Upstream: `huntabyte/bits-ui`, forked at `263d0989` (after bits-ui 2.18.1).
- Fork: [`johanohly/bits-ui`](https://github.com/johanohly/bits-ui), published
  as `@johly/bits-ui`. The fork adds the `Filter` and `menu-data` bits and
  menu, popper-layer and floating-layer changes they need. In the date field
  it adds `isPartialYear`, which keeps the value as it is until the year has
  four digits. Upstream stores a half-typed year, such as 0202, and then
  clamps 29 February to the 28th.
- Version: `@johly/bits-ui@2.18.12`, branch `release/2.18.12`, commit
  `c97b39259c1512627a3944a56081759c9ae2028f`.
- Source path: `packages/bits-ui/src/lib`.

Building that commit with `svelte-package` reproduces the published
`dist` exactly for every `.js` and `.svelte` file. Only generated `.d.ts`
files differ, from TypeScript and `csstype` version noise.

## Local changes at vendor time

- `$lib/` imports were rewritten to `#lib/primitives/`, with the file
  extensions SvelteKit 3 requires. Nothing else in the vendored files was
  edited, so `git diff` against upstream stays readable.
- Bits AirTrail doesn't use, and that nothing vendored imports, were left
  out: `accordion`, `aspect-ratio`, `button`, `combobox`, `context-menu`,
  `link-preview`, `menubar`, `meter`, `navigation-menu`, `pagination`,
  `progress`, `rating-group`, `slider`, `toggle`, `toggle-group`, `toolbar`.
  Their lines were removed from `index.ts`, `bits/index.ts` and `types.ts`.
  `internal/`, `shared/` and `bits/utilities/` are kept whole.
- Tests (`*.test.ts`) were not vendored.
- Runtime dependencies stay npm dependencies of AirTrail: `@floating-ui/dom`,
  `@internationalized/date`, `esm-env`, `runed`, `svelte-toolbelt`,
  `tabbable`, plus `csstype` for types.
- The directory is excluded from Prettier (`.prettierignore`) and ESLint
  (`eslint.config.js`), and its Svelte compiler warnings are filtered in
  `vite.config.ts`, so the code keeps upstream's formatting.

## Changes since vendoring

One bullet per change: what changed and why.

- Filter: columns take a `group`, and `Filter.Menu` takes `groups` (order,
  label, and nodes to lead the group with). Group nodes render a visible
  heading (`data-filter-menu-group-heading`) instead of only an
  `aria-label`. AirTrail's filter menu has over 20 entries.
- Filter: custom submenu nodes (`meta.kind: "custom"`) can carry an icon and
  hide their search input, for AirTrail's "Quick date" entry.
- Filter: options take an optional `description`, shown between the label
  and the count, for the route next to a flight number.
- Filter: deep-search option rows get ids prefixed with their column id. Two
  columns offering the same value (departure and arrival country "ES") gave
  duplicate element ids and a shared highlight. The option editor's
  selected-first split now reads the option value instead of the id.
- Filter: columns take an optional `pluralName` for the "2 departure
  countries" chip. The default adds an "s", which gave "countrys".
- Menu data: a `match: "word-prefix"` search mode (case- and
  accent-insensitive, a word must start with the query), and deep-search hits
  keep their parent's group. The filter menu and its option lists use it
  with groups in menu order; filter names rank above options. The default
  fuzzy match found "Newark Liberty" for "iber" and put option hits under the
  wrong heading. Option rows no longer search their raw value (airport ids).
  `matchesWordPrefix` is exported from the package root for the mobile list.
- Filter: a menu row mounts its submenu portal when the submenu opens and
  drops it after the close animation. Every closed row mounted its own portal
  root, which made opening the 24-row filter menu about 25% slower.
- `createColumns` is exported from the package root. AirTrail builds the
  filter columns from its own option counts so they follow the flights.
- Menu: clicking a submenu trigger in a virtual-focus menu (the filter menu,
  whose search input keeps focus) moves the highlight to that trigger. Only a
  mouse `pointermove` moved it, and a trigger closes its submenu while it
  isn't highlighted, so on a touch screen every submenu but the highlighted
  first one closed as soon as it opened (#904).
- Time field, upstream #2148: typing the hour in 12-hour mode keeps AM or PM.
  Retyping the hour of 9:30 PM saved 9:30 AM.
- Date field, upstream #2228: the same for a date field with a time.
- Date and time field, upstream #2366: AM or PM chosen before the hour is
  typed is kept.
- Time field, upstream #2358, and date field, upstream #2357: typing works with
  Android keyboards, which send the text in `beforeinput` instead of `keydown`.
- Date field, upstream #2100: clearing one part no longer empties the others.
  On top of it, a date picked from the calendar afterwards replaces every
  part. The parts left over kept showing the old date.
- Date and time field: AM and PM are recognised in locales that write "pm" or
  "p.m.", such as en-AU. An evening time showed as AM there.
- Date field, upstream #2196: a value cleared from outside also clears the
  typed parts. It completes #2100.
- Select, upstream #2073: Space toggles the highlighted item once. In a
  multi-select it was picked and dropped again by the same key press.
- Select, upstream #2109: the list stays where the user scrolled it.
- Focus scope, upstream #2217: opening or closing an overlay doesn't scroll the
  page to the focused element.
- Popper content, upstream #2094: the content has an `id`, so a tooltip
  describes its trigger to screen readers.
- Select, upstream #2227: a click without a pointer press opens the select, as
  VoiceOver in Safari sends it.

Upstream #2327 is left out on purpose. It clears the time while a part is
empty, and `DateTimeField` then reads the stored date in the wrong zone, which
moves a flight edited in UTC by a day. It can be taken once that is fixed.

## House rules

- Change primitives here like any other code, and record each change above.
- Upstream fixes arrive by manual diff-merge: diff upstream between the
  pinned commit and the new one, apply what applies, then update the
  Provenance version and commit. A single upstream fix can also be ported on
  its own: list it above by its number and leave Provenance alone.
- Keep the upstream code style. Don't run formatters over this directory.
