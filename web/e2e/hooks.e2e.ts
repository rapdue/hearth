import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { demoRepo, saveSettings, tempDir, terminalText, typeInTerminal } from './helpers';

/** What a hook script does, typed into the terminal: reports an event of this tab. */
const report = (event: string) =>
	`node -e "fetch(process.env.HEARTH_HOOK_URL+'?tab='+process.env.HEARTH_TAB+'&event=${event}',{method:'POST',headers:{'x-hearth-token':process.env.HEARTH_HOOK_TOKEN}}).then(r=>console.log('sent-'+r.status))"`;

test('an event reported by a hook sets the state of its tab', async ({ page, request }) => {
	await saveSettings(request, { 'consoleTabs@e2e': null, consoleSecs: null, homeDir: tempDir('home') });
	await page.goto('/');
	await expect(page.locator('[data-st]')).toHaveText('TTY active');
	const title = page.locator('[data-id] [data-title]');
	// Longer than the output heuristic would keep the tab busy.
	await page.waitForTimeout(3000);

	await typeInTerminal(page, report('UserPromptSubmit'));
	await expect(terminalText(page)).toContainText('sent-200');
	await page.waitForTimeout(3000);
	await expect(title).toHaveClass(/text-warn-text/);

	await typeInTerminal(page, report('Stop'));
	await expect(title).not.toHaveClass(/text-warn-text/);

	// Without the token nothing is accepted.
	expect((await request.post('/api/agentstate?tab=x&event=Stop')).status()).toBe(403);
});

/**
 * Stands in for an AI CLI: stays running, so the shell shows no prompt, and reports each typed folder
 * as its working folder. 'die' ends the shell with it.
 */
const FAKE_CLI = `require('readline').createInterface({ input: process.stdin }).on('line', l => {
	if (l === 'die') return process.kill(process.ppid, 'SIGKILL'); // an interactive bash ignores SIGTERM
	fetch(process.env.HEARTH_HOOK_URL + '?tab=' + process.env.HEARTH_TAB + '&event=userPromptSubmitted',
		{ method: 'POST', headers: { 'x-hearth-token': process.env.HEARTH_HOOK_TOKEN }, body: JSON.stringify({ cwd: l }) })
		.then(r => console.log('sent-' + r.status));
});
console.log('cli-ready');`;
async function startFakeCli(page: Page) {
	const file = path.join(tempDir('cli'), 'cli.js');
	fs.writeFileSync(file, FAKE_CLI);
	await typeInTerminal(page, `node '${file.replace(/\\/g, '/')}'`);
	await expect(terminalText(page)).toContainText('cli-ready');
}
const reportFolder = (cwd: string) => cwd.replace(/\\/g, '/');

test('auto move: off by default; on, the tab follows the folder of its AI CLI', async ({ page, request }) => {
	const home = tempDir('home');
	const repo = demoRepo().dir;
	await saveSettings(request, { 'consoleTabs@e2e': null, consoleSecs: null, consoleSecAuto: null, consolePages: null, consoleSecPage: null, autoMove: null, homeDir: home });
	await page.goto('/');
	await expect(page.locator('[data-st]')).toHaveText('TTY active');
	await startFakeCli(page);

	await typeInTerminal(page, reportFolder(repo));
	await expect(terminalText(page)).toContainText('sent-200');
	await expect(page.locator('.grp')).toHaveCount(1);

	await saveSettings(request, { agentHooks: '0', autoMove: '1' });
	await page.reload();
	await expect(page.locator('[data-st]')).toHaveText('TTY active');
	await typeInTerminal(page, reportFolder(repo));
	// A section for the repository, with the tab in it; the start section stays.
	await expect(page.locator('.grp')).toHaveCount(2);
	await expect(page.locator('.grp').nth(1).locator('[data-id]')).toHaveCount(1);
	await page.reload();
	await expect(page.locator('.grp').nth(1).locator('[data-id]')).toHaveCount(1);

	// The CLI goes back: the tab returns, and the section opened for it closes.
	await expect(page.locator('[data-st]')).toHaveText('TTY active');
	await typeInTerminal(page, reportFolder(home));
	await expect(page.locator('.grp')).toHaveCount(1);
	await expect(page.locator('.grp [data-id]')).toHaveCount(1);
	await typeInTerminal(page, reportFolder(repo));
	await expect(page.locator('.grp')).toHaveCount(2);

	// Switched off again: the tab is shown where it was started.
	await saveSettings(request, { autoMove: '0' });
	await page.reload();
	await expect(page.locator('.grp').nth(0).locator('[data-id]')).toHaveCount(1);
});

