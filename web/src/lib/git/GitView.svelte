<script lang="ts">
	import { untrack } from 'svelte';
	import ChevronUp from '@lucide/svelte/icons/chevron-up';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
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
	const STATUS_COLOR: Record<string, string> = { M: '#e2c08d', A: '#73c991', '?': '#73c991', D: '#c74e39', R: '#4fc1ff' };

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
		class="f group flex cursor-pointer gap-2 px-2.5 py-1 hover:bg-[#2d2d2d] {sel?.i === i && sel?.a === a ? 'sel bg-[#2d2d2d]' : ''}"
		draggable="true"
		role="button"
		tabindex="-1"
		data-file={f.file}
		ondragstart={(e) => e.dataTransfer?.setData('text/plain', JSON.stringify({ file: f.file, from: a }))}
		onclick={() => openFile(i, a)}
		onkeydown={() => {}}
	>
		<span class="w-[18px] font-mono font-bold" style:color={STATUS_COLOR[letter(f, a)]}>{letter(f, a) === '?' ? 'U' : letter(f, a)}</span>
		<span class="min-w-0 flex-1 truncate">{f.file}</span>
		<button
			class="invisible ml-auto w-5 rounded-[3px] text-center text-[#bbb] group-hover:visible hover:bg-blue hover:text-white"
			title={a === 's' ? t.unstage() : t.stage()}
			onclick={(e) => {
				e.stopPropagation();
				act(a === 's' ? 'unstage' : 'stage', f.file);
			}}>{a === 's' ? '−' : '+'}</button
		>
	</div>
{/snippet}

