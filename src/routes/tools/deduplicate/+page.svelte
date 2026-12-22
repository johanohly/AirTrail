<script lang="ts">
  import {
    createTable,
    FlexRender,
    renderComponent,
    renderSnippet,
    rowSelectionFeature,
    tableFeatures,
  } from '@tanstack/svelte-table';
  import { createRawSnippet } from 'svelte';
  import { toast } from 'svelte-sonner';

  import type { PageProps } from './$types';

  import { refreshAll } from '$app/navigation';
  import { TimeDisplay } from '#lib/components/display/index.ts';
  import { Button } from '#lib/components/ui/button/index.ts';
  import { Checkbox } from '#lib/components/ui/checkbox/index.ts';
  import * as Table from '#lib/components/ui/table/index.ts';
  import { api } from '#lib/trpc/index.ts';
  import { invalidateFlightData } from '#lib/trpc/invalidation.ts';
  import { prepareFlightData } from '#lib/utils/index.ts';
  import {
    formatFlightDate,
    getPreferences,
  } from '#lib/utils/preferences/index.ts';

  let { data }: PageProps = $props();
  const prefs = $derived(getPreferences(data.user));
  const flights = $derived.by(() => prepareFlightData(data.flights));

  const table = createTable({
    features: tableFeatures({ rowSelectionFeature }),
    get data() {
      return flights;
    },
    columns: [
      {
        id: 'select',
        header: ({ table }) =>
          renderComponent(Checkbox, {
            checked: table.getIsAllPageRowsSelected(),
            indeterminate:
              table.getIsSomePageRowsSelected() &&
              !table.getIsAllPageRowsSelected(),
            onCheckedChange: (value) =>
              table.toggleAllPageRowsSelected(!!value),
            'aria-label': 'Select all',
          }),
        cell: ({ row }) =>
          renderComponent(Checkbox, {
            checked: row.getIsSelected(),
            onCheckedChange: (value) => row.toggleSelected(!!value),
            'aria-label': 'Select row',
          }),
      },
      {
        accessorFn: (row) => row.from?.iata ?? row.from?.icao ?? '',
        header: 'Origin',
      },
      {
        accessorFn: (row) => row.to?.iata ?? row.to?.icao ?? '',
        header: 'Destination',
      },
      {
        id: 'departure',
        accessorFn: (row) =>
          row.departure?.getTime() ?? row.date?.getTime() ?? 0,
        header: 'Departure',
        cell: ({ row }) => {
          const f = row.original;
          if (f.departure) {
            return renderComponent(TimeDisplay, {
              date: f.departure,
              airportTz: f.from?.tz,
              airportLabel: f.from?.iata,
              side: 'top',
            });
          }
          return f.date
            ? formatFlightDate(f.date, f.datePrecision ?? 'day', prefs)
            : '';
        },
      },
      {
        id: 'arrival',
        accessorFn: (row) => row.arrival?.getTime() ?? 0,
        header: 'Arrival',
        cell: ({ row }) => {
          const f = row.original;
          if (!f.arrival) return '';
          return renderComponent(TimeDisplay, {
            date: f.arrival,
            airportTz: f.to?.tz,
            airportLabel: f.to?.iata,
            side: 'top',
          });
        },
      },
      {
        id: 'airline',
        accessorFn: (row) => row.airline,
        header: () => {
          const airlineHeaderSnippet = createRawSnippet(() => ({
            render: () => `<div class="hidden md:block">Airline</div>`,
          }));
          return renderSnippet(airlineHeaderSnippet, '');
        },
        cell: ({ row }) => {
          const amountCellSnippet = createRawSnippet<[string]>((getAirline) => {
            const airline = getAirline();
            return {
              render: () =>
                `<div class="hidden md:block">${airline ?? ''}</div>`,
            };
          });

          return renderSnippet(amountCellSnippet, row.getValue('airline'));
        },
      },
    ],
  });

  const deleteFlights = async () => {
    const selectedRows = table
      .getRowModel()
      .rows.filter((row) => row.getIsSelected());
    const flightIds = selectedRows.map((row) => row.original.id);
    await api.flight.deleteMany.mutate(flightIds);
    await Promise.all([refreshAll(), invalidateFlightData({ tracks: false })]);
    toast.success('Flights deleted.');
  };
</script>

<div class="container h-full flex flex-col items-center justify-center gap-2">
  <h1 class="text-2xl font-medium">Remove Duplicates</h1>
  <p class="text-sm text-muted-foreground pb-8">
    All of these already exist in the database, with the same origin,
    destination, and date.
  </p>
  <div class="rounded-md border [&>div]:max-h-[calc(100vh-350px)]">
    <Table.Root>
      <Table.Header>
        {#each table.getHeaderGroups() as headerGroup (headerGroup.id)}
          <Table.Row>
            {#each headerGroup.headers as header (header.id)}
              <Table.Head>
                {#if !header.isPlaceholder}
                  <FlexRender {header} />
                {/if}
              </Table.Head>
            {/each}
          </Table.Row>
        {/each}
      </Table.Header>
      <Table.Body>
        {#each table.getRowModel().rows as row (row.id)}
          <Table.Row data-state={row.getIsSelected() && 'selected'}>
            {#each row.getAllCells() as cell (cell.id)}
              <Table.Cell>
                <FlexRender {cell} />
              </Table.Cell>
            {/each}
          </Table.Row>
        {:else}
          <Table.Row>
            <Table.Cell colspan={6} class="h-12 text-center">
              No duplicates found.
            </Table.Cell>
          </Table.Row>
        {/each}
      </Table.Body>
    </Table.Root>
  </div>
  <Button
    onclick={deleteFlights}
    disabled={!table.getRowModel().rows.some((row) => row.getIsSelected())}
  >
    Delete Flights
  </Button>
</div>
