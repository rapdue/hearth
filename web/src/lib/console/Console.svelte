<script lang="ts">
	import { onDestroy, onMount, untrack } from 'svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import Search from '@lucide/svelte/icons/search';
	import FolderIcon from '@lucide/svelte/icons/folder';
	import ChartBar from '@lucide/svelte/icons/chart-column';
	import History from '@lucide/svelte/icons/history';
	import Bell from '@lucide/svelte/icons/bell';
	import BellOff from '@lucide/svelte/icons/bell-off';
	import Cog from '@lucide/svelte/icons/settings';
	import ArrowDownUp from '@lucide/svelte/icons/arrow-down-wide-narrow';
	import ChevronsDownUp from '@lucide/svelte/icons/chevrons-down-up';
	import ChevronsUpDown from '@lucide/svelte/icons/chevrons-up-down';
	import Plus from '@lucide/svelte/icons/plus';
	import RotateCw from '@lucide/svelte/icons/rotate-cw';
	import Trash2 from '@lucide/svelte/icons/trash-2';
	import RefreshCw from '@lucide/svelte/icons/refresh-cw';
	import { t } from '#lib/i18n.svelte.js';
	import { isPath } from '#lib/format.js';
	import { settings } from '#lib/settings.svelte.js';
	import { THEMES, resolveTheme } from '#lib/themes.js';
	import { termFont } from './tab.svelte.js';
	import GitView from '#lib/git/GitView.svelte';
	import { con } from './store.svelte.js';
	import { menu } from './menu.svelte.js';
	import AgentIcon from './AgentIcon.svelte';
	import Sections from './Sections.svelte';
	import Menus from './Menus.svelte';
	import HooksDialog from './HooksDialog.svelte';
	import UsageBox from './UsageBox.svelte';
	import HistoryPage from './HistoryPage.svelte';
	import FoldersPage from './FoldersPage.svelte';
	import SettingsPage from './SettingsPage.svelte';
	import FilesView from './FilesView.svelte';
	import AskView from './AskView.svelte';
	import MessageQuestion from '@lucide/svelte/icons/message-circle-question-mark';
	import PageBar from './PageBar.svelte';
	import { solo } from './windows.svelte.js';

	// The console: sidebar (sections and tabs, or a page: folders, history, settings) and the main
	// area (terminal, git view or file view). The sidebar page is the path, the git view ?git=<repo>.
	type SidePage = '' | 'folders' | 'history' | 'settings';
	const sidePage = $derived((page.url.pathname.replace(/^\/+|\/+$/g, '') || '') as SidePage);
	const gitParam = $derived((page.url.searchParams.get('git') || page.url.searchParams.get('repo') || '').trim());

	let wrap: HTMLDivElement;
	let query = $state('');
	let logoOpen = $state(false);

	const route = (p: SidePage, git: string) => {
		const q = new URLSearchParams();
		if (solo) q.set('page', solo); // a page window stays one, also after a reload
		if (git) q.set('git', git);
		return '/' + p + (q.size ? '?' + q : '');
	};
	const soloName = $derived(con.pages.find((p) => p.id === solo)?.name);

	// Tabs other windows opened, changed or closed.
	$effect(() => {
		void settings.get('consoleTabs');
		untrack(() => con.syncTabs());
	});
	const go = (p: SidePage, git: string) => {
		const u = route(p, git);
		if (u !== page.url.pathname + page.url.search) goto(u, { reset: false });
	};
	const toggle = (p: SidePage) => go(sidePage === p ? '' : p, con.gitRepo);
	con.nav = { git: (repo) => go(sidePage, repo) };

	// The URL drives the git view. A repo given in the link Hearth was opened with gets a section;
	// looking at a repo later (e.g. a click in the folders view) leaves the sidebar as it is.
	let opened = false;
	$effect(() => {
		const g = gitParam;
		untrack(() => {
			if (g && g !== con.gitRepo) {
				if (!opened) con.addSection(g);
				con.filesDir = '';
			}
			con.gitRepo = g;
			opened = true;
		});
	});

	const groups = $derived(con.groups(query));
	const keys = $derived(groups.map((g) => g.key));
	const allCol = $derived(keys.length > 0 && keys.every((k) => con.collapsed.has(k)));
	const view = $derived(con.gitRepo ? 'git' : con.filesDir ? 'files' : !con.cur ? 'empty' : con.cur.ask && con.askOpen === con.cur.ask.id ? 'ask' : 'term');
	// Codex runs Hearth's hooks only once they are trusted: said in its tab until one has reported.
	const codexHint = $derived(
		view === 'term' &&
			con.cur?.kind === 'codex' &&
			settings.get('codexHooksOk') !== '1' &&
			(settings.get('agentHooks') === '1' || (!settings.get('agentHooks') && settings.json<Record<string, string>>('agentHooksCli', {}).codex === '1'))
	);
	const statusText = $derived.by(() => {
		const c = con.cur;
		if (!c) return '';
		return c.status === 'on' ? t.tty_active() : c.status === 'conn' ? t.connecting() : c.status === 'off' ? t.exited() : t.disconnected();
	});

	// Restart ends what runs in the tab: with an AI CLI or work going on it takes a second click.
	let armed = $state('');
	let armTimer: ReturnType<typeof setTimeout> | undefined;
	function restart() {
		const c = con.cur;
		if (!c) return;
		clearTimeout(armTimer);
		if (c.lost) return c.reconnect();
		if (armed !== c.id && c.status === 'on' && (c.kind || c.working)) {
			armed = c.id;
			armTimer = setTimeout(() => (armed = ''), 4000);
			return;
		}
		armed = '';
		con.restartTab();
	}

	// Sidebar width: drag the splitter, double-click resets.
	let sideW = $state(settings.get('consoleSideW') || '');
	$effect(() => {
		const w = sideW;
		untrack(() => {
			if ((settings.get('consoleSideW') || '') !== w) settings.set('consoleSideW', w);
		});
	});
	$effect(() => {
		const s = settings.get('consoleSideW') || '';
		untrack(() => {
			if (s !== sideW) sideW = s;
		});
	});
	let dragging = $state(false);
	function startResize(e: MouseEvent) {
		e.preventDefault();
		dragging = true;
		const mv = (ev: MouseEvent) => (sideW = Math.round(Math.max(190, Math.min(innerWidth * 0.35, ev.clientX))) + 'px');
		const up = () => {
			dragging = false;
			removeEventListener('mousemove', mv);
			removeEventListener('mouseup', up);
		};
		addEventListener('mousemove', mv);
		addEventListener('mouseup', up);
	}

	function onQueryKey(e: KeyboardEvent) {
		if (e.key === 'Enter') {
			const v = query.trim();
			if (isPath(v)) {
				query = '';
				con.addSection(v);
			}
		} else if (e.key === 'Escape') query = '';
	}
	const topDir = () => (isPath(query.trim()) ? query.trim() : con.baseDir());

	onMount(() => {
		const cwd = (page.url.searchParams.get('cwd') || '').trim();
		con.init(wrap, cwd);
		if (cwd) {
			history.replaceState(history.state, '', route(sidePage, gitParam));
			requestAnimationFrame(() => document.querySelector(`[data-k="${CSS.escape(con.pk(cwd))}"]`)?.scrollIntoView({ block: 'nearest' }));
		}
		const ro = new ResizeObserver(() => !con.gitRepo && con.cur?.fitNow());
		ro.observe(wrap);
		return () => ro.disconnect();
	});
	onDestroy(() => con.destroy());

	// Another window (app or browser) may have resized the shared pty: the window you come back to
	// fits it to itself again.
	function onFocus() {
		con.seen();
		if (!con.gitRepo) con.cur?.fitNow();
	}
	// An image pasted into the page goes to the active terminal as a file path.
	function onPaste(e: ClipboardEvent) {
		const tab = con.cur;
		if (!tab || !e.clipboardData?.items || view !== 'term') return;
		for (const it of e.clipboardData.items) {
			if (it.type.startsWith('image/')) {
				e.preventDefault();
				e.stopPropagation();
				con.pasteImage(it.getAsFile(), tab);
				return;
			}
		}
	}
	function onKey(e: KeyboardEvent) {
		if (e.ctrlKey && !e.shiftKey && !e.altKey && (e.key === 'PageUp' || e.key === 'PageDown')) {
			// Ctrl+PageUp / PageDown: previous / next sidebar page (also from inside a terminal).
			e.preventDefault();
			e.stopPropagation();
			con.stepPage(e.key === 'PageUp' ? -1 : 1);
			if (sidePage) go('', con.gitRepo);
		} else if (e.key === 'Escape' && con.hookAsk) {
			e.preventDefault();
			e.stopPropagation();
			con.answerHooks('later');
		} else if (e.key === 'Escape' && logoOpen) logoOpen = false;
		else if (e.key === 'Escape' && sidePage && !(e.target as HTMLElement).closest?.('.xterm,[data-gitview]')) {
			e.preventDefault();
			go('', con.gitRepo);
		}
	}
	// When the terminal shows again, fit it to its pane.
	$effect(() => {
		if (view === 'term') untrack(() => requestAnimationFrame(() => con.cur?.fitNow()));
	});
	// Live-update xterm colors whenever the UI theme changes.
	$effect(() => {
		const theme = THEMES[resolveTheme(settings.get('theme'))].xterm;
		for (const tab of con.tabs) tab.term.options.theme = theme;
	});

	// The same for the terminal font; hidden panes are fitted when they show.
	$effect(() => {
		const font = termFont();
		untrack(() => {
			for (const tab of con.tabs) Object.assign(tab.term.options, font);
			requestAnimationFrame(() => con.cur?.fitNow());
		});
	});

	const tib = 'flex size-7 items-center justify-center rounded-md text-dim transition-colors hover:bg-hover-2 hover:text-foreground';
	const tibOn = 'bg-link-bg !text-link ring-1 ring-link-border';
	const sbtn = 'flex size-8 flex-none items-center justify-center rounded-lg border border-line-2/80 bg-field text-dim transition-colors hover:border-line-2 hover:bg-hover-2 hover:text-foreground';
	const hbtn = 'inline-flex h-7 items-center gap-1.5 rounded-md border border-line-2 bg-secondary px-2.5 text-[11.5px] font-medium text-foreground/90 transition-colors hover:bg-hover-2 hover:text-foreground';
