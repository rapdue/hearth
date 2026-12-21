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
	import { t } from '#lib/i18n.svelte.js';
	import { isPath } from '#lib/format.js';
	import { settings } from '#lib/settings.svelte.js';
	import GitView from '#lib/git/GitView.svelte';
	import { con } from './store.svelte.js';
	import { menu } from './menu.svelte.js';
	import Sections from './Sections.svelte';
	import Menus from './Menus.svelte';
	import UsageBox from './UsageBox.svelte';
	import HistoryPage from './HistoryPage.svelte';
	import FoldersPage from './FoldersPage.svelte';
	import SettingsPage from './SettingsPage.svelte';
	import FilesView from './FilesView.svelte';
	import PageBar from './PageBar.svelte';

	// The console: sidebar (sections and tabs, or a page: folders, history, settings) and the main
	// area (terminal, git view or file view). The sidebar page is the path, the git view ?git=<repo>.
	type SidePage = '' | 'folders' | 'history' | 'settings';
	const sidePage = $derived((page.url.pathname.replace(/^\/+|\/+$/g, '') || '') as SidePage);
	const gitParam = $derived((page.url.searchParams.get('git') || page.url.searchParams.get('repo') || '').trim());

	let wrap: HTMLDivElement;
	let query = $state('');
	let logoOpen = $state(false);

	const route = (p: SidePage, git: string) => '/' + p + (git ? '?git=' + encodeURIComponent(git) : '');
	const go = (p: SidePage, git: string) => {
		const u = route(p, git);
		if (u !== page.url.pathname + page.url.search) goto(u, { reset: false });
	};
	const toggle = (p: SidePage) => go(sidePage === p ? '' : p, con.gitRepo);
	con.nav = { git: (repo) => go(sidePage, repo) };

	// The URL drives the git view: open the section of a repo given in the link.
	$effect(() => {
		const g = gitParam;
		untrack(() => {
			if (g && g !== con.gitRepo) {
				con.addSection(g);
				con.filesDir = '';
			}
			con.gitRepo = g;
		});
	});

	const groups = $derived(con.groups(query));
	const keys = $derived(groups.map((g) => g.key));
	const allCol = $derived(keys.length > 0 && keys.every((k) => con.collapsed.has(k)));
	const view = $derived(con.gitRepo ? 'git' : con.filesDir ? 'files' : con.cur ? 'term' : 'empty');
	const statusText = $derived.by(() => {
		const c = con.cur;
		if (!c) return '';
		return c.status === 'on' ? t.tty_active() : c.status === 'conn' ? t.connecting() : c.status === 'off' ? t.exited() : t.disconnected();
	});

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

	const tib = 'flex size-7 items-center justify-center rounded-[5px] text-[#8a8a8a] hover:bg-hover-2 hover:text-[#e0e0e0]';
	const tibOn = 'bg-[#263849] !text-link';
	const sbtn = 'flex h-[30px] w-[30px] flex-none items-center justify-center rounded-md border border-[#353535] bg-field text-[#9a9a9a] hover:border-[#4a4a4a] hover:text-[#e0e0e0]';
	const hbtn = 'h-[26px] rounded-[5px] border border-[#3c3c3c] bg-[#2a2a2a] px-2.5 text-xs text-[#ddd] hover:bg-[#333]';
</script>

<svelte:window onfocus={onFocus} onkeydowncapture={onKey} />
<svelte:document onpastecapture={onPaste} />
<svelte:head><title>Hearth</title></svelte:head>

