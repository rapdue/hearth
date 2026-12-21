<script lang="ts">
	import { DropdownMenu, Popover } from 'bits-ui';
	import Folder from '@lucide/svelte/icons/folder';
	import Check from '@lucide/svelte/icons/check';
	import { isAgent } from '#lib/agents.js';
	import { t } from '#lib/i18n.svelte.js';
	import { LABEL_COLORS } from '#lib/labels.js';
	import { baseName } from '#lib/format.js';
	import { settings } from '#lib/settings.svelte.js';
	import { con } from './store.svelte.js';
	import { menu } from './menu.svelte.js';
	import AgentIcon from './AgentIcon.svelte';

	const m = $derived(menu.state);
	const dropOpen = $derived(m?.type === 'new' || m?.type === 'sort');
	const target = $derived(m?.type === 'new' ? m.cwd || con.baseDir() : '');
	const aiShells = $derived(con.shells.filter((s) => isAgent(s.id)));
	const SORTS = $derived([
		['fixed', t.sort_fixed()],
		['alpha', t.sort_alpha()],
		['done', t.sort_done()]
	]);
	const label = $derived(m?.type === 'label' ? con.labelOf(m.key) || { t: '', c: '' } : null);
	let labelText = $state('');
	$effect(() => {
		if (m?.type === 'label') labelText = con.labelOf(m.key)?.t || '';
	});

	function newTab(shell: string, resume = '') {
		const cwd = m?.type === 'new' ? m.cwd : '';
		menu.close();
		con.addTab(cwd, shell, { resume });
	}
	function saveLabel(color?: string) {
		if (m?.type !== 'label') return;
		con.setLabel(m.key, labelText || label?.t || '', color);
		menu.close();
	}
	const item = 'flex cursor-pointer items-center gap-[9px] rounded-[5px] px-2.5 py-[7px] text-[12.5px] text-[#e0e0e0] outline-none data-highlighted:bg-[#333]';
	const heading = 'px-2.5 py-[3px] text-[10.5px] tracking-[.04em] text-dim uppercase';
	const content = 'z-50 min-w-[220px] rounded-lg border border-[#3c3c3c] bg-popover p-1 shadow-[0_8px_24px_#0009] outline-none';
</script>

<DropdownMenu.Root open={dropOpen} onOpenChange={(o) => !o && menu.close()}>
	<DropdownMenu.Portal>
		<DropdownMenu.Content class={content} customAnchor={m && m.type !== 'label' ? m.anchor : null} side="bottom" align="start" sideOffset={4} collisionPadding={8} data-menu={m?.type}>
			{#if m?.type === 'new'}
				<div class={heading} title={target}>
					{t.new_in()} <span class="ml-0.5 inline-flex items-center gap-1 font-mono tracking-normal text-[#bbb] normal-case"><Folder class="size-[11px]" />{baseName(target)}</span>
				</div>
				{#each con.shells as s (s.id)}
					<DropdownMenu.Item class={item} onSelect={() => newTab(s.id)} data-sh={s.id}>
						{#if isAgent(s.id)}<AgentIcon kind={s.id} size={20} />{:else}<span class="inline-flex size-5 flex-none items-center justify-center font-mono text-[11px] font-bold text-link">{s.icon}</span>{/if}
						<span>{s.name}</span>
					</DropdownMenu.Item>
				{/each}
				{#if aiShells.length}
					<DropdownMenu.Separator class="mx-1.5 my-1 h-px bg-[#353535]" />
					<div class={heading}>{t.resume_last_session()}</div>
					{#each aiShells as s (s.id)}
						<DropdownMenu.Item class={item} onSelect={() => newTab(s.id, '__last__')} data-res={s.id}>
							<AgentIcon kind={s.id} size={20} /><span>{t.last_session({ name: s.name })}</span>
						</DropdownMenu.Item>
					{/each}
				{/if}
			{:else if m?.type === 'sort'}
				<div class={heading}>{t.sort_sections()}</div>
				{#each SORTS as [v, l] (v)}
					<DropdownMenu.Item class={item} onSelect={() => settings.set('secSort', v)} data-sort={v}>
						<span class="w-3.5 text-link">{#if v === con.sortMode}<Check class="size-3.5" />{/if}</span><span>{l}</span>
					</DropdownMenu.Item>
				{/each}
			{/if}
		</DropdownMenu.Content>
	</DropdownMenu.Portal>
</DropdownMenu.Root>

<Popover.Root open={m?.type === 'label'} onOpenChange={(o) => !o && menu.close()}>
	<Popover.Portal>
		<Popover.Content class={content} customAnchor={m?.type === 'label' ? m.anchor : null} side="bottom" align="end" sideOffset={4} collisionPadding={8} data-menu="label">
			<div class={heading}>{t.label()}</div>
			<div class="px-2 pt-0.5 pb-1.5">
				<!-- svelte-ignore a11y_autofocus -->
				<input
					class="h-7 w-full rounded-md border border-[#353535] bg-field px-2 font-mono text-[11.5px] text-[#ddd] outline-none focus:border-blue"
					bind:value={labelText}
					placeholder={t.label_placeholder()}
					autofocus
					onfocus={(e) => e.currentTarget.select()}
					onkeydown={(e) => e.key === 'Enter' && (e.preventDefault(), saveLabel())}
					data-label-input
				/>
			</div>
			<div class="flex flex-wrap gap-1.5 px-2.5 pt-0.5 pb-2">
				{#each LABEL_COLORS as c (c)}
					<button class="size-[18px] cursor-pointer rounded-full border-2 hover:scale-110 {c === label?.c ? 'border-white' : 'border-transparent'}" style:background={c} title={c} aria-label={c} onclick={() => saveLabel(c)} data-color={c}></button>
				{/each}
			</div>
			{#if label?.t}
				<div class="mx-1.5 my-1 h-px bg-[#353535]"></div>
				<button class="{item} w-full" onclick={() => m?.type === 'label' && (con.setLabel(m.key, ''), menu.close())}>{t.remove_label()}</button>
			{/if}
		</Popover.Content>
	</Popover.Portal>
</Popover.Root>
