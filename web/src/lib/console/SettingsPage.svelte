<script lang="ts">
	import { onMount } from 'svelte';
	import { post } from '#lib/api.js';
	import { AGENT_IDS, AGENTS } from '#lib/agents.js';
	import { t } from '#lib/i18n.svelte.js';
	import { settings } from '#lib/settings.svelte.js';
	import { Switch } from '#lib/components/ui/switch/index.js';
	import { con, type AiCli } from './store.svelte.js';
	import AgentIcon from './AgentIcon.svelte';
	import PageHead from './PageHead.svelte';
	import CliVersion from './CliVersion.svelte';
	import RefreshCw from '@lucide/svelte/icons/refresh-cw';

	let { onback, sideW = $bindable() }: { onback: () => void; sideW: string } = $props();

	onMount(() => {
		con.loadAiClis();
		con.loadCliVersions();
		con.loadAppUpdate();
	});

	const notif = $derived(settings.get('consoleNotify') === '1' && typeof Notification !== 'undefined' && Notification.permission === 'granted');
	const B = $derived(settings.env.app ? settings.env.browser : null);
	const u = $derived(con.appUpdate);
	const moreOpen = $derived(settings.get('moreAi') === '1');
	const others = $derived((con.aiclis || []).filter((c) => !c.main));
	const notInstalled = $derived(others.filter((c) => !c.installed));
	const mainCli = (k: string) => con.aiclis?.find((c) => c.main && c.cmd === k);
	let bport = $state(0);
	$effect(() => {
		if (B) bport = B.port;
	});

	async function setBrowser(on: boolean, port: number) {
		let r: { open?: number | null; port?: number; error?: string };
		try {
			r = await post('browseraccess', { on, port });
		} catch (e) {
			r = { error: e instanceof Error ? e.message : t.no_answer() };
		}
		settings.env.browser = { open: r.open ?? null, port: r.port || port, err: r.error || '' };
	}

	const row = 'flex min-h-[38px] items-center gap-2.5 border-b border-[#262626] px-3.5 py-2';
	const lab = 'flex min-w-0 flex-1 flex-col text-[12.5px] text-[#ddd]';
	const desc = 'mt-0.5 text-[11px] text-dim';
	const head = 'px-3.5 pt-4 pb-1.5 text-[10.5px] font-semibold tracking-[.06em] text-dim uppercase';
	const sel = 'h-7 max-w-[150px] flex-none rounded-md border border-[#353535] bg-field px-1.5 text-xs text-[#ddd] outline-none focus:border-blue';
	const btn = 'h-[26px] rounded-md border border-[#3c3c3c] bg-[#2a2a2a] px-2.5 text-xs text-[#ddd] hover:bg-[#333] disabled:opacity-40 disabled:hover:bg-[#2a2a2a]';
	const okOf = (k: string) => (con.shellsOk ? con.shells.some((s) => s.id === k) : null);
	const ist = (ok: boolean | null) => (ok === null ? 'text-dim' : ok ? 'text-ok' : 'text-dim-2');
</script>

