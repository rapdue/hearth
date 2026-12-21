<script lang="ts">
	import ChevronLeft from '@lucide/svelte/icons/chevron-left';
	import { onMount } from 'svelte';
	import { get } from '#lib/api.js';
	import { t } from '#lib/i18n.svelte.js';
	import { settings } from '#lib/settings.svelte.js';
	import { fmtDur, fmtTok } from '#lib/format.js';
	import Bars, { type BarRow } from '#lib/analytics/Bars.svelte';
	import Card from '#lib/analytics/Card.svelte';
	import { ALL_PROVS, COLOR, PROVS, combine, days14, runningTime, sectionRows, type Analytics, type RunningTime } from '#lib/analytics/data.js';

	let data = $state<Analytics | null>(null);
	let rt = $state<RunningTime | null>(null);
	let filt = $state('all');

	async function loadAll() {
		try {
			data = await get<Analytics>('analytics');
		} catch {
			data = { ok: false, providers: {} };
		}
		try {
			rt = await get<RunningTime>('aitime', { days: 30 });
		} catch {
			rt = null;
		}
	}
	onMount(loadAll);

	const ps = $derived(data?.providers || {});
	const keys = $derived(filt === 'all' ? PROVS.map((p) => p[0] as string) : [filt]);
	const sum = $derived(combine(ps, keys));
	const run = $derived(runningTime(rt));
	const top = $derived(PROVS.slice().sort((a, b) => (ps[b[0]]?.turns || 0) - (ps[a[0]]?.turns || 0))[0]);

	const kpis = $derived([
		{ l: t.kpi_turns(), v: '' + sum.turns, s: filt === 'all' ? t.all_clis() : filt },
		{ l: t.kpi_tokens(), v: fmtTok(sum.out), s: t.kpi_tokens_sub({ cache: fmtTok(sum.cache), input: fmtTok(sum.inp) }) },
		{ l: t.kpi_today(), v: fmtDur(run.todSum), s: t.kpi_total({ days: String(run.days || 1), total: fmtDur(run.totSum) }) },
		{
			l: t.kpi_top(),
			v: ps[top[0]]?.turns ? top[1].split(' ')[0] : '–',
			s: ps[top[0]]?.turns ? t.turns_n({ count: String(ps[top[0]].turns) }) : t.no_data_lc()
		}
	]);

	const turnRows: BarRow[] = $derived(
		PROVS.map(([k, label, color]) => ({
			label,
			color,
			val: ps[k]?.turns || 0,
			sub: ps[k]?.out ? `(${fmtTok(ps[k].out!)})` : '',
			tip: t.tip_turns({ label, count: String(ps[k]?.turns || 0), tokens: fmtTok(ps[k]?.out || 0) })
		})).sort((a, b) => b.val - a.val)
	);
	const rtRows: BarRow[] = $derived(
		ALL_PROVS.map(([k, label, color]) => ({
			label,
			color,
			val: run.tot[k] || 0,
			sub: run.tod[k] && run.tod[k] !== run.tot[k] ? `(${fmtDur(run.tod[k])})` : '',
			tip: t.tip_total_today({ label, total: fmtDur(run.tot[k] || 0), today: fmtDur(run.tod[k] || 0) })
		})).sort((a, b) => b.val - a.val)
	);
	const modelRows: BarRow[] = $derived(
		Object.entries(sum.byModel)
			.sort((a, b) => (b[1].turns || b[1].out) - (a[1].turns || a[1].out))
			.slice(0, 10)
			.map(([k, v]) => ({ label: k, val: v.turns || v.out, color: v.color || '#4fc1ff', tip: t.tip_turns_out({ label: k, count: String(v.turns), tokens: fmtTok(v.out) }) }))
	);
	const projRows: BarRow[] = $derived(
		Object.entries(sum.byProj)
			.sort((a, b) => b[1].turns - a[1].turns)
			.slice(0, 8)
			.map(([k, v]) => ({ label: k.split('/').slice(-2).join('/'), val: v.turns, color: '#73c991', tip: t.tip_turns_out({ label: k, count: String(v.turns), tokens: fmtTok(v.out) }) }))
	);
	const secRows: BarRow[] = $derived(
		sectionRows(rt?.sections || {}, settings.json('consoleGrpNames', {}), settings.json('consoleLabels', {})).map((s) => ({
			label: s.label,
			color: s.color,
			val: s.tot,
			tip: t.tip_total_today({ label: s.dir, total: fmtDur(s.tot), today: fmtDur(s.tod) })
		}))
	);
	const days = $derived(days14(ps, keys));
	const maxD = $derived(Math.max(1, ...days.map((d) => d.sum)));
	const maxH = $derived(Math.max(1, ...sum.byHour));
	const hcol = $derived(filt === 'all' ? '#4fc1ff' : COLOR[filt]);
	const turnsFmt = (v: number) => t.turns_n({ count: String(v) });
</script>

<svelte:head><title>{t.analytics_title()} – Hearth</title></svelte:head>

