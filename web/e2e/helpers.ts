import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { APIRequestContext, Page } from '@playwright/test';

/** A new empty folder for one test. */
export const tempDir = (name: string) => fs.mkdtempSync(path.join(os.tmpdir(), `hearth-e2e-${name}-`));

/** A git repo with one commit and one changed file. */
export function demoRepo() {
	const dir = tempDir('repo');
	const git = (...a: string[]) => execFileSync('git', a, { cwd: dir, stdio: 'pipe' });
	git('init', '-q', '-b', 'main');
	git('config', 'user.name', 'E2E');
	git('config', 'user.email', 'e2e@example.invalid');
	fs.writeFileSync(path.join(dir, 'README.md'), '# demo\n\nfirst\n');
	git('add', '-A');
	git('commit', '-q', '-m', 'First commit');
	fs.writeFileSync(path.join(dir, 'README.md'), '# demo\n\nsecond\n');
	return { dir, git };
}

/** Saves settings on the server, as another window would. */
export const saveSettings = (request: APIRequestContext, set: Record<string, string | null>) =>
	request.post('/api/savesettings', { headers: { 'x-gv': '1' }, data: { set } });

/** Types a command into the active terminal. */
export async function typeInTerminal(page: Page, text: string) {
	await page.locator('.pane.act textarea').focus();
	await page.keyboard.insertText(text);
	await page.keyboard.press('Enter');
}

/** Text shown by the active terminal. */
export const terminalText = (page: Page) => page.locator('.pane.act .xterm-rows');