</script>

<svelte:window onfocus={onFocus} onkeydowncapture={onKey} />
<svelte:document onpastecapture={onPaste} />
<svelte:head><title>{con.unseen ? `(${con.unseen}) ` : ''}{soloName ? soloName + ' – Hearth' : 'Hearth'}</title></svelte:head>

<div class="flex h-full {dragging ? 'cursor-col-resize select-none' : ''}">
	<aside class="flex w-[270px] min-w-[190px] flex-none flex-col border-r border-line bg-panel" style:width={sideW || undefined} data-side>
		<div class="flex flex-none items-center gap-0.5 border-b border-line/80 px-2.5 pt-2.5 pb-2">
			<button class="group mr-auto flex items-center gap-1.5 rounded-lg px-1.5 py-1 text-[13.5px] font-semibold tracking-tight text-foreground transition-colors hover:bg-hover/80" title="Hearth" onclick={() => (logoOpen = true)}>
				<img src="/favicon.svg" alt="" class="size-[18px] drop-shadow-[0_0_6px_rgba(249,115,22,0.35)] transition-transform group-hover:scale-105" />Hearth{#if settings.env.version}<span class="rounded bg-field px-1 py-px font-mono text-[10px] font-normal text-dim-2">v{settings.env.version}</span>{/if}
			</button>
			<button class="{tib} {sidePage === 'folders' ? tibOn : ''}" title={t.folders()} onclick={() => toggle('folders')} data-nav="folders"><FolderIcon class="size-4" /></button>
			{#if !solo}<a class={tib} href="/analytics" title={t.analytics_tip()} data-nav="analytics"><ChartBar class="size-4" /></a>{/if}
			<button class="{tib} {sidePage === 'history' ? tibOn : ''}" title={t.history_tip()} onclick={() => toggle('history')} data-nav="history"><History class="size-4" /></button>
			<button class="{tib} {con.notifyOn ? tibOn : ''}" title={con.notifyOn ? t.notify_on() : t.notify_off()} onclick={() => con.toggleNotify()} data-nav="notify">
				{#if con.notifyOn}<Bell class="size-4" />{:else}<BellOff class="size-4" />{/if}
			</button>
			<button class="{tib} {sidePage === 'settings' ? tibOn : ''}" title={t.settings()} onclick={() => toggle('settings')} data-nav="settings"
				><span class="relative"><Cog class="size-4" />{#if con.appOutdated || con.outdatedClis}<span class="absolute -top-0.5 -right-0.5 size-[7px] rounded-full bg-warn ring-2 ring-panel" title={con.appOutdated ? t.hearth_update_available({ version: con.appUpdate?.ready || con.appUpdate?.latest || '' }) : t.updates_available({ count: String(con.outdatedClis) })} data-updates-dot></span>{/if}</span></button
			>
		</div>
		{#if con.appUpdate?.ready}
			<!-- downloaded: one click installs it and starts Hearth again -->
			<button
				class="mx-2.5 mt-2 flex flex-none items-center gap-2 rounded-lg border border-warn/40 bg-warn/10 px-2.5 py-1.5 text-left text-[12px] text-warn transition-colors hover:bg-warn/20"
				title={t.hearth_ready({ version: con.appUpdate.ready })}
				onclick={() => con.installAppUpdate()}
				data-app-relaunch><RefreshCw class="size-3.5 flex-none" /><span class="truncate">{t.update_relaunch()}</span><span class="ml-auto font-mono text-[10px] opacity-80">v{con.appUpdate.ready}</span></button
			>
		{:else if con.appOutdated && con.appUpdate && con.appUpdate.mode !== 'auto'}
			<!-- portable or browser: no self-update, the release page has the download -->
			<a
				class="mx-2.5 mt-2 flex flex-none items-center gap-2 rounded-lg border border-warn/40 bg-warn/10 px-2.5 py-1.5 text-[12px] text-warn transition-colors hover:bg-warn/20"
				href={con.appUpdate.url}
				target="_blank"
				rel="noopener"
				data-app-release><span class="truncate">{t.hearth_update_available({ version: con.appUpdate.latest })}</span><span class="ml-auto">↗</span></a
			>
		{/if}

		{#if sidePage === 'history'}
			<HistoryPage onback={() => go('', con.gitRepo)} />
		{:else if sidePage === 'folders'}
			<FoldersPage onback={() => go('', con.gitRepo)} />
		{:else if sidePage === 'settings'}
			<SettingsPage onback={() => go('', con.gitRepo)} bind:sideW />
		{:else}
			<div class="flex flex-none items-center gap-1.5 px-2.5 pt-2 pb-2">
				<div class="relative min-w-0 flex-1">
					<Search class="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-dim-2" />
					<input
						bind:value={query}
						class="h-8 w-full rounded-lg border border-line-2/80 bg-field pr-2.5 pl-8 text-[12.5px] text-foreground transition-colors outline-none placeholder:text-dim-2 focus:border-ring focus:bg-background focus:ring-2 focus:ring-ring/20"
						placeholder={t.search_placeholder()}
						onkeydown={onQueryKey}
						data-q
					/>
				</div>
				<button class={sbtn} title={allCol ? t.expand_all() : t.collapse_all()} onclick={() => con.toggleAll(keys)} data-colb>
					{#if allCol}<ChevronsUpDown class="size-4" />{:else}<ChevronsDownUp class="size-4" />{/if}
				</button>
				<button class="{sbtn} {con.sortMode !== 'fixed' ? 'border-link-border bg-link-bg !text-link' : ''}" title="{t.sort_sections()}: {con.sortMode === 'alpha' ? t.sort_alpha() : con.sortMode === 'done' ? t.sort_done() : t.sort_fixed()}" onclick={(e) => menu.toggle({ type: 'sort', anchor: e.currentTarget })} data-sortb>
					<ArrowDownUp class="size-4" />
				</button>
				<button class="flex size-8 flex-none items-center justify-center rounded-md bg-blue text-white transition-colors hover:bg-blue-hover" title={t.new_console_tip()} aria-label={t.new_console_tip()} onclick={(e) => menu.toggle({ type: 'new', cwd: topDir(), anchor: e.currentTarget })} data-newb><Plus class="size-4" /></button>
			</div>
			{#if solo}
				<div class="flex-none truncate px-3 pb-2 text-[12px] font-semibold text-foreground" data-solo>{soloName}</div>
			{:else}
				<PageBar />
			{/if}
			<Sections {groups} bind:query />
		{/if}
		<UsageBox />
	</aside>
	<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
	<div class="w-1 flex-none cursor-col-resize transition-colors hover:bg-blue/70 {dragging ? 'bg-blue' : ''}" title={t.drag_resize()} role="separator" aria-orientation="vertical" onmousedown={startResize} ondblclick={() => (sideW = '')} data-split></div>

	<main class="flex min-w-0 flex-1 flex-col bg-background" data-main={view}>
		<header class="flex flex-none items-center gap-2 border-b border-line bg-background px-3 py-1.5 {view === 'term' ? '' : 'hidden'}">
			{#if con.cur}
				<div class="flex min-w-0 items-center gap-2">
					<AgentIcon kind={con.cur.kind} size={18} />
					<span class="truncate text-[12.5px] font-medium tracking-tight text-foreground">{con.cur.title}</span>
					<span class="hidden truncate font-mono text-[11px] text-dim-2 sm:inline" title={con.cur.dir}>{con.cur.dir}</span>
				</div>
			{/if}
			<div class="ml-auto flex flex-none items-center gap-1.5">
				{#if con.cur?.ask}
					<button class="{hbtn} !border-link-border !bg-link-bg !text-link" onclick={() => con.cur && con.openAsk(con.cur.id)} data-ask-open><MessageQuestion class="size-3.5" />{t.questions_count({ count: String(con.cur.ask.questions.length) })}</button>
				{/if}
				<button class="{hbtn} {armed && armed === con.cur?.id ? '!border-err !text-err' : ''}" title={con.cur?.lost ? t.reconnect_tip() : t.restart_tip()} onclick={restart} data-restart
					><RotateCw class="size-3.5 text-dim" />{con.cur?.lost ? t.reconnect() : armed && armed === con.cur?.id ? t.restart_confirm() : t.restart()}</button
				>
				<button class={hbtn} onclick={() => con.cur?.term.clear()}><Trash2 class="size-3.5 text-dim" />{t.clear()}</button>
				<span class="mx-0.5 h-3.5 w-px bg-line-2"></span>
				<span class="inline-flex items-center gap-1.5 rounded-full border border-line bg-field px-2.5 py-0.5 text-[11px] font-medium {con.cur?.status === 'on' ? 'text-ok' : con.cur?.status === 'err' ? 'text-err' : 'text-dim'}">
					<span class="size-1.5 rounded-full {con.cur?.status === 'on' ? 'bg-ok shadow-[0_0_6px_rgba(52,211,153,0.6)]' : con.cur?.status === 'err' ? 'bg-err' : 'bg-dim-2'}"></span>
					<span data-st>{statusText}</span>
				</span>
			</div>
		</header>
		{#if codexHint}
			<div class="flex items-center gap-2 border-b border-line bg-card/80 px-3 py-1.5 text-[12px] text-foreground" data-codex-hint>
				<span class="min-w-0 flex-1">{t.codex_trust_hint()}</span>
				<button class="flex-none rounded-md px-2 py-0.5 text-[11px] text-dim transition-colors hover:bg-hover-2 hover:text-foreground" onclick={() => settings.set('codexHooksOk', '1')}>{t.dismiss()}</button>
			</div>
		{/if}
		<div
			class="relative min-h-0 flex-1 bg-background px-2.5 py-2 {view === 'term' ? '' : 'hidden'}"
			role="presentation"
			bind:this={wrap}
			ondragover={(e) => e.dataTransfer?.types?.includes('Files') && e.preventDefault()}
			ondrop={(e) => {
				const f = e.dataTransfer?.files?.[0];
				if (!con.cur || !f || !f.type.startsWith('image/')) return;
				e.preventDefault();
				con.pasteImage(f, con.cur);
			}}
			data-wrap
		></div>
		{#if view === 'ask' && con.cur}
			{#key con.cur.id}
				<AskView tab={con.cur} />
			{/key}
		{/if}
		{#if view === 'empty'}
			<div class="m-auto flex flex-col items-center gap-3 text-center">
				<img src="/favicon.svg" alt="" class="size-10 opacity-80" />
				<div class="text-[13px] text-dim" data-empty>{t.no_console()}</div>
			</div>
		{/if}
		{#if con.gitRepo}
			<div class="min-h-0 flex-1 {view === 'git' ? '' : 'hidden'}">
				<GitView bind:repo={() => con.gitRepo, (v) => con.showGit(v)} visible={view === 'git'} />
			</div>
		{/if}
		{#if view === 'files'}
			<div class="min-h-0 flex-1"><FilesView dir={con.filesDir} onclose={() => (con.filesDir = '')} /></div>
		{/if}
	</main>
</div>

<Menus />
<HooksDialog />

{#if logoOpen}
	<button class="fixed inset-0 z-50 flex flex-col items-center justify-center gap-4 bg-black/75 text-[40px] font-semibold tracking-tight text-foreground backdrop-blur-md" onclick={() => (logoOpen = false)} data-logo>
		<img src="/favicon.svg" alt="" class="size-40 drop-shadow-[0_0_48px_rgba(249,115,22,0.45)]" />Hearth
	</button>
{/if}