<div class="flex h-full {dragging ? 'cursor-col-resize select-none' : ''}">
	<aside class="flex w-[270px] min-w-[190px] flex-none flex-col border-r border-line bg-panel" style:width={sideW || undefined} data-side>
		<div class="flex flex-none items-center gap-0.5 px-2 pt-2 pb-1">
			<button class="mr-auto flex items-center gap-1.5 rounded px-1 py-0.5 text-[13px] font-semibold text-[#e8e8e8]" title="Hearth" onclick={() => (logoOpen = true)}>
				<img src="/favicon.svg" alt="" class="size-[18px]" />Hearth{#if settings.env.version}<span class="text-[10.5px] font-normal text-dim-2">v{settings.env.version}</span>{/if}
			</button>
			<button class="{tib} {sidePage === 'folders' ? tibOn : ''}" title={t.folders()} onclick={() => toggle('folders')} data-nav="folders"><FolderIcon class="size-4" /></button>
			<a class={tib} href="/analytics" title={t.analytics_tip()} data-nav="analytics"><ChartBar class="size-4" /></a>
			<button class="{tib} {sidePage === 'history' ? tibOn : ''}" title={t.history_tip()} onclick={() => toggle('history')} data-nav="history"><History class="size-4" /></button>
			<button class="{tib} {con.notifyOn ? tibOn : ''}" title={con.notifyOn ? t.notify_on() : t.notify_off()} onclick={() => con.toggleNotify()} data-nav="notify">
				{#if con.notifyOn}<Bell class="size-4" />{:else}<BellOff class="size-4" />{/if}
			</button>
			<button class="{tib} {sidePage === 'settings' ? tibOn : ''}" title={t.settings()} onclick={() => toggle('settings')} data-nav="settings"
				><span class="relative"><Cog class="size-4" />{#if con.appOutdated || con.outdatedClis}<span class="absolute -top-0.5 -right-0.5 size-[7px] rounded-full bg-warn" title={con.appOutdated ? t.hearth_update_available({ version: con.appUpdate?.ready || con.appUpdate?.latest || '' }) : t.updates_available({ count: String(con.outdatedClis) })} data-updates-dot></span>{/if}</span></button
			>
		</div>

		{#if sidePage === 'history'}
			<HistoryPage onback={() => go('', con.gitRepo)} />
		{:else if sidePage === 'folders'}
			<FoldersPage onback={() => go('', con.gitRepo)} />
		{:else if sidePage === 'settings'}
			<SettingsPage onback={() => go('', con.gitRepo)} bind:sideW />
		{:else}
			<div class="flex flex-none items-center gap-1.5 px-2 pt-1 pb-1">
				<div class="relative min-w-0 flex-1">
					<Search class="pointer-events-none absolute top-1/2 left-2 size-3.5 -translate-y-1/2 text-dim-2" />
					<input
						bind:value={query}
						class="h-[30px] w-full rounded-md border border-[#353535] bg-field pr-2 pl-7 text-[12.5px] text-[#ddd] outline-none placeholder:text-dim-2 focus:border-blue"
						placeholder={t.search_placeholder()}
						onkeydown={onQueryKey}
						data-q
					/>
				</div>
				<button class={sbtn} title={allCol ? t.expand_all() : t.collapse_all()} onclick={() => con.toggleAll(keys)} data-colb>
					{#if allCol}<ChevronsUpDown class="size-4" />{:else}<ChevronsDownUp class="size-4" />{/if}
				</button>
				<button class="{sbtn} {con.sortMode !== 'fixed' ? '!text-link' : ''}" title="{t.sort_sections()}: {con.sortMode === 'alpha' ? t.sort_alpha() : con.sortMode === 'done' ? t.sort_done() : t.sort_fixed()}" onclick={(e) => menu.toggle({ type: 'sort', anchor: e.currentTarget })} data-sortb>
					<ArrowDownUp class="size-4" />
				</button>
				<button class="h-[30px] w-[30px] flex-none rounded-md bg-blue text-lg leading-none text-white hover:bg-blue-hover" title={t.new_console_tip()} onclick={(e) => menu.toggle({ type: 'new', cwd: topDir(), anchor: e.currentTarget })} data-newb>+</button>
			</div>
			<PageBar />
			<Sections {groups} bind:query />
		{/if}
		<UsageBox />
	</aside>
	<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
	<div class="w-1 flex-none cursor-col-resize hover:bg-blue {dragging ? 'bg-blue' : ''}" title={t.drag_resize()} role="separator" aria-orientation="vertical" onmousedown={startResize} ondblclick={() => (sideW = '')} data-split></div>

	<main class="flex min-w-0 flex-1 flex-col" data-main={view}>
		<header class="flex flex-none items-center gap-2 border-b border-line bg-panel px-2.5 py-1.5 {view === 'term' ? '' : 'hidden'}">
			<button class={hbtn} onclick={() => con.restartTab()} data-restart>{t.restart()}</button>
			<button class={hbtn} onclick={() => con.cur?.term.clear()}>{t.clear()}</button>
			<span class="ml-auto text-xs {con.cur?.status === 'on' ? 'text-ok' : con.cur?.status === 'err' ? 'text-err' : 'text-dim'}" data-st>{statusText}</span>
		</header>
		<div
			class="relative min-h-0 flex-1 bg-[#141414] p-1.5 {view === 'term' ? '' : 'hidden'}"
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
		{#if view === 'empty'}
			<div class="m-auto text-dim-2" data-empty>{t.no_console()}</div>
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

{#if logoOpen}
	<button class="fixed inset-0 z-50 flex flex-col items-center justify-center gap-4 bg-[#000c] text-[40px] font-semibold text-[#eee]" onclick={() => (logoOpen = false)} data-logo>
		<img src="/favicon.svg" alt="" class="size-40" />Hearth
	</button>
{/if}