<div class="h-full overflow-y-auto bg-background">
	<header class="sticky top-0 z-10 flex flex-wrap items-center gap-2 border-b border-line bg-panel/90 px-5 py-3 backdrop-blur-md">
		<a href="/" class="mr-1 flex items-center gap-0.5 rounded-md border-r border-line-2 py-1 pr-2.5 pl-1 text-[12.5px] text-dim no-underline transition-colors hover:bg-hover-2 hover:text-foreground" title={t.back_to_hearth()}>
			<ChevronLeft class="size-[15px]" />Hearth
		</a>
		<h1 class="my-0 mr-auto ml-1 flex items-center gap-2 text-[15px] font-semibold tracking-tight text-foreground">
			<svg class="size-[18px]" viewBox="0 0 24 24" fill="none" stroke="var(--color-link)" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20h16" /><path d="M7 16v-4" /><path d="M12 16V7" /><path d="M17 16v-7" /></svg>
			{t.analytics_title()}
		</h1>
		<button class="rounded-lg border border-line-2/80 bg-card px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-hover-2" onclick={loadAll}>{t.refresh()}</button>
	</header>

	<main class="mx-auto flex max-w-[1180px] flex-col gap-5 p-5">
		<div class="flex flex-wrap gap-1.5">
			{#each [['all', t.all(), ''], ...PROVS] as [k, l, c] (k)}
				<button
					class="inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors {filt === k ? 'border-link-border bg-link-bg text-foreground' : 'border-line-2/70 bg-card/80 text-dim hover:bg-hover hover:text-foreground'}"
					onclick={() => (filt = k)}
				>
					{#if c}<span class="size-2 rounded-full" style:background={c}></span>{/if}{l}
				</button>
			{/each}
		</div>

		<div class="grid grid-cols-[repeat(auto-fit,minmax(190px,1fr))] gap-3.5">
			{#each kpis as k (k.l)}
				<div class="rounded-xl border border-line-2 bg-card px-4 py-3.5" data-kpi>
					<div class="text-[10.5px] font-semibold tracking-wider text-dim uppercase">{k.l}</div>
					<div class="mt-1.5 font-mono text-2xl font-bold tracking-tight text-foreground tabular-nums">{k.v}</div>
					<div class="mt-1 text-[11px] text-dim-2">{k.s}</div>
				</div>
			{/each}
		</div>

		<div class="grid grid-cols-[repeat(auto-fit,minmax(420px,1fr))] gap-5">
			<Card title={t.turns_per_cli()} note={t.last14_logs()}><Bars rows={turnRows} fmt={turnsFmt} /></Card>
			<Card title={t.ai_running_time()} note={t.days30()}><Bars rows={rtRows} fmt={fmtDur} /></Card>
		</div>

		<div class="grid grid-cols-[repeat(auto-fit,minmax(420px,1fr))] gap-5">
			<Card title={t.activity_per_day()} note={t.turns_14d()}>
				<div class="flex h-[150px] items-end gap-1.5 border-b border-line pt-4">
					{#each days as d (d.k)}
						<div class="flex h-full min-w-0 flex-1 flex-col items-center justify-end" title={d.k + (d.segs.length ? ' — ' + d.segs.map((s) => `${s.pk}: ${s.v}`).join(', ') : ': 0')}>
							<div class="flex min-h-0.5 w-full max-w-[26px] flex-col-reverse overflow-hidden rounded-t-[4px]">
								{#each d.segs as s (s.pk)}
									<div class="w-full" style:height="{Math.max(2, Math.round((s.v / maxD) * 110))}px" style:background={s.c}></div>
								{:else}
									<div class="h-0.5 w-full bg-hover-2"></div>
								{/each}
							</div>
							<div class="mt-1.5 font-mono text-[10px] whitespace-nowrap text-dim-2 tabular-nums">{d.lab}</div>
						</div>
					{/each}
				</div>
			</Card>
			<Card title={t.models()} note={t.last14()}><Bars rows={modelRows} fmt={(v) => '' + v} /></Card>
		</div>

		<div class="grid grid-cols-[repeat(auto-fit,minmax(420px,1fr))] gap-5">
			<Card title={t.top_projects()} note={t.by_turns_14d()}><Bars rows={projRows} fmt={turnsFmt} /></Card>
			<Card title={t.activity_by_hour()} note={t.hours_14d()}>
				<div class="grid h-[90px] grid-cols-24 items-end gap-[3px] border-b border-line pt-2.5">
					{#each sum.byHour as v, h (h)}
						<div
							class="min-h-0.5 rounded-t-[3px]"
							style:height="{Math.max(2, Math.round((v / maxH) * 75))}px"
							style:background={hcol}
							style:opacity={v ? 0.9 : 0.2}
							title={t.hour_tip({ hour: String(h).padStart(2, '0'), count: String(v) })}
						></div>
					{/each}
				</div>
				<div class="mt-1.5 grid grid-cols-24 gap-[3px] text-center font-mono text-[9.5px] text-dim-2 tabular-nums">
					{#each sum.byHour as _, h (h)}<div>{h % 2 === 0 ? String(h).padStart(2, '0') : ''}</div>{/each}
				</div>
			</Card>
		</div>

		<div data-sections><Card title={t.per_section()} note={t.days30()}><Bars rows={secRows} fmt={fmtDur} /></Card></div>
	</main>
</div>
