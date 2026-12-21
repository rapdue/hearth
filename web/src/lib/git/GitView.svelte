<script lang="ts">
	import { untrack } from 'svelte';
	import ChevronUp from '@lucide/svelte/icons/chevron-up';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import CheckSquare from '@lucide/svelte/icons/check-square';
	import Square from '@lucide/svelte/icons/square';
	import { get, post } from '#lib/api.js';
	import { t } from '#lib/i18n.svelte.js';
	import { settings } from '#lib/settings.svelte.js';
	import DiffView from './DiffView.svelte';
	import { aheadBehind, laneColor, laneX, layout, rowPaths, ROW_H, type Commit, type GraphRow } from './graph.js';
	import type { DiffMode } from './diff.js';

	let { repo = $bindable(''), visible = true }: { repo?: string; visible?: boolean } = $props();

	type WFile = { x: string; y: string; file: string };
	type CFile = { status: string; old: string; file: string };
	type Area = 's' | 'u' | 'c';

	let input = $state('');
	let wt = $state<{ branch: string; files: WFile[] }>({ branch: '', files: [] });
	let commit = $state<{ hash: string; files: CFile[]; head: string; msg: string } | null>(null);
	let sel = $state<{ i: number; a: Area } | null>(null);
	let diff = $state<{ text: string; file: string; selectable: boolean } | null>(null);
	let note = $state<'select' | 'created'>('select');
	let graph = $state<{ rows: GraphRow[]; width: number }>({ rows: [], width: 26 });
	let selRow = $state('wip');
	let err = $state('');
	let msg = $state('');
	let gbusy = $state('');
	let gout = $state('');
	let opsCol = $state(localStorage.gc !== '0');
	let commitCol = $state(localStorage.cc !== '0');
	let topH = $state(localStorage.splitH || '65%');
	let dragOver = $state<Area | ''>('');
	let diffView = $state<DiffView>();
	let list: HTMLDivElement;
	let changesBox = $state<HTMLDivElement>();

	const mode: DiffMode = $derived(settings.get('diffMode') === 'uni' ? 'uni' : 'sbs');
	const allb = $derived(settings.get('allb') === '1');
	const ab = $derived(aheadBehind(wt.branch));
	const staged = $derived(wt.files.map((f, i) => ({ f, i })).filter(({ f }) => f.x !== ' ' && f.x !== '?'));
	const unstaged = $derived(wt.files.map((f, i) => ({ f, i })).filter(({ f }) => f.x === '?' || f.y !== ' '));
	const headLane = $derived(graph.rows.find((r) => r.c.refs.some((f) => f.startsWith('HEAD')))?.i ?? 0);

	const letter = (f: WFile, a: Area) => (a === 's' ? f.x : f.x === '?' ? '?' : f.y);
	const STATUS_COLOR: Record<string, string> = { M: 'var(--color-warn-text)', A: 'var(--color-ok)', '?': 'var(--color-ok)', D: 'var(--color-err)', R: 'var(--color-link)' };

	function fail(e: unknown) {
		err = e instanceof Error ? e.message : String(e);
	}

	async function loadChanges() {
		wt = await get<{ branch: string; files: WFile[] }>('status', { repo });
	}

	async function loadGraph() {
		const { commits } = await get<{ commits: Commit[] }>('log', { repo, all: allb });
		graph = layout(commits);
	}

	async function refresh() {
		if (!repo) return;
		err = '';
		try {
			await loadChanges();
			await loadGraph();
		} catch (e) {
			fail(e);
		}
	}

	function clearDetail(n: 'select' | 'created' = 'select') {
		diff = null;
		sel = null;
		note = n;
	}

	async function openFile(i: number, a: Area) {
		sel = { i, a };
		let text = '';
		let file = '';
		try {
			if (a === 'c' && commit) {
				const f = commit.files[i];
				text = (await get<{ diff: string }>('cdiff', { repo, hash: commit.hash, file: f.file, old: f.old || undefined })).diff || t.no_text_diff();
				file = f.file;
			} else {
				const f = wt.files[i];
				if (!f) return;
				const untracked = a === 'u' && f.x === '?';
				text = (await get<{ diff: string }>('diff', { repo, file: f.file, untracked, staged: a === 's' })).diff;
				// The link opens the file as it is now: not for a deleted one.
				file = f.x === 'D' || f.y === 'D' ? '' : f.file;
			}
		} catch (e) {
			text = e instanceof Error ? e.message : String(e);
		}
		diff = { text, file, selectable: a !== 'c' };
	}

	/** The rows of the file list in display order, for moving through the files with F7. */
	function fileOrder(): { i: number; a: Area }[] {
		if (commit) return commit.files.map((_, i) => ({ i, a: 'c' as Area }));
		return [...staged.map(({ i }) => ({ i, a: 's' as Area })), ...unstaged.map(({ i }) => ({ i, a: 'u' as Area }))];
	}

	async function jumpFile(dir: 1 | -1) {
		const fs = fileOrder();
		if (!fs.length) return;
		let k = sel ? fs.findIndex((x) => x.i === sel!.i && x.a === sel!.a) : -1;
		for (let n = 0; n < fs.length; n++) {
			k = (k + dir + fs.length) % fs.length;
			await openFile(fs[k].i, fs[k].a);
			await new Promise((r) => requestAnimationFrame(() => r(null)));
			if (diffView?.enter(dir)) {
				changesBox?.querySelector('.f.sel')?.scrollIntoView({ block: 'nearest' });
				return;
			}
		}
	}

	function jump(dir: 1 | -1) {
		if (!diffView?.jump(dir)) jumpFile(dir);
	}

	function showWip() {
		commit = null;
		selRow = 'wip';
		const first = fileOrder()[0];
		if (first) openFile(first.i, first.a);
		else clearDetail();
	}

	async function showCommit(hash: string) {
		selRow = hash;
		try {
			const r = await get<{ meta: string; files: CFile[] }>('files', { repo, hash });
			const m = r.meta.split('\n');
			commit = { hash, files: r.files, head: `${m[0]} · ${m[1]}`, msg: m.slice(3).join('\n').trim() };
			if (r.files.length) openFile(0, 'c');
			else clearDetail();
		} catch (e) {
			fail(e);
		}
	}

	async function act(name: 'stage' | 'unstage', file: string) {
		try {
			await post(name, { repo, file });
		} catch (e) {
			return fail(e);
		}
		const y = changesBox?.scrollTop || 0;
		await loadChanges();
		if (changesBox) changesBox.scrollTop = y;
		clearDetail();
	}

	async function gitOp(op: string) {
		gbusy = op;
		gout = `git ${op} …`;
		let r: { ok?: boolean; cmd?: string; output?: string; error?: string };
		try {
			r = await post('gitop', { repo, op });
		} catch (e) {
			r = { ok: false, output: e instanceof Error ? e.message : String(e) };
		}
		gbusy = '';
		gout = (r.ok ? '✓ ' : '✗ ') + (r.cmd || '') + '\n' + (r.output || r.error || '');
		await refresh();
	}

	async function doCommit() {
		const m = msg.trim();
		if (!m) {
			err = t.commit_msg_missing();
			return;
		}
		try {
			await post('commit', { repo, message: m });
		} catch (e) {
			return fail(e);
		}
		msg = '';
		clearDetail('created');
		await refresh();
	}

	async function openVsc(file: string, line: number) {
		try {
			await post('openeditor', { path: repo + '/' + file, line });
		} catch {
			location.href = 'vscode://file/' + encodeURI((repo + '/' + file).replace(/\\/g, '/')) + ':' + line;
		}
	}

	function drop(e: DragEvent, zone: Area) {
		e.preventDefault();
		dragOver = '';
		let d: { file: string; from: Area };
		try {
			d = JSON.parse(e.dataTransfer?.getData('text/plain') || '');
		} catch {
			return;
		}
		if (d.from !== zone) act(zone === 's' ? 'stage' : 'unstage', d.file);
	}

	function startSplit(e: MouseEvent) {
		e.preventDefault();
		const top = list.getBoundingClientRect().top;
		const mv = (ev: MouseEvent) => (topH = Math.max(40, Math.min(list.clientHeight - 60, ev.clientY - top)) + 'px');
		const up = () => {
			localStorage.splitH = topH;
			removeEventListener('mousemove', mv);
			removeEventListener('mouseup', up);
		};
		addEventListener('mousemove', mv);
		addEventListener('mouseup', up);
	}

	// A new repo: start with its local changes and show the first changed file.
	$effect(() => {
		const r = repo;
		untrack(async () => {
			input = r;
			commit = null;
			selRow = 'wip';
			msg = '';
			gout = '';
			clearDetail();
			sig = { repo: '', status: '', refs: '' };
			await refresh();
			if (r === repo) showWip();
		});
	});

	// "All branches" changed in the settings: lay out the graph again.
	let shownAllb: boolean | null = null;
	$effect(() => {
		const a = allb;
		if (shownAllb !== null && shownAllb !== a) untrack(() => repo && loadGraph().catch(fail));
		shownAllb = a;
	});

	// Auto-refresh: every 3 s while visible, reload the changes when the work tree changed and the
	// graph when a ref moved. Waits while you type in it (a commit message, the repo path) or a git
	// operation runs; fields elsewhere on the page (sidebar, terminal) do not count.
	let root: HTMLDivElement;
	let sig = { repo: '', status: '', refs: '' };
	let sigBusy = false;
	async function autoRefresh() {
		if (!repo || !visible || sigBusy || gbusy || document.hidden) return;
		const a = document.activeElement;
		if ((a instanceof HTMLTextAreaElement || a instanceof HTMLInputElement) && root?.contains(a) && a.value.trim()) return;
		sigBusy = true;
		try {
			const s = await get<{ status: string; refs: string }>('gitsig', { repo });
			if (sig.repo !== repo) {
				// First look at this repo: anything may have changed since the view loaded it.
				sig = { repo, ...s };
				await loadChanges();
				return;
			}
			const st = s.status !== sig.status, rf = s.refs !== sig.refs;
			sig = { repo, ...s };
			if (rf) await refresh();
			else if (st) await loadChanges();
		} catch {
			/* next round */
		} finally {
			sigBusy = false;
		}
	}
	$effect(() => {
		const id = setInterval(autoRefresh, 3000);
		return () => clearInterval(id);
	});

	function onKey(e: KeyboardEvent) {
		if (!visible) return;
		const tag = (e.target as HTMLElement)?.tagName;
		if (tag === 'INPUT' || tag === 'TEXTAREA' || (e.target as HTMLElement)?.closest?.('.xterm')) return;
		if (e.key === 'F7') {
			e.preventDefault();
			jump(e.shiftKey ? -1 : 1);
		} else if (e.key === 'n') jump(1);
		else if (e.key === 'p') jump(-1);
	}

	const OPS = [
		['fetch', 'M6.5 19a4.5 4.5 0 0 1-.42-8.98 6 6 0 0 1 11.74-1.36A4 4 0 0 1 18.5 19', 'M12 12v9m0 0-3.5-3.5M12 21l3.5-3.5', true],
		['pull', 'M6.5 19a4.5 4.5 0 0 1-.42-8.98 6 6 0 0 1 11.74-1.36A4 4 0 0 1 18.5 19', 'M12 12v9m0 0-3.5-3.5M12 21l3.5-3.5', false],
		['push', 'M6.5 19a4.5 4.5 0 0 1-.42-8.98 6 6 0 0 1 11.74-1.36A4 4 0 0 1 18.5 19', 'M12 21v-9m0 0-3.5 3.5M12 12l3.5 3.5', false]
	] as const;
