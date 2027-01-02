<script lang="ts">
  import {
    type PassportData,
    type Box,
    INK,
    MONO,
    PAPER,
    RED,
    SERIF,
  } from '#lib/components/recap/passport/passport-design.ts';
  import { furthestFrom } from '#lib/components/recap/passport/passport-year.ts';
  import { MONTHS } from '#lib/recap/recap-year.ts';

  import PageFrame from './PageFrame.svelte';
  import { portrait } from './globe';
  import { passportCode } from './passport-code';

  const {
    data,
    h,
    no,
    share = false,
  }: {
    data: PassportData;
    h: number;
    no: number | null;
    share?: boolean;
  } = $props();

  const uid = $props.id();
  const year = $derived(data.year);
  const code = $derived(passportCode(year, data));
  const CODE_INK = { new: RED, code: INK, fly: '#5d8378', pad: '#c9cdb8' };
  const LINE = 23;
  const strip = $derived(code.lines.length * LINE + 58);
  const span = $derived.by(() => {
    const first = year.legs[0]!.month;
    const last = year.legs.at(-1)!.month;
    if (
      first === null ||
      last === null ||
      year.legs.some((l) => l.month === null)
    )
      return null;
    return first === last
      ? MONTHS[first]!
      : `${MONTHS[first]} to ${MONTHS[last]}`;
  });
  const newOnes = $derived(
    year.fresh.length
      ? `${year.stops.length}, of which ${year.fresh.length} new`
      : `${year.stops.length}, none of them new`,
  );
  const start = $derived(year.base);
  const far = $derived(start && furthestFrom(start, year.stops));
  const complete = $derived(year.legs.every((l) => l.km !== null));
  const longest = $derived(
    complete && year.legs.toSorted((a, b) => b.km! - a.km!)[0],
  );
  const route = $derived.by(() => {
    if (!longest || !longest.from || !longest.to) return null;
    const cities = `${longest.from.city} to ${longest.to.city}`;
    return cities.length <= 26
      ? cities
      : `${longest.from.code} to ${longest.to.code}`;
  });
  const busy = $derived(year.legs.length > 30);
  const dotRadius = $derived(busy ? 2.8 : 4.2);
  const fields = $derived([
    ...(start
      ? [
          [
            'Home airport',
            start.city.length > 18 ? start.code : `${start.city} ${start.code}`,
          ],
        ]
      : []),
    // The title of an image says it already.
    ...(share ? [] : [['Year', String(year.label)]]),
    ['Flights', String(year.legs.length)],
    ...(complete
      ? [['Distance', data.distance(year.legs.reduce((n, l) => n + l.km!, 0))]]
      : []),
  ]);
  const wide = $derived([
    ['Airports', newOnes],
    ...(start && far
      ? [
          [
            `Furthest from ${start.city.length > 12 ? start.code : start.city}`,
            far.city,
          ],
        ]
      : []),
    ...(route ? [['Longest flight', route]] : []),
    ...(span ? [['Months', span]] : []),
  ]);
  const size = (text: string, max: number, room: number) =>
    Math.min(max, (room / text.length) * 1.54);
  const layout = (b: Box) => {
    const room = b.h - strip - 18;
    // A long code leaves less room, and the picture keeps most of it.
    const rows = room < 270 ? 1 : 2;
    const photo = Math.min(290, room - rows * 58 - 6);
    const slack = Math.max(0, room - photo - rows * 58 - 6);
    return {
      rows,
      photo,
      y: b.y + slack * 0.3,
      below: b.y + slack * 0.55 + photo,
    };
  };
</script>

<PageFrame
  {data}
  {h}
  {no}
  {share}
  title="Photo page"
  pattern="waves"
  foot={false}
