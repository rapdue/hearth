<script lang="ts">
	import { untrack } from 'svelte';
	import Palette from '@lucide/svelte/icons/palette';
	import FileText from '@lucide/svelte/icons/file-text';
	import FolderOpen from '@lucide/svelte/icons/folder-symlink';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import Pencil from '@lucide/svelte/icons/pencil';
	import Plus from '@lucide/svelte/icons/plus';
	import X from '@lucide/svelte/icons/x';
	import GitBranch from '@lucide/svelte/icons/git-branch';
	import { t } from '#lib/i18n.svelte.js';
	import { con, type Group } from './store.svelte.js';
	import { menu } from './menu.svelte.js';
	import InlineEdit from './InlineEdit.svelte';
	import TabCard from './TabCard.svelte';
	import { revealPath } from './actions.js';

	let { g }: { g: Group } = $props();
	const drag = con.drag;
	// A press on a header button must not drag the section: the slightest mouse movement would
	// start the drag and swallow the click.
	let onButton = $state(false);

	const color = $derived(con.colorOf(g.key));
	const col = $derived(con.collapsed.has(g.key));
	const work = $derived(g.list.some((x) => x.working));
	const gi = $derived(con.ginfo[g.key]);

	// Git info only for the sections one sees: asked on showing and then every 10 s.
	const cwd = $derived(g.cwd);
	const refresh = () => !document.hidden && con.fetchInfo(cwd);
	$effect(() => {
		const dir = cwd;
		untrack(() => con.fetchInfo(dir));
		const id = setInterval(refresh, 10_000);
		return () => clearInterval(id);
	});
	const pod = $derived(con.podman[g.key.replace(/[\\/]+$/, '')]);
	const renaming = $derived(con.renaming?.kind === 'grp' && con.renaming.id === g.key);
	const gitOn = $derived(!!con.gitRepo && con.pk(con.gitRepo) === g.key);
	const ga = 'flex size-5 cursor-pointer items-center justify-center rounded-md text-dim transition-colors hover:bg-hover-2 hover:text-foreground';
	const gpi = 'flex size-4 flex-none cursor-pointer items-center justify-center rounded text-dim opacity-40 transition-all group-hover/path:opacity-100 hover:bg-hover-2 hover:text-foreground';
</script>

<svelte:document onvisibilitychange={refresh} />

<div
	class={[
		'grp flex-none overflow-hidden rounded-xl border transition-colors',
		{ lab: !!color, 'opacity-45': drag.key === g.key, 'border-amber-500/45': work && !color, 'border-line-2/85': !work && !color },
		drag.over === g.key && (drag.after ? 'border-b-2 border-b-link' : 'border-t-2 border-t-link')
	]}
	style:--lc={color || undefined}
	role="group"
	data-k={g.key}
	ondragover={(e) => {
		if (!drag.key || drag.key === g.key) return;
		e.preventDefault();
		const r = e.currentTarget.getBoundingClientRect();
		drag.over = g.key;
		drag.after = e.clientY >= r.top + r.height / 2;
	}}
	ondrop={(e) => {
		if (!drag.key || drag.key === g.key) return;
		e.preventDefault();
		con.moveSection(drag.key, g.key, drag.after);
		drag.key = drag.over = '';
	}}
