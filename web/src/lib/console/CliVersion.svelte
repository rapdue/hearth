<script lang="ts">
	import { t } from '#lib/i18n.svelte.js';
	import { con } from './store.svelte.js';

	// Version of an installed AI CLI in the settings, with an Update button when a newer version
	// is out (or always, for CLIs whose newest version is not known: their updater checks).
	let { cmd, name, onupdate }: { cmd: string; name: string; onupdate: () => void } = $props();
	const v = $derived(con.cliVersions?.find((c) => c.cmd === cmd));
</script>

{#if !v}
	<span class="text-[11px] text-ok" data-ai={cmd}>{t.installed()}</span>
{:else}
	<span class="flex flex-none items-center gap-1.5 text-[11px]" data-ai={cmd} data-outdated={v.outdated || undefined}>
		{#if !v.outdated}<span class="font-mono text-ok" title={v.latest ? t.up_to_date() : ''}>{v.version || t.installed()}</span>{/if}
		{#if v.outdated || !v.latest}
			<button
				class="h-[22px] rounded-md border px-2 text-[11px] whitespace-nowrap {v.outdated ? 'border-blue bg-blue text-white hover:bg-blue-hover' : 'border-[#3c3c3c] bg-[#2a2a2a] text-[#bbb] hover:bg-[#333]'}"
				title={(v.outdated ? t.installed_version({ version: v.version }) + '\n' : '') + t.update_tip({ cmd: v.update })}
				onclick={() => {
					onupdate();
					con.updateCli(v, name);
				}}
				data-update={cmd}>{v.outdated ? t.update_to({ version: v.latest }) : t.update()}</button
			>
		{/if}
	</span>
{/if}
