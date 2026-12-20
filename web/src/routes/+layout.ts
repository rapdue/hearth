import { settings } from '#lib/settings.svelte.js';

// A single-page app served by Hearth's Node server: no server rendering, no prerendering.
export const ssr = false;
export const prerender = false;

// Settings come from the server's database before anything renders.
export const load = async () => {
	await settings.init();
	return {};
};
