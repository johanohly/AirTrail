<script lang="ts">
  import { ChevronRight } from '@o7/icon/lucide';

  import {
    recapName,
    recapQuery,
    whose,
  } from '#lib/components/recap/recap-url.ts';
  import { resolve } from '$app/paths';

  let {
    year,
    person,
  }: { year?: number; person: { id: string; displayName: string } } = $props();
</script>

<a
  href={`${resolve('/recap')}${recapQuery(year, {}, person)}`}
  aria-label="{whose('Your', person)} {year ?? 'year'}"
  class="passport group focus-visible:ring-ring rounded-md focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-hidden"
>
  <svg viewBox="0 0 30 39" aria-hidden="true">
    <path
      d="M3 2.4H27Q29.6 2.4 29.6 5V36Q29.6 38.6 27 38.6H3Z"
      fill="#0b2b28"
    />
    <path
      d="M3 2H26.4Q28.4 2 28.4 4V35.4Q28.4 37.4 26.4 37.4H3Z"
      fill="#f6ebcd"
    />
    <path
      d="M1.6.6H24.8Q27.4.6 27.4 3.2V34.4Q27.4 37 24.8 37H1.6Q.8 37 .8 36.2V1.4Q.8.6 1.6.6Z"
      fill="#1c4a44"
    />
    <path d="M1.6.6H3.6V37H1.6Q.8 37 .8 36.2V1.4Q.8.6 1.6.6Z" fill="#0f332f" />
    <g fill="none" stroke="#f3d9a2" stroke-width="1">
      <circle cx="15.4" cy="20.4" r="7" />
      <ellipse cx="15.4" cy="20.4" rx="3" ry="7" />
      <path d="M8.4 20.4H22.4" />
      <path d="M9.4 7.6H21.4M12.4 32H18.4" stroke-width="1.5" />
    </g>
  </svg>
  <span class="flex min-w-0 gap-1 text-sm font-medium">
    <span class={['truncate', recapName(person) && 'max-sm:hidden']}>
      {whose('Your', person)}
    </span>
    <span class="max-sm:capitalize">{year ?? 'year'}</span>
  </span>
  <ChevronRight
    size={16}
    class="text-muted-foreground -ml-1 shrink-0 transition-transform duration-150 group-hover:translate-x-0.5"
  />
</a>

<style>
  .passport {
    display: inline-flex;
    min-width: 0;
    align-items: center;
    gap: 9px;
  }
  svg {
    flex: none;
    width: 27px;
    height: 35px;
    rotate: -6deg;
    filter: drop-shadow(0 1.5px 2px rgb(0 0 0 / 0.3));
    transition: rotate 0.2s cubic-bezier(0.23, 1, 0.32, 1);
  }
  .passport:hover svg {
    rotate: 0deg;
  }
  @media (prefers-reduced-motion: reduce) {
    svg {
      transition: none;
    }
  }
</style>