>
  {#snippet children(b)}
    {@const l = layout(b)}
    {@const pw = l.photo * 0.79}
    {@const view = portrait(year, pw, l.photo)}
    {@const top = h - strip - (share ? 20 : 0)}
    <defs>
      <clipPath id="{uid}photo">
        <rect width={pw} height={l.photo} rx="9" />
      </clipPath>
      <pattern
        id="{uid}sea"
        width="4"
        height="3.4"
        patternUnits="userSpaceOnUse"
      >
        <path d="M0 1.7H4" stroke={INK} stroke-width=".55" opacity=".4" />
      </pattern>
      <clipPath id="{uid}foot">
        <rect
          x={share ? 20 : 0}
          y={top}
          width={share ? 500 : 540}
          height={strip}
          rx={share ? 11 : 0}
        />
      </clipPath>
    </defs>

    <g transform="translate({b.x} {l.y})">
      <g clip-path="url(#{uid}photo)">
        <rect width={pw} height={l.photo} fill="#f3ead0" />
        <circle cx={pw / 2} cy={l.photo / 2} r={view.r} fill="#e3e2cb" />
        <circle cx={pw / 2} cy={l.photo / 2} r={view.r} fill="url(#{uid}sea)" />
        <path
          d={view.grid}
          fill="none"
          stroke={INK}
          opacity=".22"
          stroke-width=".7"
        />
        <path
          d={view.land}
          fill="#7f9a86"
          stroke={INK}
          stroke-width=".9"
          stroke-linejoin="round"
        />
        <g fill="none" stroke-linecap="round">
          {#each view.routes as d, i (i)}
            <path {d} stroke={PAPER} stroke-width={busy ? 2.6 : 4.4} />
          {/each}
          {#each view.routes as d, i (i)}
            <path {d} stroke={RED} stroke-width={busy ? 1.2 : 2.2} />
          {/each}
        </g>
        {#each view.stops as s, i (i)}
          <circle
            cx={s.x}
            cy={s.y}
            r={s.start ? 6 : dotRadius}
            fill={s.first ? RED : INK}
            stroke={PAPER}
            stroke-width={busy ? 1 : 1.8}
          />
        {/each}
      </g>
      <rect
        width={pw}
        height={l.photo}
        rx="9"
        fill="none"
        stroke={INK}
        stroke-width="1.6"
      />
    </g>

    {#snippet field(
      x: number,
      y: number,
      name: string,
      value: string,
      max: number,
      room: number,
    )}
      <text {x} {y} font-family={MONO} font-size="12.5" opacity=".72">
        {name}
      </text>
      <text
        {x}
        y={y + 27}
        font-family={SERIF}
        font-weight="bold"
        font-size={size(value.slice(0, 26), max, room)}
      >
        {value.length > 26 ? value.slice(0, 25) + '…' : value}
      </text>
    {/snippet}
    <g fill={INK} text-anchor="start">
      {#each fields as [name, value], i (name)}
        {@render field(
          b.x + pw + 24,
          l.y + 13 + i * ((l.photo - 44) / Math.max(1, fields.length - 1)),
          name!,
          value!,
          27,
          b.w - pw - 24,
        )}
      {/each}
      {#each wide.slice(0, l.rows * 2) as [name, value], i (name)}
        {@render field(
          b.x + (i % 2) * (b.w / 2 + 4),
          l.below + 34 + Math.floor(i / 2) * 58,
          name!,
          value!,
          20,
          b.w / 2 - 14,
        )}
      {/each}
    </g>

    <g clip-path="url(#{uid}foot)">
      <rect y={top} width="540" height={strip} fill="#fffdf4" />
      <path d="M0 {top}H540" stroke={INK} opacity=".35" />
    </g>
    <g font-family={MONO} font-weight="bold" font-size="18" text-anchor="start">
      {#each code.lines as line, i (i)}
        <text
          x={share ? 46 : 30}
          y={top + 29 + i * LINE}
          textLength={share ? 448 : 480}
          lengthAdjust="spacing"
          xml:space="preserve"
        >
          {#each line as run, j (j)}<tspan fill={CODE_INK[run.kind]}>
              {run.text}
            </tspan>{/each}
        </text>
      {/each}
    </g>
    <text
      x={share ? 46 : 30}
      y={top + 29 + code.lines.length * LINE + 5}
      text-anchor="start"
      font-family={MONO}
      font-size="11.5"
      fill={INK}
      opacity=".75"
    >
      {code.count < year.legs.length
        ? `First ${code.count} of ${year.legs.length} flights.`
        : 'Every flight in order.'}{code.step
        ? ` One arrow is ${code.step.toLocaleString()} ${data.distanceUnit}.`
        : ''} Red is new.
    </text>
    {#if !share}
      <text
        x="510"
        y={h - 17}
        text-anchor="end"
        fill={INK}
        font-family={SERIF}
        font-size="19"
      >
        {no}
      </text>
    {/if}
  {/snippet}
</PageFrame>
