<script lang="ts">
	// Text field that replaces a name while it is being renamed: Enter or leaving saves, Esc cancels.
	let { value, onsave, ondone }: { value: string; onsave: (v: string) => void; ondone: () => void } = $props();
	let done = false;
	function finish(save: boolean, v: string) {
		if (done) return;
		done = true;
		if (save) onsave(v.trim());
		ondone();
	}
</script>

<input
	class="w-full rounded-md border border-ring bg-background px-1.5 py-0.5 font-[inherit] text-foreground shadow-sm ring-2 ring-ring/20 outline-none"
	{value}
	{@attach (el) => {
		// After the terminal took the focus back (it does when a tab is selected).
		const f = () => {
			el.focus();
			el.select();
		};
		f();
		requestAnimationFrame(f);
	}}
	onclick={(e) => e.stopPropagation()}
	ondblclick={(e) => e.stopPropagation()}
	onkeydown={(e) => {
		e.stopPropagation();
		if (e.key === 'Enter') {
			e.preventDefault();
			finish(true, e.currentTarget.value);
		} else if (e.key === 'Escape') {
			e.preventDefault();
			finish(false, '');
		}
	}}
	onblur={(e) => finish(true, e.currentTarget.value)}
/>
