<script lang="ts">
	import { mergeProps } from "svelte-toolbelt";
	import type { PopoverContentProps } from "#lib/primitives/bits/popover/types.js";
	import PopoverContent from "#lib/primitives/bits/popover/components/popover-content.svelte";
	import { pickerOpenFocus } from "#lib/primitives/internal/date-time/calendar-helpers.svelte.js";

	let { ref = $bindable(null), onOpenAutoFocus, ...restProps }: PopoverContentProps = $props();

	const mergedProps = $derived(
		mergeProps({ onOpenAutoFocus }, { onOpenAutoFocus: pickerOpenFocus })
	);
</script>

<PopoverContent {...mergedProps} bind:ref {...restProps} />
