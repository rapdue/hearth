<script lang="ts">
	import { onMount } from 'svelte';
	import { post } from '#lib/api.js';
	import { AGENT_IDS, AGENTS, isAgent } from '#lib/agents.js';
	import { t } from '#lib/i18n.svelte.js';
	import { settings } from '#lib/settings.svelte.js';
	import { THEME_IDS, THEMES, resolveTheme } from '#lib/themes.js';
	import { Switch } from '#lib/components/ui/switch/index.js';
	import { con, type AiCli } from './store.svelte.js';
	import { FONT_SIZES, termFont } from './tab.svelte.js';
	import AgentIcon from './AgentIcon.svelte';
	import PageHead from './PageHead.svelte';
	import CliVersion from './CliVersion.svelte';
	import RefreshCw from '@lucide/svelte/icons/refresh-cw';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import Check from '@lucide/svelte/icons/check';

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

	const card = 'divide-y divide-line overflow-hidden rounded-xl border border-line-2/70 bg-card/80';
	const row = 'flex min-h-[40px] items-center gap-2.5 px-3 py-2';
	const lab = 'flex min-w-0 flex-1 flex-col text-[12.5px] text-foreground';
	const desc = 'mt-0.5 text-[11px] text-dim';
	const head = 'px-1 pb-1.5 text-[10.5px] font-semibold tracking-wider text-dim uppercase';
	const sel = 'h-7 max-w-[150px] flex-none rounded-lg border border-line-2/80 bg-field px-2 text-xs text-foreground transition-colors outline-none focus:border-ring focus:ring-2 focus:ring-ring/20';
	const btn = 'h-7 rounded-lg border border-line-2/80 bg-secondary px-2.5 text-xs font-medium text-foreground transition-colors hover:bg-hover-2 disabled:opacity-40 disabled:hover:bg-secondary';
	const okOf = (k: string) => (con.shellsOk ? con.shells.some((s) => s.id === k) : null);
	const curTheme = $derived(resolveTheme(settings.get('theme')));

	const hookAnswers = $derived(Object.entries(settings.json<Record<string, string>>('agentHooksCli', {})));
	const hooksUsed = $derived(settings.get('agentHooks') === '1' || (!settings.get('agentHooks') && hookAnswers.some(([, v]) => v === '1')));
	// Choosing here replaces the answers given per CLI; "ask" starts over.
	function setHooks(v: string) {
		settings.set('agentHooksCli', null);
		settings.set('agentHooks', v);
	}
</script>

