import { defineConfig } from '@playwright/test';
import os from 'node:os';
import path from 'node:path';

// End-to-end tests run the real Hearth server (../server.js) on the built UI (npm run build first),
// on its own port and with its own data folder, so they never touch a running Hearth.
const PORT = Number(process.env.E2E_PORT) || 4469;
export const DATA = path.join(os.tmpdir(), `hearth-e2e-${process.pid}`);

export default defineConfig({
	testMatch: '**/*.e2e.ts',
	workers: 1,
	reporter: 'list',
	timeout: 60_000,
	use: { baseURL: `http://localhost:${PORT}`, viewport: { width: 1300, height: 760 }, trace: 'off', video: 'off', screenshot: 'off',
		// Locally the installed Chrome; CI installs Playwright's Chromium.
		channel: process.env.CI ? undefined : 'chrome'
	},
	webServer: {
		command: 'node server.js',
		cwd: '..',
		url: `http://localhost:${PORT}/api/settings`,
		reuseExistingServer: false,
		env: { PORT: String(PORT), HEARTH_ID: 'e2e', HEARTH_DATA: DATA,
			// Answering the question about hooks must not write into the real configuration of the CLIs.
			CLAUDE_CONFIG_DIR: path.join(DATA, 'claude'), CODEX_HOME: path.join(DATA, 'codex'), COPILOT_HOME: path.join(DATA, 'copilot') }
	}
});
