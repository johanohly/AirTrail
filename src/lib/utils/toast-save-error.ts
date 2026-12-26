import { toast } from 'svelte-sonner';

import { saveErrorMessage } from '#lib/utils/forms.ts';

/*
 * The `onError` of every form that saves something. Superforms' own handler
 * throws, which leaves the form submitting forever and its modal impossible to
 * close.
 */
export const toastSaveError = ({ result }: { result: { error: unknown } }) => {
  toast.error(saveErrorMessage(result.error));
};
