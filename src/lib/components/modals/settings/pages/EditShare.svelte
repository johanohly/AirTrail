<script lang="ts">
  import { SquarePen } from '@o7/icon/lucide';
  import { toast } from 'svelte-sonner';
  import { defaults, type Infer, superForm } from 'sveltekit-superforms';
  import { zod4 as zod } from 'sveltekit-superforms/adapters';

  import ShareFormFields from './ShareFormFields.svelte';
  import { customExpiry } from './share-expiry';

  import { Button } from '#lib/components/ui/button/index.ts';
  import * as Form from '#lib/components/ui/form/index.ts';
  import {
    Modal,
    ModalBody,
    ModalBreadcrumbHeader,
  } from '#lib/components/ui/modal/index.ts';
  import type { ShareFlightSelection } from '#lib/db/types.ts';
  import { trpc } from '#lib/trpc/index.ts';
  import { shareSchema } from '#lib/zod/share.ts';
  import { TextTooltip } from '#lib/components/ui/tooltip/index.js';
  import { toastSaveError } from '#lib/utils/toast-save-error.ts';
  import { CalendarDate } from '@internationalized/date';

  interface Share {
    id: number;
    slug: string;
    expiresAt: Date | null;
    createdAt: Date;
    showMap: boolean;
    showStats: boolean;
    showFlightList: boolean;
    flightSelection: ShareFlightSelection;
    dateFrom: string | null;
    dateTo: string | null;
    showFlightNumbers: boolean;
    showAirlines: boolean;
    showAircraft: boolean;
    showTimes: boolean;
    showTracks: boolean;
    showDates: boolean;
    showSeat: boolean;
  }

  const { share }: { share: Share } = $props();

  let open = $state(false);

  // Convert share data to form format
  const shareFormData = {
    id: share.id,
    slug: share.slug,
    expiresAt: share.expiresAt
      ? new CalendarDate(
          share.expiresAt.getFullYear(),
          share.expiresAt.getMonth() + 1,
          share.expiresAt.getDate(),
        ).toString()
      : '',
    expiryOption: share.expiresAt ? ('custom' as const) : ('never' as const),
    showMap: share.showMap,
    showStats: share.showStats,
    showFlightList: share.showFlightList,
    flightSelection: share.flightSelection,
    dateFrom: share.dateFrom || '',
    dateTo: share.dateTo || '',
    showFlightNumbers: share.showFlightNumbers,
    showAirlines: share.showAirlines,
    showAircraft: share.showAircraft,
    showTimes: share.showTimes,
    showTracks: share.showTracks,
    showDates: share.showDates,
    showSeat: share.showSeat,
  };

  // Without its own id, every mounted copy of this form gets its results.
  const formId = $props.id();
  const form = superForm(
    defaults<Infer<typeof shareSchema>>(shareFormData, zod(shareSchema)),
    {
      dataType: 'json',
      id: formId,
      validators: zod(shareSchema),
      onSubmit({ jsonData }) {
        if ($formData.expiryOption === 'custom' && $formData.expiresAt)
          jsonData({
            ...$formData,
            customExpiresAt: customExpiry($formData.expiresAt, share.expiresAt),
          });
      },
      onUpdated({ form }) {
        if (form.message) {
          if (form.message.type === 'success') {
            trpc.share.list.utils.invalidate();
            open = false;
            return void toast.success(form.message.text);
          }
          toast.error(form.message.text);
        }
      },
      onError: toastSaveError,
    },
  );
  const { form: formData, enhance, submitting, tainted } = form;
</script>

<TextTooltip content="Edit share">
  <Button variant="outline" size="icon" onclick={() => (open = true)}>
    <SquarePen size={16} />
  </Button>
</TextTooltip>

<Modal
  bind:open
  dismissal="form"
  dirty={form.isTainted($tainted)}
  busy={$submitting}
  onDiscard={() => form.reset()}
>
  <ModalBreadcrumbHeader section="Shares" title="Edit share" icon={SquarePen} />
  <ModalBody>
    <form
      method="POST"
      action="/api/share/save/form"
      class="grid gap-4"
      use:enhance
    >
      <ShareFormFields {form} />
      <Form.Button>Update</Form.Button>
    </form>
  </ModalBody>
</Modal>
