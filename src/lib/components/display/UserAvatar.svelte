<script lang="ts">
  import { renderHashvatar } from 'hashvatar';
  import type { HTMLCanvasAttributes } from 'svelte/elements';

  import { cn } from '#lib/utils/index.ts';
  import { avatarUrl } from '#lib/utils/avatar.ts';

  type UserAvatarProps = Omit<HTMLCanvasAttributes, 'height' | 'width'> & {
    username: string;
    /** With `avatarHash`, shows the user's picture instead of the pattern. */
    userId?: string | null;
    avatarHash?: string | null;
    size?: number;
  };

  let {
    username,
    userId,
    avatarHash,
    size = 32,
    class: className,
    title,
    style,
    ...restProps
  }: UserAvatarProps = $props();

  let canvas = $state<HTMLCanvasElement | null>(null);
  let failedSrc = $state<string | null>(null);

  const src = $derived(
    userId && avatarHash ? avatarUrl(userId, avatarHash) : null,
  );
  const showImage = $derived(!!src && failedSrc !== src);
  const accessibleLabel = $derived(title ?? `${username} avatar`);

  $effect(() => {
    if (!canvas || showImage) return;

    return renderHashvatar(canvas, { hash: username, size, mode: 'dither' });
  });
</script>

{#if showImage && src}
  <img
    {src}
    alt={accessibleLabel}
    {title}
    width={size}
    height={size}
    loading="lazy"
    decoding="async"
    onerror={() => (failedSrc = src)}
    class={cn('block shrink-0 rounded-full bg-muted object-cover', className)}
    {style}
  />
{:else}
  <canvas
    bind:this={canvas}
    role="img"
    aria-label={accessibleLabel}
    {title}
    class={cn('block shrink-0 rounded-full bg-muted', className)}
    {style}
    {...restProps}
  ></canvas>
{/if}
