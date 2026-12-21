<script lang="ts">
	import Palette from '@lucide/svelte/icons/palette';
	import FileText from '@lucide/svelte/icons/file-text';
	import FolderOpen from '@lucide/svelte/icons/folder-symlink';
	import { t } from '#lib/i18n.svelte.js';
	import { con, type Group } from './store.svelte.js';
	import { menu } from './menu.svelte.js';
	import InlineEdit from './InlineEdit.svelte';
	import TabCard from './TabCard.svelte';
	import { revealPath } from './actions.js';

	let { g }: { g: Group } = $props();
	const drag = con.drag;

	const color = $derived(con.colorOf(g.key));
	const col = $derived(con.collapsed.has(g.key));
	const work = $derived(g.list.some((x) => x.working));
	const gi = $derived(con.ginfo[g.key]);
	const pod = $derived(con.podman[g.key.replace(/[\\/]+$/, '')]);
	const renaming = $derived(con.renaming?.kind === 'grp' && con.renaming.id === g.key);
	const gitOn = $derived(!!con.gitRepo && con.pk(con.gitRepo) === g.key);
	const ga = 'cursor-pointer rounded-[3px] px-1 text-sm opacity-65 hover:bg-[#353535] hover:opacity-100';
	const gpi = 'flex-none cursor-pointer rounded-[3px] px-[3px] leading-none opacity-55 hover:bg-[#353535] hover:text-[#ddd] hover:opacity-100';
</script>

<div
	class={[
		'grp flex-none overflow-hidden rounded-lg border',
		{ lab: !!color, 'opacity-45': drag.key === g.key, 'border-[#6b5324]': work, 'border-[#2c2c2c]': !work && !color },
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
		class="gh flex cursor-pointer items-center gap-1.5 px-2.5 py-[7px] select-none"
		draggable={!renaming}
		role="button"
		tabindex="-1"
		ondragstart={(e) => {
			drag.key = g.key;
			e.dataTransfer!.effectAllowed = 'move';
			e.dataTransfer!.setData('text/plain', g.key);
		}}
		ondragend={() => (drag.key = drag.over = '')}
		onclick={() => con.toggleCollapse(g.key)}
		onkeydown={() => {}}
	>
		<span class="text-[#888]">{col ? '▸' : '▾'}</span>
		{#if renaming}
			<InlineEdit value={con.grpNames[g.key] || g.name} onsave={(v) => con.renameGroup(g.key, v)} ondone={() => (con.renaming = null)} />
		{:else}
			<span
				class="min-w-0 flex-[0_1_auto] truncate font-semibold text-[#e4e4e4]"
				role="button"
				tabindex="-1"
				ondblclick={(e) => {
					e.stopPropagation();
					con.renaming = { kind: 'grp', id: g.key };
				}}
				data-gt>{con.grpNames[g.key] || g.name}</span
			>
		{/if}
		{#if g.page}<span class="max-w-[80px] flex-none truncate rounded-[9px] border border-[#3c3c3c] px-1.5 py-px text-[10px] text-[#aaa]" title={t.on_page({ name: g.page })} data-on-page>{g.page}</span>{/if}
		{#if work}<span class="spin" title={t.session_running()}></span>{/if}
		<span class="flex-1"></span>
		<button class={ga} title={t.set_color()} onclick={(e) => (e.stopPropagation(), menu.toggle({ type: 'color', key: g.key, anchor: e.currentTarget }))} data-color-edit><Palette class="size-[13px]" /></button>
		<button class={ga} title={t.rename_section()} onclick={(e) => (e.stopPropagation(), (con.renaming = { kind: 'grp', id: g.key }))} data-ren-grp>✎</button>
		<button class={ga} title={t.new_tab_here()} onclick={(e) => (e.stopPropagation(), menu.toggle({ type: 'new', cwd: g.cwd, anchor: e.currentTarget }))} data-add>+</button>
		<button class={ga} title={t.close_section()} onclick={(e) => (e.stopPropagation(), con.closeGroup(g.key))} data-close-grp>×</button>
	</div>
	<div class="flex items-center gap-0.5 overflow-hidden px-2.5 pb-[3px] font-mono text-[10.5px] whitespace-nowrap text-[#6f6f6f]">
		<button class="mr-auto min-w-0 cursor-pointer truncate text-left hover:text-link hover:underline" title={t.show_files()} onclick={() => con.showFiles(g.cwd)} data-files>{g.cwd}</button>
		<button class={gpi} title={t.show_files()} onclick={() => con.showFiles(g.cwd)}><FileText class="size-3" /></button>
		<button class={gpi} title={t.open_in_explorer()} onclick={() => revealPath(g.cwd)} data-reveal><FolderOpen class="size-3" /></button>
	</div>
	{#if gi?.branch}
		<button
			class="gsub flex w-full cursor-pointer items-center gap-1.5 px-2.5 pt-[3px] pb-[5px] text-left text-[11px] {gitOn ? 'on bg-[#1b2a35] text-[#ddd]' : 'text-[#888] hover:bg-hover hover:text-[#ddd]'}"
			title={t.show_git()}
			onclick={() => con.showGit(g.cwd)}
			data-gv
		>
			<span class="br truncate">⎇ {gi.branch}</span>
			{#if gi.ins || gi.del}<span class="ml-auto rounded bg-hover px-1.5 py-px font-mono text-[11px] whitespace-nowrap"><span class="text-ok">+{gi.ins}</span> <span class="text-err">-{gi.del}</span></span>{/if}
		</button>
	{/if}
	{#if pod}
		<div class="flex items-center gap-1.5 {pod.urls?.length ? '' : 'border-b border-[#282828]'} px-2.5 pt-0.5 pb-1.5 text-[11px] {pod.running ? 'text-ok' : 'text-dim'}" title={pod.services.join('\n')}>
			<span class="size-[7px] flex-none rounded-full {pod.running ? 'bg-ok' : 'bg-[#666]'}"></span>
			<span>{(pod.engines || []).join(' + ') || 'Podman'} {pod.running}/{pod.total} {pod.running ? t.pod_running() : t.pod_stopped()}</span>
		</div>
		{#if pod.urls?.length}
			<div class="-mt-1 flex flex-wrap gap-x-2 gap-y-0.5 border-b border-[#282828] px-2.5 pb-1.5 pl-[23px] font-mono text-[10.5px]" data-pod-urls>
				{#each pod.urls.slice(0, 3) as u (u)}
					<a class="max-w-full truncate text-link hover:underline" href={u} target="_blank" rel="noopener" title={u}>{u.replace(/^https?:\/\//, '').replace(/\/$/, '')}</a>
				{/each}
				{#if pod.urls.length > 3}<span class="text-dim" title={pod.urls.slice(3).join('\n')}>+{pod.urls.length - 3}</span>{/if}
			</div>
		{/if}
	{/if}
	{#if !col && g.list.length}
		<div class="flex flex-col gap-1 px-1.5 pt-1 pb-1.5">
			{#each g.list as tab (tab.id)}<TabCard {tab} />{/each}
		</div>
	{/if}
</div>

<style>
	.grp {
		background: #1f1f1f;
	}
	.grp.lab {
		background: color-mix(in srgb, var(--lc) 7%, #1f1f1f);
		border-color: color-mix(in srgb, var(--lc) 35%, #2c2c2c);
	}
	.gh:hover {
		background: #262626;
	}
	.grp.lab .gh:hover {
		background: color-mix(in srgb, var(--lc) 12%, #1f1f1f);
	}
	.gsub:hover .br,
	.gsub.on .br {
		color: #4fc1ff;
	}
</style>