<div class="flex min-h-0 flex-1 flex-col" data-page="settings">
	<PageHead title={t.settings()} {onback} />
	<div
		class="min-h-0 flex-1 space-y-3.5 overflow-y-auto border-t border-line px-2.5 pt-3 pb-6"
		role="presentation"
		onkeydown={(e) => {
			if (e.key === 'Escape') {
				e.preventDefault();
				onback();
			} else if (e.key === 'Enter' && (e.target as HTMLElement).matches('input')) (e.target as HTMLElement).blur();
		}}
	>
		{#if u}
			<section>
				<div class={head}>Hearth</div>
				<div class={card}>
					<div class={row} data-app-update={u.mode}>
						<span class={lab}
							>{t.version()} {u.version}<span class="text-[11px] {con.appOutdated ? 'text-warn' : 'text-dim'}"
								>{#if u.ready}{t.hearth_ready({ version: u.ready })}{:else if u.status === 'downloading'}{t.hearth_downloading({ version: u.latest, percent: String(u.percent || 0) })}{:else if u.status === 'checking'}{t.checking()}{:else if u.status === 'error'}{u.error}{:else if con.appOutdated}{t.hearth_update_available({ version: u.latest })}{:else if u.latest}{t.up_to_date()}{/if}</span
							></span
						>
						{#if u.ready}
							<button class="h-7 rounded-lg border border-blue bg-blue px-2.5 text-xs font-medium whitespace-nowrap text-white shadow-sm transition-colors hover:bg-blue-hover" onclick={() => con.installAppUpdate()} data-app-install>{t.restart_update()}</button>
						{:else if u.mode === 'auto'}
							<button class={btn} disabled={['checking', 'downloading'].includes(u.status)} onclick={() => con.checkAppUpdate()} data-app-check>{t.check_updates()}</button>
						{:else if con.appOutdated}
							<a class="{btn} inline-flex items-center whitespace-nowrap" href={u.url} target="_blank" rel="noopener" title={u.mode === 'portable' ? t.portable_update_tip() : ''} data-app-download>{u.mode === 'portable' ? t.download() : t.release_notes()}</a>
						{/if}
					</div>
				</div>
			</section>
		{/if}

		<section>
			<div class={head}>{t.general()}</div>
			<div class={card}>
				<div class={row}>
					<span class={lab}>{t.language()}</span>
					<select class={sel} value={settings.get('lang') === 'de' ? 'de' : 'en'} onchange={(e) => settings.set('lang', e.currentTarget.value)} data-lang-sel>
						<option value="en">English</option>
						<option value="de">Deutsch</option>
					</select>
				</div>
				<div class="{row} flex-col !items-stretch">
					<span class={lab}>{t.theme()}<span class={desc}>{t.theme_desc()}</span></span>
					<div class="mt-2 grid grid-cols-2 gap-1.5" data-theme-picker>
						{#each THEME_IDS as id (id)}
							<button
								class="flex items-center gap-2 rounded-lg border px-2 py-1.5 text-left text-xs font-medium transition-colors {curTheme === id ? 'border-ring bg-sel/60 text-foreground' : 'border-line-2/80 bg-field/80 text-dim hover:bg-hover hover:text-foreground'}"
								aria-pressed={curTheme === id}
								onclick={() => settings.set('theme', id)}
								data-theme-opt={id}
							>
								<span class="flex flex-none overflow-hidden rounded-sm border border-white/10">
									<span class="h-3.5 w-2.5" style:background={THEMES[id].swatches[0]}></span>
									<span class="h-3.5 w-2.5" style:background={THEMES[id].swatches[1]}></span>
									<span class="h-3.5 w-2.5" style:background={THEMES[id].swatches[2]}></span>
								</span>
								<span class="min-w-0 flex-1 truncate">{THEMES[id].name}</span>
								{#if curTheme === id}<Check class="size-3.5 flex-none text-link" />{/if}
							</button>
						{/each}
					</div>
				</div>
				<div class="{row} flex-col !items-stretch">
					<span class={lab}>{t.terminal_font()}<span class={desc}>{t.terminal_font_desc()}</span></span>
					<div class="mt-1 flex gap-1.5">
						<input class="{sel} !max-w-none min-w-0 !flex-1" value={settings.get('consoleFont') || ''} placeholder="Cascadia Mono NF" aria-label={t.terminal_font()} onchange={(e) => settings.set('consoleFont', e.currentTarget.value.trim())} data-inp="consoleFont" />
						<select class={sel} value={String(termFont().fontSize)} aria-label={t.terminal_font_size()} title={t.terminal_font_size()} onchange={(e) => settings.set('consoleFontSize', e.currentTarget.value)} data-font-size>
							{#each FONT_SIZES as n (n)}
								<option value={String(n)}>{n} px</option>
							{/each}
						</select>
					</div>
				</div>
				<div class={row}>
					<span class={lab}>{t.sections()}</span>
					<select class={sel} value={con.sortMode} onchange={(e) => settings.set('secSort', e.currentTarget.value)} data-sort-sel>
						<option value="fixed">{t.sort_fixed()}</option>
						<option value="alpha">{t.sort_alpha()}</option>
						<option value="done">{t.sort_done()}</option>
					</select>
				</div>
				<div class={row}>
					<span class={lab}>{t.clone_show()}<span class={desc}>{t.clone_show_desc()}</span></span>
					<Switch checked={settings.get('cloneCard') !== '0'} onCheckedChange={(on) => settings.set('cloneCard', on ? '1' : '0')} data-set="cloneCard" />
				</div>
				{#if settings.inElectron}
					<div class="{row} flex-col !items-stretch">
						<span class={lab}>{t.closing_window()}<span class={desc}>{t.closing_window_desc()}</span></span>
						<select class="{sel} mt-1 w-full !max-w-none" value={settings.get('appClose') || 'ask'} onchange={(e) => settings.set('appClose', e.currentTarget.value)} data-close-sel>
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
									· <span class="text-err">{B.err}</span>{/if}</span
							></span
						>
						<input
							class="{sel} w-16 flex-none text-right font-mono tabular-nums"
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
					<span class={lab}>{t.agent_hooks()}<span class={desc}>{t.agent_hooks_desc()}</span></span>
					<select class="{sel} mt-1 w-full !max-w-none" value={settings.get('agentHooks') || ''} onchange={(e) => setHooks(e.currentTarget.value)} data-hooks-sel>
						<option value="">{t.hooks_ask()}</option>
						<option value="1">{t.hooks_always()}</option>
						<option value="0">{t.hooks_never()}</option>
					</select>
					{#if !settings.get('agentHooks') && hookAnswers.length}
						<span class={desc} data-hooks-answers>{hookAnswers.map(([cli, v]) => `${isAgent(cli) ? AGENTS[cli].short : cli}: ${v === '1' ? t.hooks_on() : t.hooks_off()}`).join(' · ')}</span>
					{/if}
				</div>
				{#if settings.env.platform === 'win32'}
					<div class="{row} flex-col !items-stretch">
						<span class={lab}>{t.shell_start()}<span class={desc}>{t.shell_start_desc()}</span></span>
						<select class="{sel} mt-1 w-full !max-w-none" value={settings.get('shellStart') || ''} onchange={(e) => settings.set('shellStart', e.currentTarget.value)} data-shell-start>
							<option value="">{t.shell_start_pwsh()}</option>
							<option value="cmd">{t.shell_start_cmd()}</option>
						</select>
					</div>
				{/if}
				{#if settings.env.platform === 'win32'}
					<div class={row}>
						<span class={lab}>{t.reveal_reuse()}<span class={desc}>{t.reveal_reuse_desc()}</span></span>
						<Switch checked={settings.get('revealReuse') === '1'} onCheckedChange={(on) => settings.set('revealReuse', on ? '1' : '0')} data-set="revealReuse" />
					</div>
				{/if}
				<div class={row}>
					<span class={lab}>{t.auto_move()}<span class={desc}>{t.auto_move_desc()}</span></span>
					<Switch checked={settings.get('autoMove') === '1'} disabled={!hooksUsed} onCheckedChange={(on) => settings.set('autoMove', on ? '1' : '0')} data-set="autoMove" />
				</div>
				<div class="{row} flex-col !items-stretch">
					<span class={lab}>{t.default_folder()}<span class={desc}>{t.default_folder_desc()}</span></span>
					<input class="{sel} mt-1 w-full !max-w-none font-mono text-[11.5px]" value={settings.homeDir()} onchange={(e) => settings.set('homeDir', e.currentTarget.value.trim())} data-inp="homeDir" />
				</div>
				<div class={row}>
					<span class={lab}>{t.sidebar_width()}<span class={desc}>{sideW ? t.sidebar_custom({ width: sideW }) : t.sidebar_default()}</span></span>
					<button class={btn} disabled={!sideW} onclick={() => (sideW = '')} data-set="sidew">{t.reset()}</button>
				</div>
			</div>
		</section>

		<section>
			<div class={head}>{t.git()}</div>
			<div class={card}>
				<div class={row}>
					<span class={lab}>{t.diff_view()}</span>
					<span class="inline-flex rounded-lg border border-line-2/80 bg-field p-0.5">
						{#each [['sbs', t.side_by_side()], ['uni', t.one_file()]] as [v, l] (v)}
							<button class="rounded-md px-2.5 py-1 text-xs font-medium transition-colors {(settings.get('diffMode') === 'uni' ? 'uni' : 'sbs') === v ? 'bg-blue text-white shadow-sm' : 'text-dim hover:text-foreground'}" onclick={() => settings.set('diffMode', v)} data-dm={v}>{l}</button>
						{/each}
					</span>
				</div>
				<div class={row}>
					<span class={lab}>{t.all_branches_graph()}<span class={desc}>{t.all_branches_graph_desc()}</span></span>
					<Switch checked={settings.get('allb') === '1'} onCheckedChange={(on) => settings.set('allb', on ? '1' : '0')} data-set="allb" />
				</div>
			</div>
		</section>

		<section>
			<div class="{head} flex items-center gap-2" title={t.ai_lookup_tip()}>
				{t.ai_assistants()}
				<button
					class="ml-auto flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10.5px] font-normal tracking-normal normal-case transition-colors hover:bg-hover-2 hover:text-foreground disabled:opacity-50"
					title={t.check_updates()}
					disabled={con.cliChecking}
					onclick={() => con.loadCliVersions(true)}
					data-check-updates><RefreshCw class="size-3 {con.cliChecking ? 'animate-spin' : ''}" />{t.check_updates()}</button
				>
			</div>
			<div class={card}>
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
				<button class="flex w-full cursor-pointer items-center gap-1.5 px-3 py-2 text-left text-[11px] font-semibold tracking-wider text-dim uppercase transition-colors hover:bg-hover hover:text-foreground" title={t.more_ai_tip()} onclick={() => settings.set('moreAi', moreOpen ? '0' : '1')} data-set="moreai">
					{#if moreOpen}<ChevronDown class="size-3.5" />{:else}<ChevronRight class="size-3.5" />{/if}
					{t.more_ai()}
					{#if con.aiclis}<span class="rounded-full bg-hover-2 px-1.5 py-px text-[10px] text-dim tabular-nums">{notInstalled.length}</span>{/if}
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
			</div>
		</section>

		<section>
			<div class={head}>{t.running_time()}</div>
			<div class={card}>
				<div class={row}>
					<span class={lab}>{t.reset_today()}</span>
					<button class={btn} onclick={() => con.resetAiTime()} data-set="resetai">{t.reset()}</button>
				</div>
			</div>
		</section>

		<section>
			<div class={head}>{t.data()}</div>
			<div class={card}>
				<div class="{row} flex-col !items-stretch">
					<span class={lab}>{t.stored_in()}<span class={desc}>{settings.db ? t.stored_in_desc() : t.db_unavailable()}</span></span>
					{#if settings.db}<div class="mt-1 truncate rounded-md bg-field px-2 py-1 font-mono text-[11px] text-dim" title={settings.db}>{settings.db}</div>{/if}
				</div>
			</div>
		</section>
		{#if settings.env.version}<div class="px-1 pt-1 text-[11px] text-dim-2">Hearth v{settings.env.version}</div>{/if}
	</div>
</div>

{#snippet installBtn(c: AiCli | undefined, cmd: string)}
	<span class="flex flex-none items-center gap-2" data-ai={cmd} data-missing>
		{#if c?.url && c?.install}<a class="text-link hover:underline" href={c.url} target="_blank" rel="noopener" title={t.website()}>↗</a>{/if}
		{#if c?.url && !c?.install}
			<!-- no install command (e.g. agy): the button opens the download page -->
			<a class="{btn} inline-flex items-center" href={c.url} target="_blank" rel="noopener" title={c.url} data-inst={cmd}>{c.needs === 'node' ? t.install_node() : t.install()} ↗</a>
		{:else if c?.install}
			<button
				class={btn}
				title={c.needs === 'node' ? `${t.needs_node()}\n${c.install}` : c.install}
				onclick={() => {
					onback();
					con.installCli(c);
				}}
				data-inst={cmd}>{c.needs === 'node' ? t.install_with_node() : t.install()}</button
			>
		{:else}
			<span class="text-[11px] text-dim">{t.not_found()}</span>
		{/if}
	</span>
{/snippet}
