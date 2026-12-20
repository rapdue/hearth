import { paraglideVitePlugin } from '@inlang/paraglide-js';
import { defineConfig } from 'vitest/config';
import { playwright } from '@vitest/browser-playwright';
import tailwindcss from '@tailwindcss/vite';
import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';

// `npm run dev` serves the UI with hot reload and passes the API and the terminals on to a running
// Hearth server: HEARTH_DEV_SERVER (default http://localhost:4467, e.g. `PORT=4467 npm start`).
const target = process.env.HEARTH_DEV_SERVER || 'http://localhost:4467';
// Extra host names the dev server answers to, as for the Hearth server (HEARTH_HOSTS, comma list).
const hosts = (process.env.HEARTH_HOSTS || '').split(',').map((h) => h.trim()).filter(Boolean);

export default defineConfig({
	plugins: [
		tailwindcss(),
		sveltekit({
			compilerOptions: {
				// Force runes mode for the project, except for libraries. Can be removed in svelte 6.
				runes: ({ filename }) =>
					filename.split(/[/\\]/).includes('node_modules') ? undefined : true
			},
			adapter: adapter({ fallback: 'index.html' })
		}),
		paraglideVitePlugin({
			project: './project.inlang',
			outdir: './src/lib/paraglide',
			// The language is a Hearth setting, not part of the URL.
			strategy: ['globalVariable', 'baseLocale'],
			emitTsDeclarations: true
		})
	],
	server: {
		allowedHosts: hosts,
		proxy: {
			'/api': { target },
			'/ws': { target, ws: true }
		}
	},
	test: {
		expect: { requireAssertions: true },
		projects: [
			{
				extends: './vite.config.ts',
				test: {
					name: 'client',
					browser: {
						enabled: true,
						provider: playwright(),
						instances: [{ browser: 'chromium', headless: true }]
					},
					include: ['src/**/*.svelte.{test,spec}.{js,ts}']
				}
			},
			{
				extends: './vite.config.ts',
				test: {
					name: 'server',
					environment: 'node',
					include: ['src/**/*.{test,spec}.{js,ts}'],
					exclude: ['src/**/*.svelte.{test,spec}.{js,ts}']
				}
			}
		]
	}
});
