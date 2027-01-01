<script lang="ts">
  import { ExternalLink } from '@o7/icon/lucide';

  import type { ImportSession } from '../../import-session.svelte';

  import AccountQuestion from './AccountQuestion.svelte';
  import FieldOptions from './FieldOptions.svelte';
  import FieldProblems from './FieldProblems.svelte';
  import Fold from './Fold.svelte';
  import MissingFields from './MissingFields.svelte';
  import ProblemList from './ProblemList.svelte';
  import UnknownRow from './UnknownRow.svelte';

  import { page } from '$app/state';
  import {
    hasClientPermission,
    type Permission,
  } from '#lib/authorization/permissions.ts';
  import CreateAircraft from '#lib/components/modals/settings/pages/data-page/aircraft/CreateAircraft.svelte';
  import CreateAirline from '#lib/components/modals/settings/pages/data-page/airline/CreateAirline.svelte';
  import CreateAirport from '#lib/components/modals/settings/pages/data-page/airport/CreateAirport.svelte';
  import { Button } from '#lib/components/ui/button/index.ts';
  import { Card } from '#lib/components/ui/card/index.ts';
  import {
    unknownCodes,
    type UnknownKind,
  } from '#lib/import/review/open-questions.ts';
  import { pluralize } from '#lib/utils/index.ts';

  let {
    session,
    card = $bindable(null),
  }: { session: ImportSession; card?: HTMLElement | null } = $props();

  const SHOWN = 4;
  let showsAll = $state(false);

  const airports = $derived(
    unknownCodes(session.unanswered.unknowns, 'airports'),
  );
  const shown = $derived(showsAll ? airports : airports.slice(0, SHOWN));
  /** Flights can be saved without these, and then the answer is too late. */
  const optionalCodes = (kind: 'airlines' | 'aircraft') =>
    unknownCodes(session.unanswered.unknowns, kind).filter(({ flights }) =>
      flights.some((index) => !session.run.saved.has(index)),
    );
  const airlines = $derived(optionalCodes('airlines'));
  const aircraft = $derived(optionalCodes('aircraft'));
  const notFound = $derived(
    [
      airlines.length &&
        `${airlines.length} ${pluralize(airlines.length, 'airline')}`,
      aircraft.length && `${aircraft.length} aircraft`,
    ]
      .filter(Boolean)
      .join(' and '),
  );
  const isAnythingWrong = $derived(
    session.counts.refused > 0 ||
      session.merged.unread.some(
        ({ rowProblems, skippedRows }) => rowProblems.length || skippedRows,
      ),
  );

  const { missing, missingOptions } = $derived(session.unanswered.backupFields);
  const hasFieldQuestions = $derived(
    missing.length > 0 ||
      missingOptions.length > 0 ||
      session.merged.backupFields.problems.length > 0,
  );

  const PERMISSIONS: Record<UnknownKind, Permission> = {
    airports: 'data.airports.manage',
    airlines: 'data.airlines.manage',
    aircraft: 'data.aircraft.manage',
  };
  let creating = $state({ airports: false, airlines: false, aircraft: false });
  const canCreate = (kind: UnknownKind) =>
    hasClientPermission(page.data.authorization, PERMISSIONS[kind]);
  const createFor = (kind: UnknownKind) =>
    canCreate(kind) ? () => (creating[kind] = true) : undefined;
</script>

{#if session.unknownAccounts.length || airports.length || hasFieldQuestions || isAnythingWrong || notFound}
  <Card
    class="divide-y outline-none"
    bind:ref={card}
    tabindex={-1}
    role="group"
    aria-label="What needs an answer"
    inert={session.run.isSaving}
  >
    {#each session.unknownAccounts as backup (backup)}
      <AccountQuestion {session} {backup} />
    {/each}
    {#each shown as unknown (unknown.code)}
      <UnknownRow
        {session}
        {unknown}
        oncreate={createFor('airports')}
        class="px-4"
      />
    {/each}
    {#if airports.length}
      <div class="flex flex-wrap items-center gap-x-2 px-4 py-1.5 sm:pl-8">
        {#if airports.length > shown.length}
          <Button variant="ghost" size="sm" onclick={() => (showsAll = true)}>
            Show all {airports.length.toLocaleString()} airports
          </Button>
        {/if}
        <Button
          variant="ghost"
          size="sm"
          class="text-muted-foreground"
          href="https://ourairports.com/"
          target="_blank"
          rel="noopener noreferrer"
        >
          Search OurAirports
          <ExternalLink size={13} />
        </Button>
      </div>
    {/if}
    {#if missing.length}
      <MissingFields {session} {missing} />
    {/if}
    {#each missingOptions as unmatched (unmatched.id)}
      <FieldOptions {session} {unmatched} />
    {/each}
    <FieldProblems {session} />
    <ProblemList {session} />
    {#if notFound}
      <Fold title="{notFound} not found" note="Left empty, unless you choose">
        {#each [...airlines, ...aircraft] as unknown (`${unknown.kind} ${unknown.code}`)}
          <UnknownRow
            {session}
            {unknown}
            oncreate={createFor(unknown.kind)}
            class="py-2"
          />
        {/each}
      </Fold>
    {/if}
  </Card>
{/if}

{#if canCreate('airports')}
  <CreateAirport bind:open={creating.airports} withoutTrigger />
{/if}
{#if canCreate('airlines')}
  <CreateAirline bind:open={creating.airlines} withoutTrigger />
{/if}
{#if canCreate('aircraft')}
  <CreateAircraft bind:open={creating.aircraft} withoutTrigger />
{/if}
