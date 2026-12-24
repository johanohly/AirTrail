<script lang="ts" module>
  let wiggled: string | undefined;
</script>

<script lang="ts">
  import { X } from '@o7/icon/lucide';
  import { onMount } from 'svelte';
  import { toast } from 'svelte-sonner';

  import PassportCover from '#lib/components/recap/passport/PassportCover.svelte';
  import { loadSerif } from '#lib/components/recap/passport/page-images/passport-fonts.ts';
  import { layoutPassport } from '#lib/components/recap/passport/passport-layout.ts';
  import { passportYear } from '#lib/components/recap/passport/passport-year.ts';
  import { Button } from '#lib/components/ui/button/index.ts';
  import { buildYear } from '#lib/recap/recap-year.ts';
  import { api, trpc } from '#lib/trpc/index.ts';
  import type { FlightData } from '#lib/utils/data/data.ts';
  import { resolve } from '$app/paths';

  import { newStamp, waitForStampWrites } from './save-confirmation.svelte';

  let {
    year,
    over,
    hidden,
    log,
    userId,
  }: {
    year: number;
    over: boolean;
    hidden: boolean;
    log: FlightData[];
    userId: string;
  } = $props();

  const leaves = $derived(
    layoutPassport(passportYear(buildYear(log, year)!), false).leaves.length,
  );
  let gone = $state(false);
  let arriving = $state(false);
  const visit = $derived(`${userId}:${year}`);
  onMount(() => {
    void loadSerif();
    const key = `airtrail:recap:arrived:${userId}`;
    const turn = `${year}-${over}`;
    try {
      arriving = localStorage.getItem(key) !== turn;
      localStorage.setItem(key, turn);
    } catch {
      arriving = true;
    }
  });
  let wiggling = $state(false);
  $effect(() => {
    if (wiggled === visit || gone || hidden || newStamp.notice) return;
    const timer = setTimeout(() => {
      wiggled = visit;
      wiggling = true;
    }, 2600);
    return () => clearTimeout(timer);
  });
  const rememberDismissal = () =>
    trpc.recap.state.utils.setData(
      { userId },
      (current) => current && { ...current, dismissedYear: year },
    );
  const checkDismissal = async () => {
    if (gone || document.hidden) return;
    // Keep this tab's airport snapshot paired with its own flight list.
    const account = await api.recap.state.query({ userId }).catch(() => null);
    if (account?.dismissedYear === year) rememberDismissal();
  };
  const dismiss = async () => {
    gone = true;
    try {
      await waitForStampWrites();
      await api.recap.dismiss.mutate(
        { userId, year },
        { signal: AbortSignal.timeout(5000) },
      );
      rememberDismissal();
    } catch {
      gone = false;
      toast.error('Could not hide your passport');
    }
  };

  const label = $derived(over ? `Your ${year}` : `${year} so far`);
</script>

<svelte:document onvisibilitychange={checkDismissal} />

{#if !gone}
  <div
    class="spot"
    class:arriving
    class:wiggling
    class:hidden
    data-map-passport
    onanimationend={(e) => {
      if (e.animationName.endsWith('wiggle')) wiggling = false;
    }}
  >
    <a
      href={`${resolve('/recap')}?year=${year}`}
      aria-label="{label}. Open your recap"
    >
      <span class="book sm:hidden">
        <PassportCover label={year} soFar={!over} width={52} {leaves} />
      </span>
      <span class="book max-sm:hidden">
        <PassportCover label={year} soFar={!over} width={72} {leaves} />
      </span>
      <span
        class="tag bg-background/95 dark:bg-dark-2/95 rounded-md px-2 py-1 text-xs font-medium whitespace-nowrap shadow-xs ring-1 ring-black/8 dark:ring-white/12"
      >
        {label}
      </span>
    </a>
    <Button
      variant="ghost"
      class="dismiss size-9 hover:bg-transparent [&_svg]:size-3"
      type="button"
      onclick={dismiss}
      aria-label="Hide until next year"
      title="Hide until next year"
    >
      <span
        class="bg-background text-muted-foreground hover:text-foreground dark:bg-dark-2 grid size-5 place-items-center rounded-full shadow-xs ring-1 ring-black/10 dark:ring-white/15"
      >
        <X size={12} />
      </span>
    </Button>
  </div>
{/if}

<style>
  .spot {
    position: absolute;
    z-index: 5;
    left: 22px;
    bottom: 26px;
    transition:
      opacity 0.2s ease-out,
      bottom 0.15s ease-out;
  }
  :global(body:has([role='dialog'], [role='alertdialog'])) .spot,
  .spot.hidden {
    display: block;
    opacity: 0;
    visibility: hidden;
    transition: none;
  }
  a {
    display: grid;
    justify-items: center;
    gap: 9px;
    border-radius: 8px;
    outline: none;
  }
  .book {
    rotate: -5deg;
    transition: translate 0.25s cubic-bezier(0.23, 1, 0.32, 1);
  }
  a:hover .book {
    translate: 0 -4px;
  }
  a:focus-visible .tag {
    box-shadow:
      0 0 0 2px var(--background),
      0 0 0 4px var(--ring);
  }
  /* A finger needs more room than the cross takes. */
  .spot :global(.dismiss) {
    position: absolute;
    top: -16px;
    right: -18px;
    padding: 8px;
    border-radius: 50%;
    outline: none;
    transition: opacity 0.15s ease-out;
  }
  .spot :global(.dismiss:focus-visible span) {
    box-shadow:
      0 0 0 2px var(--background),
      0 0 0 4px var(--ring);
  }
  @media (hover: hover) {
    .spot :global(.dismiss) {
      opacity: 0;
    }
    .spot:hover :global(.dismiss),
    .spot:focus-within :global(.dismiss) {
      opacity: 1;
    }
  }
  /* Beside the dock there is no room, so it stands above it. */
  @media (max-width: 767px) {
    .spot {
      left: 14px;
      bottom: 100px;
    }
    a {
      gap: 7px;
    }
  }
  /* The altitude legend has the same corner, except on a phone. */
  @media (min-width: 768px) {
    :global(body:has([data-altitude-legend])) .spot {
      bottom: 62px;
    }
    :global(body:has([data-altitude-legend][open])) .spot {
      bottom: 164px;
    }
  }
  .arriving {
    animation: arrive 0.7s cubic-bezier(0.22, 1.2, 0.36, 1) 0.9s backwards;
  }
  @keyframes arrive {
    from {
      opacity: 0;
      translate: 0 34px;
      rotate: -9deg;
    }
  }
  .wiggling .book {
    animation: wiggle 0.65s cubic-bezier(0.37, 0, 0.63, 1);
  }
  /* Around the angle it lies at, -5deg. */
  @keyframes wiggle {
    14% {
      rotate: -2deg;
    }
    36% {
      rotate: -7.6deg;
    }
    58% {
      rotate: -3.2deg;
    }
    80% {
      rotate: -5.8deg;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .wiggling .book,
    .arriving {
      animation: none;
    }
    .book {
      transition: none;
    }
  }
</style>