</script>

<svelte:window onkeydown={onKey} />

{#snippet fileRow(f: WFile, i: number, a: Area)}
	<div
		class="f group mx-1.5 flex cursor-pointer items-center gap-2 rounded-md px-2 py-1 text-[12.5px] transition-colors hover:bg-hover {sel?.i === i && sel?.a === a ? 'sel bg-sel' : ''}"
		draggable="true"
		role="button"
		tabindex="-1"
		data-file={f.file}
		ondragstart={(e) => e.dataTransfer?.setData('text/plain', JSON.stringify({ file: f.file, from: a }))}
		onclick={() => openFile(i, a)}
		onkeydown={() => {}}
	>
		<span class="w-[18px] font-mono text-[11.5px] font-bold" style:color={STATUS_COLOR[letter(f, a)]}>{letter(f, a) === '?' ? 'U' : letter(f, a)}</span>
		<span class="min-w-0 flex-1 truncate text-foreground/90">{f.file}</span>
		<button
			class="invisible ml-auto flex size-5 items-center justify-center rounded-md text-center text-dim transition-colors group-hover:visible hover:bg-blue hover:text-white"
			title={a === 's' ? t.unstage() : t.stage()}
			onclick={(e) => {
				e.stopPropagation();
				act(a === 's' ? 'unstage' : 'stage', f.file);
			}}>{a === 's' ? '−' : '+'}</button
		>
	</div>
{/snippet}

<div class="flex h-full min-w-0 flex-col bg-panel-2 text-[13px]" bind:this={root} data-gitview>
	<header class="flex items-center gap-2 border-b border-line bg-panel px-3 py-2">
		<input
			class="h-8 min-w-0 flex-1 rounded-lg border border-line-2/80 bg-field px-2.5 font-mono text-xs text-foreground transition-colors outline-none placeholder:text-dim-2 focus:border-ring focus:bg-background focus:ring-2 focus:ring-ring/20"
			placeholder={t.repo_placeholder()}
			bind:value={input}
			onkeydown={(e) => e.key === 'Enter' && (repo = input.trim())}
		/>
		<button class="gbtn" onclick={() => (repo = input.trim())}>{t.open()}</button>
		<button class="gbtn !px-2" title={t.prev_change()} onclick={() => jump(-1)}><ChevronUp class="size-4" /></button>
		<button class="gbtn !px-2" title={t.next_change()} onclick={() => jump(1)}><ChevronDown class="size-4" /></button>
		<button class="gbtn {mode === 'uni' ? '!border-blue !bg-blue !text-white hover:!bg-blue-hover' : ''}" title={t.diff_mode_tip()} onclick={() => settings.set('diffMode', mode === 'sbs' ? 'uni' : 'sbs')}
			>{mode === 'sbs' ? t.side_by_side() : t.one_file()}</button
		>
	</header>
	{#if err}<div class="border-b border-err/20 bg-err/10 px-3 py-1.5 text-xs text-err" data-err>{err}</div>{/if}

	<div class="flex min-h-0 flex-1">
		<div bind:this={list} class="flex w-[32%] flex-none flex-col overflow-hidden bg-panel-2">
			<div bind:this={changesBox} class="min-h-10 flex-none overflow-x-hidden overflow-y-auto" style:height={topH} data-changes>
				{#if commit}
					<div class="sticky top-0 z-[1] border-b border-line bg-panel/95 px-3 py-1.5 text-[10.5px] font-semibold tracking-wider text-dim uppercase backdrop-blur-sm">
						{t.commit_header({ hash: commit.hash.slice(0, 7), count: String(commit.files.length) })}
						<button class="float-right font-medium text-link normal-case hover:underline" onclick={showWip}>{t.back_to_local()}</button>
					</div>
					<div class="max-h-[90px] overflow-auto border-b border-line bg-card/40 px-3 py-2 text-xs whitespace-pre-wrap text-foreground/85">
						<div class="mb-0.5 text-[11px] text-dim">{commit.head}</div>{commit.msg}
					</div>
					<div class="py-1">
						{#each commit.files as f, i (i)}
							<div
								class="f mx-1.5 flex cursor-pointer items-center gap-2 rounded-md px-2 py-1 text-[12.5px] transition-colors hover:bg-hover {sel?.i === i && sel?.a === 'c' ? 'sel bg-sel' : ''}"
								role="button"
								tabindex="-1"
								onclick={() => openFile(i, 'c')}
								onkeydown={() => {}}
							>
								<span class="w-[18px] font-mono text-[11.5px] font-bold" style:color={STATUS_COLOR[f.status]}>{f.status}</span><span class="truncate text-foreground/90">{f.file}</span>
							</div>
						{/each}
					</div>
				{:else}
					<button class="flex w-full cursor-pointer items-center border-b border-line/80 bg-panel/95 px-3 py-1.5 text-left text-[10.5px] font-semibold tracking-wider text-dim uppercase transition-colors select-none hover:bg-hover hover:text-foreground" onclick={() => (localStorage.gc = (opsCol = !opsCol) ? '1' : '0')}>
						{#if opsCol}<ChevronRight class="mr-1 size-3.5 flex-none" />{:else}<ChevronDown class="mr-1 size-3.5 flex-none" />{/if}
						{t.git_operations()}
						<span class="ml-2 font-normal normal-case {ab.up ? 'text-dim-2' : 'text-err'}">{ab.up ? ab.state || t.up_to_date() : t.no_upstream()}</span>
					</button>
					{#if !opsCol}
						<div class="border-b border-line bg-card/30 p-2.5">
							{#if ab.up}
								<div class="flex gap-1.5">
									{#each OPS as [op, cloud, arrow, dashed] (op)}
										<button class="gbtn flex flex-1 items-center justify-center gap-1.5 disabled:opacity-45" disabled={!!gbusy} onclick={() => gitOp(op)} data-op={op}>
											<svg class="size-[16px] flex-none" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"
												><path d={cloud} stroke-linecap={dashed ? 'butt' : 'round'} stroke-dasharray={dashed ? '3.3 2.7' : undefined} /><path d={arrow} /></svg
											>
											{gbusy === op ? '… ' : ''}{op[0].toUpperCase() + op.slice(1)}
											{#if op === 'push' && ab.ahead}<span class="ml-0.5 rounded-full bg-blue px-1.5 text-[10.5px] font-semibold text-white tabular-nums">{ab.ahead}</span>{/if}
											{#if op === 'pull' && ab.behind}<span class="ml-0.5 rounded-full bg-blue px-1.5 text-[10.5px] font-semibold text-white tabular-nums">{ab.behind}</span>{/if}
										</button>
									{/each}
								</div>
							{:else}
								<div class="text-xs text-err">{t.no_upstream_long()}</div>
							{/if}
							{#if gout}<pre class="mt-2 mb-0 max-h-[120px] overflow-auto rounded-lg border border-line bg-background px-2.5 py-2 font-mono text-[11px] whitespace-pre-wrap text-foreground/80">{gout}</pre>{/if}
						</div>
					{/if}
					<button class="flex w-full cursor-pointer items-center border-b border-line/80 bg-panel/95 px-3 py-1.5 text-left text-[10.5px] font-semibold tracking-wider text-dim uppercase transition-colors select-none hover:bg-hover hover:text-foreground" onclick={() => (localStorage.cc = (commitCol = !commitCol) ? '1' : '0')}>
						{#if commitCol}<ChevronRight class="mr-1 size-3.5 flex-none" />{:else}<ChevronDown class="mr-1 size-3.5 flex-none" />{/if}
						{t.commit()}
					</button>
					{#if !commitCol}
						<div class="flex flex-col gap-2 border-b border-line bg-card/30 p-2.5">
							<textarea
								class="block w-full resize-y rounded-lg border border-line-2/80 bg-field p-2 text-[12.5px] text-foreground transition-colors outline-none placeholder:text-dim-2 focus:border-ring focus:bg-background focus:ring-2 focus:ring-ring/20"
								rows="2"
								placeholder={t.commit_placeholder()}
								bind:value={msg}
								onkeydown={(e) => {
									if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
										e.preventDefault();
										doCommit();
									}
								}}
							></textarea>
							<button class="w-full rounded-lg bg-blue py-1.5 text-xs font-medium text-white shadow-sm transition-colors hover:bg-blue-hover disabled:bg-hover disabled:text-dim disabled:shadow-none" disabled={!staged.length && !unstaged.length} onclick={doCommit} data-commit>
								{staged.length ? t.commit_staged({ count: String(staged.length) }) : t.commit_all({ count: String(unstaged.length) })}
							</button>
						</div>
					{/if}
					<div class="border-y border-line/80 bg-panel/95 px-3 py-1.5 text-[10.5px] font-semibold tracking-wider text-dim uppercase">
						{t.staged_changes({ count: String(staged.length) })}
						<button class="float-right font-medium text-link normal-case hover:underline" onclick={() => act('unstage', '.')}>{t.minus_all()}</button>
					</div>
					<div
						class="min-h-[32px] py-1 {dragOver === 's' ? 'mx-1 rounded-md bg-link-bg outline-1 -outline-offset-2 outline-link outline-dashed' : ''}"
						role="list"
						ondragover={(e) => {
							e.preventDefault();
							dragOver = 's';
						}}
						ondragleave={() => (dragOver = '')}
						ondrop={(e) => drop(e, 's')}
						data-zone="s"
					>
						{#each staged as { f, i } (f.file)}{@render fileRow(f, i, 's')}{:else}<div class="px-3 py-1.5 text-xs text-dim-2">{t.drop_to_stage()}</div>{/each}
					</div>
					<div class="border-y border-line/80 bg-panel/95 px-3 py-1.5 text-[10.5px] font-semibold tracking-wider text-dim uppercase">
						{t.changes({ count: String(unstaged.length) })} <span class="font-normal text-dim-2 normal-case">· {wt.branch}</span>
						<button class="float-right font-medium text-link normal-case hover:underline" onclick={() => act('stage', '.')}>{t.plus_all()}</button>
					</div>
					<div
						class="min-h-[32px] py-1 {dragOver === 'u' ? 'mx-1 rounded-md bg-link-bg outline-1 -outline-offset-2 outline-link outline-dashed' : ''}"
						role="list"
						ondragover={(e) => {
							e.preventDefault();
							dragOver = 'u';
						}}
						ondragleave={() => (dragOver = '')}
						ondrop={(e) => drop(e, 'u')}
						data-zone="u"
					>
						{#each unstaged as { f, i } (f.file)}{@render fileRow(f, i, 'u')}{:else}<div class="px-3 py-1.5 text-xs text-dim-2">{t.no_local_changes()}</div>{/each}
					</div>
				{/if}
			</div>
			<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
			<div class="h-1 flex-none cursor-row-resize bg-line transition-colors hover:bg-blue" role="separator" onmousedown={startSplit}></div>
			<div class="min-h-10 flex-1 overflow-auto" data-graph>
				<div class="sticky top-0 z-[1] flex items-center border-b border-line bg-panel/95 px-3 py-1.5 text-[10.5px] font-semibold tracking-wider text-dim uppercase backdrop-blur-sm">
					{t.graph()}
					<button class="ml-auto inline-flex items-center gap-1 font-medium text-link normal-case hover:underline" title={t.all_branches_tip()} onclick={() => settings.set('allb', allb ? '0' : '1')}>
						{#if allb}<CheckSquare class="size-3.5" />{:else}<Square class="size-3.5" />{/if}{t.all_branches()}
					</button>
				</div>
				{#if wt.files.length}
					<button class="row flex h-11 w-full cursor-pointer items-center text-left whitespace-nowrap transition-colors hover:bg-hover {selRow === 'wip' ? 'bg-sel' : ''}" onclick={showWip} data-wip>
						<svg class="block flex-none" width={graph.width} height={ROW_H}>
							<path d="M{laneX(headLane)} {ROW_H / 2}L{laneX(headLane)} {ROW_H}" stroke="#64748b" stroke-width="2" stroke-dasharray="3 3" fill="none" />
							<circle cx={laneX(headLane)} cy={ROW_H / 2} r="5" fill="var(--color-panel-2)" stroke="var(--color-warn-text)" stroke-width="2" stroke-dasharray="3 2" />
						</svg>
						<div class="min-w-0 flex-1 pr-3">
							<div class="truncate text-[12.5px] font-medium text-warn">{t.local_changes({ count: String(wt.files.length) })}</div>
							<div class="truncate text-[11px] text-dim">{t.not_committed({ branch: wt.branch })}</div>
						</div>
					</button>
				{/if}
				{#each graph.rows as r (r.c.hash)}
					<button class="row flex h-11 w-full cursor-pointer items-center text-left whitespace-nowrap transition-colors hover:bg-hover {selRow === r.c.hash ? 'bg-sel' : ''}" onclick={() => showCommit(r.c.hash)} data-h={r.c.hash}>
						<svg class="block flex-none" width={graph.width} height={ROW_H}>
							{#each rowPaths(r) as p, k (k)}<path d={p.d} stroke={p.color} fill="none" stroke-width="2" />{/each}
							<circle cx={laneX(r.i)} cy={ROW_H / 2} r="5" fill={laneColor(r.i)} stroke="var(--color-panel-2)" stroke-width="2" />
						</svg>
						<div class="min-w-0 flex-1 pr-3">
							<div class="flex items-center gap-1.5">
								<span class="truncate text-[12.5px] text-foreground">{r.c.subject}</span>
								<span class="flex-none">
									{#each r.c.refs as f (f)}<span class="mr-1 rounded-full px-1.5 py-px text-[10px] font-medium text-white {f.includes('tag:') ? 'bg-amber-600/80' : 'bg-blue/90'}">{f.replace('HEAD -> ', '● ')}</span>{/each}
								</span>
							</div>
							<div class="truncate text-[11px] text-dim tabular-nums">{r.c.author} · {r.c.date} · <span class="font-mono">{r.c.hash.slice(0, 7)}</span></div>
						</div>
					</button>
				{/each}
			</div>
		</div>
		<div class="min-w-0 flex-1 overflow-hidden border-l border-line bg-background" data-detail>
			{#if diff}
				<DiffView bind:this={diffView} text={diff.text} {mode} file={diff.file} selectable={diff.selectable} onopen={openVsc} />
			{:else}
				<div class="flex h-full items-center justify-center p-6 text-center text-[13px] text-dim-2">{note === 'created' ? t.commit_created() : t.select_file_or_commit()}</div>
			{/if}
		</div>
	</div>
</div>

<style>
	.gbtn {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		height: 32px;
		border-radius: 6px;
		border: 1px solid var(--color-line-2);
		background: var(--secondary);
		color: var(--foreground);
		padding: 0 10px;
		font-size: 12px;
		font-weight: 500;
		transition: background-color 150ms, border-color 150ms;
	}
	.gbtn:hover:not(:disabled) {
		background: var(--color-hover-2);
	}
</style>