>
	<div
		class="gh group/gh relative flex cursor-pointer items-center gap-1.5 px-2.5 py-2 transition-colors select-none"
		draggable={!renaming && !onButton}
		role="button"
		tabindex="-1"
		onpointerdown={(e) => (onButton = !!(e.target as Element).closest('button'))}
		ondragstart={(e) => {
			drag.key = g.key;
			e.dataTransfer!.effectAllowed = 'move';
			e.dataTransfer!.setData('text/plain', g.key);
		}}
		ondragend={() => (drag.key = drag.over = '')}
		onclick={() => con.toggleCollapse(g.key)}
		onkeydown={() => {}}
	>
		{#if col}<ChevronRight class="size-3.5 flex-none text-dim" />{:else}<ChevronDown class="size-3.5 flex-none text-dim" />{/if}
		{#if renaming}
			<InlineEdit value={con.grpNames[g.key] || g.name} onsave={(v) => con.renameGroup(g.key, v)} ondone={() => (con.renaming = null)} />
		{:else}
			<span
				class="min-w-0 flex-[0_1_auto] truncate text-[12.5px] font-semibold text-foreground/95"
				role="button"
				tabindex="-1"
				ondblclick={(e) => {
					e.stopPropagation();
					con.renaming = { kind: 'grp', id: g.key };
				}}
				data-gt>{con.grpNames[g.key] || g.name}</span
			>
		{/if}
		{#if g.page}<span class="max-w-[80px] flex-none truncate rounded-full border border-line-2 bg-field/80 px-1.5 py-px text-[10px] text-dim" title={t.on_page({ name: g.page })} data-on-page>{g.page}</span>{/if}
		{#if work}<span class="spin" title={t.session_running()}></span>{/if}
		<span class="flex-1"></span>
		<span class="absolute top-1/2 right-8 flex -translate-y-1/2 items-center gap-0.5 rounded-md bg-hover/95 pl-1.5 opacity-0 shadow-[-10px_0_12px_var(--color-hover)] transition-opacity group-hover/gh:opacity-100 focus-within:opacity-100">
			<button class={ga} title={t.set_color()} onclick={(e) => (e.stopPropagation(), menu.toggle({ type: 'color', key: g.key, anchor: e.currentTarget }))} data-color-edit><Palette class="size-3" /></button>
			<button class={ga} title={t.rename_section()} onclick={(e) => (e.stopPropagation(), (con.renaming = { kind: 'grp', id: g.key }))} data-ren-grp><Pencil class="size-3" /></button>
			<button class={ga} title={t.close_section()} onclick={(e) => (e.stopPropagation(), con.closeGroup(g.key))} data-close-grp><X class="size-3.5" /></button>
		</span>
		<button class="flex size-5 flex-none cursor-pointer items-center justify-center rounded-md text-dim opacity-60 transition-all group-hover/gh:opacity-100 focus-visible:opacity-100 hover:bg-blue/20 hover:text-link" title={t.new_tab_here()} onclick={(e) => (e.stopPropagation(), menu.toggle({ type: 'new', cwd: g.cwd, anchor: e.currentTarget }))} data-add><Plus class="size-3.5" /></button>
	</div>
	<div class="group/path flex items-center gap-0.5 overflow-hidden px-2.5 pb-1 font-mono text-[10.5px] whitespace-nowrap text-dim-2">
		<button class="mr-auto min-w-0 cursor-pointer truncate text-left transition-colors hover:text-link hover:underline" title={t.show_files()} onclick={() => con.showFiles(g.cwd)} data-files>{g.cwd}</button>
		<button class={gpi} title={t.show_files()} onclick={() => con.showFiles(g.cwd)}><FileText class="size-3" /></button>
		<button class={gpi} title={t.open_in_explorer()} onclick={() => revealPath(g.cwd)} data-reveal><FolderOpen class="size-3" /></button>
	</div>
	{#if gi?.branch}
		<button
			class="gsub group/git mx-1 flex w-[calc(100%-0.5rem)] cursor-pointer items-center gap-1.5 rounded-md px-2 py-1 text-left text-[11px] transition-colors {gitOn ? 'on bg-sel text-foreground' : 'text-dim hover:bg-hover hover:text-foreground'}"
			title={t.show_git()}
			onclick={() => con.showGit(g.cwd)}
			data-gv
		>
			<GitBranch class="br size-3 flex-none text-dim transition-colors" />
			<span class="br truncate">{gi.branch}</span>
			{#if gi.ins || gi.del}<span class="ml-auto rounded-full bg-field px-1.5 py-px font-mono text-[10.5px] whitespace-nowrap tabular-nums"><span class="text-ok">+{gi.ins}</span> <span class="text-err">-{gi.del}</span></span>{/if}
		</button>
	{/if}
	{#if pod}
		<div class="flex items-center gap-1.5 {pod.urls?.length ? '' : 'border-b border-line/70'} px-2.5 pt-0.5 pb-1.5 text-[11px] {pod.running ? 'text-ok' : 'text-dim'}" title={pod.services.join('\n')}>
			<span class="size-[7px] flex-none rounded-full {pod.running ? 'bg-ok shadow-[0_0_6px_rgba(63,185,80,0.45)]' : 'bg-dim-2'}"></span>
			<span>{(pod.engines || []).join(' + ') || 'Podman'} {pod.running}/{pod.total} {pod.running ? t.pod_running() : t.pod_stopped()}</span>
		</div>
		{#if pod.urls?.length}
			<div class="-mt-1 flex flex-wrap gap-x-2 gap-y-0.5 border-b border-line/70 px-2.5 pb-1.5 pl-[23px] font-mono text-[10.5px]" data-pod-urls>
				{#each pod.urls.slice(0, 3) as u (u)}
					<a class="max-w-full truncate text-link hover:underline" href={u} target="_blank" rel="noopener" title={u}>{u.replace(/^https?:\/\//, '').replace(/\/$/, '')}</a>
				{/each}
				{#if pod.urls.length > 3}<span class="text-dim" title={pod.urls.slice(3).join('\n')}>+{pod.urls.length - 3}</span>{/if}
			</div>
		{/if}
	{/if}
	{#if !col && g.list.length}
		<div class="flex flex-col gap-0.5 px-1.5 pt-1 pb-1.5">
			{#each g.list as tab (tab.id)}<TabCard {tab} />{/each}
		</div>
	{/if}
</div>

<style>
	.grp {
		background: var(--card);
	}
	.grp.lab {
		background: color-mix(in srgb, var(--lc) 7%, var(--card));
		border-color: color-mix(in srgb, var(--lc) 35%, var(--color-line-2));
		box-shadow: inset 3px 0 0 var(--lc);
	}
	.gh:hover {
		background: var(--color-hover);
	}
	.grp.lab .gh:hover {
		background: color-mix(in srgb, var(--lc) 12%, var(--card));
	}
	.gsub:hover .br,
	.gsub.on .br {
		color: var(--color-link);
	}
</style>