<div class="flex h-full min-w-0 flex-col bg-panel-2 text-[13px]" bind:this={root} data-gitview>
	<header class="flex items-center gap-1.5 border-b border-line-2 p-2">
		<input
			class="min-w-0 flex-1 border border-[#444] bg-secondary p-[5px] text-[#ddd]"
			placeholder={t.repo_placeholder()}
			bind:value={input}
			onkeydown={(e) => e.key === 'Enter' && (repo = input.trim())}
		/>
		<button class="gbtn" onclick={() => (repo = input.trim())}>{t.open()}</button>
		<button class="gbtn" title={t.prev_change()} onclick={() => jump(-1)}><ChevronUp class="size-4" /></button>
		<button class="gbtn" title={t.next_change()} onclick={() => jump(1)}><ChevronDown class="size-4" /></button>
		<button class="gbtn {mode === 'uni' ? '!bg-blue' : ''}" title={t.diff_mode_tip()} onclick={() => settings.set('diffMode', mode === 'sbs' ? 'uni' : 'sbs')}
			>{mode === 'sbs' ? t.side_by_side() : t.one_file()}</button
		>
	</header>
	{#if err}<div class="px-2.5 py-1.5 text-err" data-err>{err}</div>{/if}

	<div class="flex min-h-0 flex-1">
		<div bind:this={list} class="flex w-[32%] flex-none flex-col overflow-hidden">
			<div bind:this={changesBox} class="min-h-10 flex-none overflow-x-hidden overflow-y-auto" style:height={topH} data-changes>
				{#if commit}
					<div class="sticky top-0 z-[1] border-b border-line-2 bg-[#252526] px-2.5 py-1.5 text-[11px] font-semibold tracking-[.06em] text-[#bbb] uppercase">
						{t.commit_header({ hash: commit.hash.slice(0, 7), count: String(commit.files.length) })}
						<button class="float-right font-normal text-link normal-case hover:underline" onclick={showWip}>{t.back_to_local()}</button>
					</div>
					<div class="max-h-[90px] overflow-auto border-b border-line-2 px-2.5 py-1.5 text-xs whitespace-pre-wrap text-[#ccc]">
						<div class="text-[#888]">{commit.head}</div>{commit.msg}
					</div>
					{#each commit.files as f, i (i)}
						<div
							class="f flex cursor-pointer gap-2 px-2.5 py-1 hover:bg-[#2d2d2d] {sel?.i === i && sel?.a === 'c' ? 'sel bg-[#2d2d2d]' : ''}"
							role="button"
							tabindex="-1"
							onclick={() => openFile(i, 'c')}
							onkeydown={() => {}}
						>
							<span class="w-[18px] font-mono font-bold" style:color={STATUS_COLOR[f.status]}>{f.status}</span><span class="truncate">{f.file}</span>
						</div>
					{/each}
				{:else}
					<button class="block w-full cursor-pointer bg-[#252526] px-2.5 py-1.5 text-left text-[11px] font-semibold tracking-[.06em] text-[#bbb] uppercase select-none hover:text-white" onclick={() => (localStorage.gc = (opsCol = !opsCol) ? '1' : '0')}>
						{opsCol ? '▸' : '▾'}
						{t.git_operations()}
						<span class="ml-2.5 font-normal normal-case {ab.up ? 'text-[#888]' : 'text-err'}">{ab.up ? ab.state || t.up_to_date() : t.no_upstream()}</span>
					</button>
					{#if !opsCol}
						<div class="border-b border-line-2 p-2">
							{#if ab.up}
								<div class="flex gap-1.5">
									{#each OPS as [op, cloud, arrow, dashed] (op)}
										<button class="gbtn flex flex-1 items-center justify-center gap-[5px] rounded-[3px] px-2 py-1.5 disabled:opacity-50" disabled={!!gbusy} onclick={() => gitOp(op)} data-op={op}>
											<svg class="size-[17px] flex-none" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"
												><path d={cloud} stroke-linecap={dashed ? 'butt' : 'round'} stroke-dasharray={dashed ? '3.3 2.7' : undefined} /><path d={arrow} /></svg
											>
											{gbusy === op ? '… ' : ''}{op[0].toUpperCase() + op.slice(1)}
											{#if op === 'push' && ab.ahead}<span class="ml-1 rounded-lg bg-blue px-1.5 text-[11px] text-white">{ab.ahead}</span>{/if}
											{#if op === 'pull' && ab.behind}<span class="ml-1 rounded-lg bg-blue px-1.5 text-[11px] text-white">{ab.behind}</span>{/if}
										</button>
									{/each}
								</div>
							{:else}
								<div class="text-xs text-err">{t.no_upstream_long()}</div>
							{/if}
							{#if gout}<pre class="mt-2 mb-0 max-h-[120px] overflow-auto rounded-[3px] border border-line-2 bg-[#161616] px-2 py-1.5 font-mono text-[11px] whitespace-pre-wrap text-[#bbb]">{gout}</pre>{/if}
						</div>
					{/if}
					<button class="block w-full cursor-pointer bg-[#252526] px-2.5 py-1.5 text-left text-[11px] font-semibold tracking-[.06em] text-[#bbb] uppercase select-none hover:text-white" onclick={() => (localStorage.cc = (commitCol = !commitCol) ? '1' : '0')}>
						{commitCol ? '▸' : '▾'}
						{t.commit()}
					</button>
					{#if !commitCol}
						<div class="flex flex-col gap-1.5 border-b border-line-2 p-2">
							<textarea
								class="block w-full resize-y border border-[#444] bg-secondary p-1.5 text-[13px] text-[#ddd]"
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
							<button class="w-full border border-blue bg-blue p-1.5 text-white disabled:border-[#444] disabled:bg-line-2 disabled:text-dim" disabled={!staged.length && !unstaged.length} onclick={doCommit} data-commit>
								{staged.length ? t.commit_staged({ count: String(staged.length) }) : t.commit_all({ count: String(unstaged.length) })}
							</button>
						</div>
					{/if}
					<div class="bg-[#252526] px-2.5 py-1.5 text-[11px] font-semibold tracking-[.06em] text-[#bbb] uppercase">
						{t.staged_changes({ count: String(staged.length) })}
						<button class="float-right font-normal text-link normal-case hover:underline" onclick={() => act('unstage', '.')}>{t.minus_all()}</button>
					</div>
					<div
						class="min-h-[30px] {dragOver === 's' ? 'bg-[#1c2a36] outline-2 -outline-offset-2 outline-blue outline-dashed' : ''}"
						role="list"
						ondragover={(e) => {
							e.preventDefault();
							dragOver = 's';
						}}
						ondragleave={() => (dragOver = '')}
						ondrop={(e) => drop(e, 's')}
						data-zone="s"
					>
						{#each staged as { f, i } (f.file)}{@render fileRow(f, i, 's')}{:else}<div class="px-2.5 py-1.5 text-xs text-dim-2">{t.drop_to_stage()}</div>{/each}
					</div>
					<div class="bg-[#252526] px-2.5 py-1.5 text-[11px] font-semibold tracking-[.06em] text-[#bbb] uppercase">
						{t.changes({ count: String(unstaged.length) })} <span class="font-normal text-[#888] normal-case">· {wt.branch}</span>
						<button class="float-right font-normal text-link normal-case hover:underline" onclick={() => act('stage', '.')}>{t.plus_all()}</button>
					</div>
					<div
						class="min-h-[30px] {dragOver === 'u' ? 'bg-[#1c2a36] outline-2 -outline-offset-2 outline-blue outline-dashed' : ''}"
						role="list"
						ondragover={(e) => {
							e.preventDefault();
							dragOver = 'u';
						}}
						ondragleave={() => (dragOver = '')}
						ondrop={(e) => drop(e, 'u')}
						data-zone="u"
					>
						{#each unstaged as { f, i } (f.file)}{@render fileRow(f, i, 'u')}{:else}<div class="px-2.5 py-1.5 text-xs text-dim-2">{t.no_local_changes()}</div>{/each}
					</div>
				{/if}
			</div>
			<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
			<div class="h-1.5 flex-none cursor-row-resize bg-[#3c3c3c] hover:bg-blue" role="separator" onmousedown={startSplit}></div>
			<div class="min-h-10 flex-1 overflow-auto" data-graph>
				<div class="sticky top-0 z-[1] border-b border-line-2 bg-[#252526] px-2.5 py-1.5 text-[11px] font-semibold tracking-[.06em] text-[#bbb] uppercase">
					{t.graph()}
					<button class="float-right font-normal text-link normal-case hover:underline" title={t.all_branches_tip()} onclick={() => settings.set('allb', allb ? '0' : '1')}>{allb ? '☑' : '☐'} {t.all_branches()}</button>
				</div>
				{#if wt.files.length}
					<button class="row flex h-11 w-full cursor-pointer items-center text-left whitespace-nowrap hover:bg-[#2d2d2d] {selRow === 'wip' ? 'bg-[#2d2d2d]' : ''}" onclick={showWip} data-wip>
						<svg class="block flex-none" width={graph.width} height={ROW_H}>
							<path d="M{laneX(headLane)} {ROW_H / 2}L{laneX(headLane)} {ROW_H}" stroke="#888" stroke-width="2" stroke-dasharray="3 3" fill="none" />
							<circle cx={laneX(headLane)} cy={ROW_H / 2} r="5" fill="#1e1e1e" stroke="#e2c08d" stroke-width="2" stroke-dasharray="3 2" />
						</svg>
						<div class="min-w-0 flex-1 pr-2">
							<div class="truncate text-warn">{t.local_changes({ count: String(wt.files.length) })}</div>
							<div class="truncate text-[11px] text-[#888]">{t.not_committed({ branch: wt.branch })}</div>
						</div>
					</button>
				{/if}
				{#each graph.rows as r (r.c.hash)}
					<button class="row flex h-11 w-full cursor-pointer items-center text-left whitespace-nowrap hover:bg-[#2d2d2d] {selRow === r.c.hash ? 'bg-[#2d2d2d]' : ''}" onclick={() => showCommit(r.c.hash)} data-h={r.c.hash}>
						<svg class="block flex-none" width={graph.width} height={ROW_H}>
							{#each rowPaths(r) as p, k (k)}<path d={p.d} stroke={p.color} fill="none" stroke-width="2" />{/each}
							<circle cx={laneX(r.i)} cy={ROW_H / 2} r="5" fill={laneColor(r.i)} stroke="#1e1e1e" stroke-width="2" />
						</svg>
						<div class="min-w-0 flex-1 pr-2">
							<div class="flex items-center gap-1.5">
								<span class="truncate">{r.c.subject}</span>
								<span class="flex-none">
									{#each r.c.refs as f (f)}<span class="mr-1 rounded-[3px] px-1 text-[11px] {f.includes('tag:') ? 'bg-[#8a6d1f]' : 'bg-blue'}">{f.replace('HEAD -> ', '● ')}</span>{/each}
								</span>
							</div>
							<div class="truncate text-[11px] text-[#888]">{r.c.author} · {r.c.date} · {r.c.hash.slice(0, 7)}</div>
						</div>
					</button>
				{/each}
			</div>
		</div>
		<div class="min-w-0 flex-1 overflow-hidden border-l border-line-2" data-detail>
			{#if diff}
				<DiffView bind:this={diffView} text={diff.text} {mode} file={diff.file} selectable={diff.selectable} onopen={openVsc} />
			{:else}
				<div class="flex h-full items-center justify-center p-6 text-center text-sm text-[#6b6b6b]">{note === 'created' ? t.commit_created() : t.select_file_or_commit()}</div>
			{/if}
		</div>
	</div>
</div>

<style>
	.gbtn {
		background: #3a3a3a;
		color: #ddd;
		border: 1px solid #555;
		padding: 5px 10px;
	}
	.gbtn:hover:not(:disabled) {
		background: #484848;
	}
</style>
