<script lang="ts">
	import ArrowLeft from '@lucide/svelte/icons/arrow-left';
	import { t } from '#lib/i18n.svelte.js';
	import { con } from './store.svelte.js';
	import type { Tab } from './tab.svelte.js';

	// The open questions of a tab's AI CLI; submitting returns the answers to its session.
	let { tab }: { tab: Tab } = $props();

	const questions = $derived(tab.ask?.questions ?? []);
	const left = $derived(tab.drafts.filter((d) => !d.trim()).length);

	function useAll() {
		questions.forEach((q, i) => {
			if (!tab.drafts[i]?.trim()) use(i);
		});
	}
	// The page closes when the server says the questions are gone.
	let notReady = $state(false);
	const send = (dismiss = false) => (notReady = !tab.answer(dismiss));
	const use = (i: number) => ((tab.drafts[i] = questions[i].recommendation), tab.draftChanged());

	const btn = 'rounded-md border border-line-2 bg-secondary px-3 py-1.5 text-[12.5px] font-medium text-foreground transition-colors hover:bg-hover-2';
</script>

<div class="flex min-h-0 flex-1 flex-col" data-ask>
	<header class="flex flex-none items-center gap-2 border-b border-line px-3 py-1.5">
		<button class="{btn} !px-2 !py-1" onclick={() => con.closeAsk()} data-ask-back><ArrowLeft class="mr-1 inline size-3.5" />{t.questions_back()}</button>
		<span class="truncate text-[12.5px] font-medium text-foreground">{t.questions_title({ name: tab.title })}</span>
	</header>
	<div class="min-h-0 flex-1 overflow-y-auto">
		<form class="flex w-full flex-col gap-4 p-4" onsubmit={(e) => (e.preventDefault(), send())}>
			{#each questions as q, i (i)}
				<section class="rounded-xl border border-line-2 bg-panel p-4" data-question>
					<h2 class="text-[13.5px] font-semibold text-foreground">{i + 1}. {q.title}</h2>
					{#if q.body}<p class="mt-1.5 text-[12.5px] leading-relaxed whitespace-pre-wrap text-dim">{q.body}</p>{/if}
					{#if q.recommendation}
						<div class="mt-2.5 rounded-lg border border-link-border bg-link-bg px-3 py-2 text-[12.5px]">
							<span class="font-semibold text-link">{t.question_recommendation()}:</span>
							<span class="whitespace-pre-wrap text-foreground">{q.recommendation}</span>
							<button type="button" class="mt-1.5 block text-[12px] font-medium text-link hover:underline" onclick={() => use(i)} data-use>{t.question_use()}</button>
						</div>
					{/if}
					<textarea
						class="mt-2.5 field-sizing-content min-h-16 w-full rounded-lg border border-line-2/80 bg-field px-3 py-2 text-[12.5px] text-foreground outline-none focus:border-ring focus:ring-2 focus:ring-ring/20"
						placeholder={t.question_answer()}
						aria-label="{t.question_answer()}: {q.title}"
						bind:value={tab.drafts[i]}
						oninput={() => tab.draftChanged()}
					></textarea>
				</section>
			{/each}
			{#if tab.askLost}<p class="text-[12px] text-dim" data-ask-lost>{t.questions_lost()}</p>{/if}
			{#if notReady}<p class="text-[12px] text-err" data-ask-not-ready>{t.questions_not_ready()}</p>{/if}
			<div class="flex flex-wrap items-center gap-2">
				<button type="submit" class="{btn} !border-blue !bg-blue !text-white hover:!bg-blue-hover" data-ask-submit>{t.questions_submit()}</button>
				{#if questions.some((q) => q.recommendation)}<button type="button" class={btn} onclick={useAll} data-use-all>{t.questions_use_all()}</button>{/if}
				{#if left}<span class="text-[12px] text-dim">{t.questions_open_hint({ count: String(left) })}</span>{/if}
				<button type="button" class="{btn} ml-auto" onclick={() => send(true)} data-ask-dismiss>{t.questions_dismiss()}</button>
			</div>
		</form>
	</div>
</div>
