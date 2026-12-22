<script lang="ts">
	import Plus from '@lucide/svelte/icons/plus';
	import X from '@lucide/svelte/icons/x';
	import { t } from '#lib/i18n.svelte.js';
	import { con } from './store.svelte.js';
	import { parseClone } from './clone.js';

	// Dashed card below the sections: paste a git address, pick the target folder, clone.
	let open = $state(false);
	let input = $state('');
	// null: not changed by hand, so follow the page's folder and the address.
	let dest = $state<string | null>(null);
	let name = $state<string | null>(null);
	let error = $state('');
	let busy = $state(false);

	const repo = $derived(parseClone(input));
	const target = $derived(dest ?? con.cloneDir());
	const folder = $derived(name ?? repo?.name ?? '');
	const field = 'w-full min-w-0 rounded-md border border-line-2 bg-background px-1.5 py-1 font-mono text-[11.5px] text-foreground outline-none focus:border-ring';

	function close() {
		open = false;
		input = error = '';
		dest = name = null;
	}
	async function submit(e: SubmitEvent) {
		e.preventDefault();
		if (!repo || !folder.trim() || !target.trim() || busy) return;
		busy = true;
		error = '';
		try {
			await con.clone(repo.url, target.trim(), folder.trim());
			close();
		} catch (err) {
			error = (err as Error).message;
		} finally {
			busy = false;
		}
	}
</script>

{#if !open}
	<button class="flex flex-none cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-dashed border-line-2 px-2.5 py-2 text-xs text-dim transition-colors hover:border-link-border hover:bg-link-bg/40 hover:text-link" onclick={() => (open = true)} data-clone-open>
		<Plus class="size-3.5" />{t.clone_add()}
	</button>
{:else}
	<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
	<form class="flex flex-none flex-col gap-1.5 rounded-xl border border-dashed border-link-border bg-link-bg/20 p-2 text-[11.5px] text-dim" onsubmit={submit} onkeydown={(e) => e.key === 'Escape' && (e.stopPropagation(), close())} data-clone>
		<div class="flex items-center gap-1">
			<input class={field} placeholder={t.clone_url()} aria-label={t.clone_url()} bind:value={input} {@attach (el) => (el.focus(), el.scrollIntoView({ block: 'nearest' }))} data-clone-url />
			<button type="button" class="flex size-5 flex-none cursor-pointer items-center justify-center rounded-md text-dim transition-colors hover:bg-hover-2 hover:text-foreground" title={t.close_esc()} aria-label={t.close_esc()} onclick={close} data-clone-close><X class="size-3.5" /></button>
		</div>
		{#if repo}
			<label class="flex items-center gap-1.5"><span class="w-9 flex-none">{t.clone_into()}</span><input class={field} value={target} oninput={(e) => (dest = e.currentTarget.value)} data-clone-dest /></label>
			<label class="flex items-center gap-1.5"><span class="w-9 flex-none">/</span><input class={field} aria-label={t.clone_name()} value={folder} oninput={(e) => (name = e.currentTarget.value)} data-clone-name /></label>
		{/if}
		{#if error}<div class="break-words text-err" role="alert">{error}</div>{/if}
		<button class="self-end rounded-md bg-blue px-2.5 py-1 font-medium text-white transition-colors enabled:cursor-pointer enabled:hover:bg-blue-hover disabled:opacity-40" disabled={!repo || busy} {@attach (el) => (void repo, el.scrollIntoView({ block: 'nearest' }))} data-clone-go>{t.clone_do()} ↵</button>
	</form>
{/if}