<div class="flex min-h-0 flex-1 flex-col" data-page="settings">
	<PageHead title={t.settings()} {onback} />
	<div
		class="mt-2 min-h-0 flex-1 overflow-y-auto border-t border-line pb-6"
		role="presentation"
		onkeydown={(e) => {
			if (e.key === 'Escape') {
				e.preventDefault();
				onback();
			} else if (e.key === 'Enter' && (e.target as HTMLElement).matches('input')) (e.target as HTMLElement).blur();
		}}
	>
		{#if u}
			<div class={head}>Hearth</div>
			<div class={row} data-app-update={u.mode}>
				<span class={lab}
					>{t.version()} {u.version}<span class="text-[11px] {con.appOutdated ? 'text-warn' : 'text-dim'}"
						>{#if u.ready}{t.hearth_ready({ version: u.ready })}{:else if u.status === 'downloading'}{t.hearth_downloading({ version: u.latest, percent: String(u.percent || 0) })}{:else if u.status === 'checking'}{t.checking()}{:else if u.status === 'error'}{u.error}{:else if con.appOutdated}{t.hearth_update_available({ version: u.latest })}{:else if u.latest}{t.up_to_date()}{/if}</span
					></span
				>
				{#if u.ready}
					<button class="h-[26px] rounded-md border border-blue bg-blue px-2.5 text-xs whitespace-nowrap text-white hover:bg-blue-hover" onclick={() => con.installAppUpdate()} data-app-install>{t.restart_update()}</button>
				{:else if u.mode === 'auto'}
					<button class={btn} disabled={['checking', 'downloading'].includes(u.status)} onclick={() => con.checkAppUpdate()} data-app-check>{t.check_updates()}</button>
				{:else if con.appOutdated}
					<a class="{btn} inline-flex items-center whitespace-nowrap" href={u.url} target="_blank" rel="noopener" title={u.mode === 'portable' ? t.portable_update_tip() : ''} data-app-download>{u.mode === 'portable' ? t.download() : t.release_notes()}</a>
				{/if}
			</div>
		{/if}
		<div class={head}>{t.general()}</div>
		<div class={row}>
			<span class={lab}>{t.language()}</span>
			<select class={sel} value={settings.get('lang') === 'de' ? 'de' : 'en'} onchange={(e) => settings.set('lang', e.currentTarget.value)} data-lang-sel>
				<option value="en">English</option>
				<option value="de">Deutsch</option>
			</select>
		</div>
		<div class={row}>
			<span class={lab}>{t.sections()}</span>
			<select class={sel} value={con.sortMode} onchange={(e) => settings.set('secSort', e.currentTarget.value)} data-sort-sel>
				<option value="fixed">{t.sort_fixed()}</option>
				<option value="alpha">{t.sort_alpha()}</option>
				<option value="done">{t.sort_done()}</option>
			</select>
		</div>
		{#if settings.inElectron}
			<div class="{row} flex-col !items-stretch">
				<span class={lab}>{t.closing_window()}<span class={desc}>{t.closing_window_desc()}</span></span>
				<select class="{sel} w-full !max-w-none" value={settings.get('appClose') || 'ask'} onchange={(e) => settings.set('appClose', e.currentTarget.value)} data-close-sel>
					<option value="ask">{t.close_ask()}</option>
					<option value="quit">{t.close_quit()}</option>
					<option value="tray">{t.close_tray()}</option>
				</select>
			</div>
		{/if}
		{#if B}
			<div class={row}>
				<span class={lab}
					>{t.browser_access()}<span class={desc}
						>{#if B.open}{t.browser_open()} <a class="text-link hover:underline" href="http://127.0.0.1:{B.open}/" target="_blank" rel="noopener">127.0.0.1:{B.open}</a>{:else}{t.browser_off()}{/if}{#if B.err}
							· <span class="text-[#e88]">{B.err}</span>{/if}</span
					></span
				>
				<input
					class="{sel} w-16 flex-none text-right"
					title={t.port()}
					bind:value={bport}
					onchange={() => {
						const v = +bport;
						if (v > 0 && v < 65536) setBrowser(!!B.open, v);
						else bport = B.port;
					}}
					data-bport
				/>
				<Switch checked={!!B.open} onCheckedChange={(on) => setBrowser(on, +bport || B.port)} data-set="browser" />
			</div>
		{/if}
		<div class={row}>
			<span class={lab}>{t.notifications()}<span class={desc}>{t.notifications_desc()}</span></span>
			<Switch checked={notif} onCheckedChange={() => con.toggleNotify()} data-set="notify" />
		</div>
		<div class="{row} flex-col !items-stretch">
			<span class={lab}>{t.default_folder()}<span class={desc}>{t.default_folder_desc()}</span></span>
			<input class="{sel} w-full !max-w-none font-mono" value={settings.homeDir()} onchange={(e) => settings.set('homeDir', e.currentTarget.value.trim())} data-inp="homeDir" />
		</div>
		<div class={row}>
			<span class={lab}>{t.sidebar_width()}<span class={desc}>{sideW ? t.sidebar_custom({ width: sideW }) : t.sidebar_default()}</span></span>
			<button class={btn} disabled={!sideW} onclick={() => (sideW = '')} data-set="sidew">{t.reset()}</button>
		</div>

		<div class={head}>{t.git()}</div>
		<div class={row}>
			<span class={lab}>{t.diff_view()}</span>
			<span class="inline-flex overflow-hidden rounded-md border border-[#3c3c3c]">
				{#each [['sbs', t.side_by_side()], ['uni', t.one_file()]] as [v, l] (v)}
					<button class="px-2.5 py-1 text-xs {(settings.get('diffMode') === 'uni' ? 'uni' : 'sbs') === v ? 'bg-blue text-white' : 'bg-[#2a2a2a] text-[#bbb] hover:bg-[#333]'}" onclick={() => settings.set('diffMode', v)} data-dm={v}>{l}</button>
				{/each}
			</span>
		</div>
		<div class={row}>
			<span class={lab}>{t.all_branches_graph()}<span class={desc}>{t.all_branches_graph_desc()}</span></span>
			<Switch checked={settings.get('allb') === '1'} onCheckedChange={(on) => settings.set('allb', on ? '1' : '0')} data-set="allb" />
		</div>

		<div class="{head} flex items-center gap-2" title={t.ai_lookup_tip()}>
			{t.ai_assistants()}
			<button
				class="ml-auto flex items-center gap-1 rounded px-1.5 py-0.5 text-[10.5px] font-normal tracking-normal normal-case hover:bg-hover-2 hover:text-[#ddd] disabled:opacity-50"
				title={t.check_updates()}
				disabled={con.cliChecking}
				onclick={() => con.loadCliVersions(true)}
				data-check-updates><RefreshCw class="size-3 {con.cliChecking ? 'animate-spin' : ''}" />{t.check_updates()}</button
			>
		</div>
		{#each AGENT_IDS as k (k)}
			<div class={row}>
				<AgentIcon kind={k} size={20} dim={okOf(k) === false} />
				<span class={lab}>{AGENTS[k].full}</span>
				{#if okOf(k)}
					<CliVersion cmd={k} name={AGENTS[k].short} onupdate={onback} />
				{:else if okOf(k) === null}
					<span class="text-[11px] text-dim" data-ai={k}>…</span>
				{:else}
					{@render installBtn(mainCli(k), k)}
				{/if}
			</div>
		{/each}
		{#each others.filter((c) => c.installed) as c (c.cmd)}
			<div class={row}>
				<AgentIcon kind="" fallback={c.name[0]} size={20} />
				<span class={lab} title={c.cmd}>{c.name}</span>
				<CliVersion cmd={c.cmd} name={c.name} onupdate={onback} />
			</div>
		{/each}
		<button class="{head} flex w-full cursor-pointer items-center gap-1 text-left hover:text-[#bbb]" title={t.more_ai_tip()} onclick={() => settings.set('moreAi', moreOpen ? '0' : '1')} data-set="moreai">
			{moreOpen ? '▾' : '▸'}
			{t.more_ai()}
			{#if con.aiclis}<span class="rounded-lg bg-[#2a2a2a] px-1.5 text-[10px] text-[#aaa]">{notInstalled.length}</span>{/if}
		</button>
		{#if moreOpen}
			{#if !con.aiclis}
				<div class={row}><span class="text-[11px] text-dim">…</span></div>
			{:else}
				{#each notInstalled as c (c.cmd)}
					<div class={row}>
						<AgentIcon kind="" fallback={c.name[0]} size={20} dim />
						<span class={lab} title={c.cmd}>{c.name}</span>
						{@render installBtn(c, c.cmd)}
					</div>
				{:else}
					<div class={row}><span class="text-[11px] text-dim">{t.all_installed()}</span></div>
				{/each}
			{/if}
		{/if}

		<div class={head}>{t.running_time()}</div>
		<div class={row}>
			<span class={lab}>{t.reset_today()}</span>
			<button class={btn} onclick={() => con.resetAiTime()} data-set="resetai">{t.reset()}</button>
		</div>

		<div class={head}>{t.data()}</div>
		<div class="{row} flex-col !items-stretch">
			<span class={lab}>{t.stored_in()}<span class={desc}>{settings.db ? t.stored_in_desc() : t.db_unavailable()}</span></span>
			{#if settings.db}<div class="truncate font-mono text-[11px] text-[#999]" title={settings.db}>{settings.db}</div>{/if}
		</div>
		{#if settings.env.version}<div class="px-3.5 pt-4 text-[11px] text-dim-2">Hearth v{settings.env.version}</div>{/if}
	</div>
</div>

{#snippet installBtn(c: AiCli | undefined, cmd: string)}
	<span class="flex flex-none items-center gap-2" data-ai={cmd} data-missing>
		{#if c?.url}<a class="text-link hover:underline" href={c.url} target="_blank" rel="noopener" title={t.website()}>↗</a>{/if}
		{#if c?.install}
			<button
				class={btn}
				title={c.install}
				onclick={() => {
					onback();
					con.installCli(c);
				}}
				data-inst={cmd}>{t.install()}</button
			>
		{:else}
			<span class="text-[11px] text-dim">{t.not_found()}</span>
		{/if}
	</span>
{/snippet}