test('auto move: a newly started process is back in the folder of its tab', async ({ page, request }) => {
	const home = tempDir('home');
	const repo = demoRepo().dir;
	await saveSettings(request, { 'consoleTabs@e2e': null, consoleSecs: null, consoleSecAuto: null, consolePages: null, consoleSecPage: null, agentHooks: '0', autoMove: '1', homeDir: home });
	await page.goto('/');
	await expect(page.locator('[data-st]')).toHaveText('TTY active');
	await startFakeCli(page);
	await typeInTerminal(page, reportFolder(repo));
	await expect(page.locator('.grp')).toHaveCount(2);

	// The process ends; the next one starts where the tab was started, as after a server restart.
	await typeInTerminal(page, 'die');
	await expect(terminalText(page)).toContainText('Process exited');
	await page.reload();
	await expect(page.locator('[data-st]')).toHaveText('TTY active');
	await expect(page.locator('.grp')).toHaveCount(1);
	await expect(page.locator('.grp [data-id]')).toHaveCount(1);
});

test('auto move: a cd in the shell moves the tab', async ({ page, request }) => {
	const home = fs.realpathSync.native(tempDir('home'));
	const repo = demoRepo().dir.replace(/\\/g, '/');
	await saveSettings(request, { 'consoleTabs@e2e': null, consoleSecs: null, consoleSecAuto: null, consolePages: null, consoleSecPage: null, agentHooks: '0', autoMove: '1', homeDir: home });
	await page.goto('/');
	await expect(page.locator('[data-st]')).toHaveText('TTY active');
	await typeInTerminal(page, `cd '${repo}'`);
	await expect(page.locator('.grp')).toHaveCount(2);
	await expect(page.locator('.grp').nth(1).locator('[data-id]')).toHaveCount(1);
	await typeInTerminal(page, `cd '${home.replace(/\\/g, '/')}'`);
	await expect(page.locator('.grp')).toHaveCount(1);
	await expect(page.locator('.grp [data-id]')).toHaveCount(1);
});

test('a tab that finishes in the background is counted in the title until looked at', async ({ page, request }) => {
	await saveSettings(request, { 'consoleTabs@e2e': null, consoleSecs: null, consolePages: null, consoleSecPage: null, homeDir: tempDir('home') });
	await page.goto('/');
	await expect(page.locator('[data-st]')).toHaveText('TTY active');
	await expect(page).toHaveTitle('Hearth');
	// As with the window in the background.
	await page.evaluate(() => (document.hasFocus = () => false));
	await typeInTerminal(page, report('Stop'));
	await expect(page).toHaveTitle('(1) Hearth');
	await page.evaluate(() => window.dispatchEvent(new Event('focus')));
	await expect(page).toHaveTitle('Hearth');
});

test('a section without tabs closes when its folder is deleted', async ({ page, request }) => {
	const home = tempDir('home'), kept = tempDir('kept'), gone = tempDir('gone');
	await saveSettings(request, { 'consoleTabs@e2e': null, consoleSecs: JSON.stringify([kept, gone]), consoleSecAuto: null, consolePages: null, consoleSecPage: null, homeDir: home });
	fs.rmdirSync(gone);
	await page.goto('/');
	await expect(page.locator('.grp [data-files]')).toHaveText([kept, home]);
});

test('opening an AI CLI for the first time asks about its hooks, once', async ({ page, request }) => {
	await saveSettings(request, { 'consoleTabs@e2e': null, consoleSecs: null, consolePages: null, consoleSecPage: null, agentHooks: null, agentHooksCli: null, autoMove: null, homeDir: tempDir('home') });
	// Offered also where Claude Code is not installed.
	await page.route('**/api/shells*', (route) => route.fulfill({ json: [{ id: 'claude', name: 'Claude Code', icon: '✦' }] }));
	await page.goto('/');
	await expect(page.locator('[data-st]')).toHaveText('TTY active');
	const ask = page.locator('[data-hooks-ask]');
	const openClaude = async () => {
		await page.locator('[data-newb]').click();
		await page.locator('[data-sh="claude"]').click();
	};

	await openClaude();
	await expect(ask).toHaveAttribute('data-hooks-ask', 'claude');
	await page.locator('[data-hooks="no"]').click();
	await expect(ask).toHaveCount(0);
	await expect(page.locator('[data-st]')).toHaveText('TTY active');

	// Reloaded: the + menu does not open a second time otherwise.
	await page.reload();
	await expect(page.locator('[data-st]')).toHaveText('TTY active');
	await openClaude();
	await expect(page.locator('[data-id]')).toHaveCount(3);
	await expect(ask).toHaveCount(0);
});
