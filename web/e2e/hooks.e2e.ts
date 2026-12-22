import { expect, test } from '@playwright/test';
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

/** A hook event that names the CLI's working folder. */
const reportFolder = (cwd: string) =>
	`node -e "fetch(process.env.HEARTH_HOOK_URL+'?tab='+process.env.HEARTH_TAB+'&event=userPromptSubmitted',{method:'POST',headers:{'x-hearth-token':process.env.HEARTH_HOOK_TOKEN},body:JSON.stringify({cwd:'${cwd.replace(/\\/g, '/')}'})}).then(r=>console.log('sent-'+r.status))"`;

test('auto move: off by default; on, the tab follows the folder of its AI CLI', async ({ page, request }) => {
	const home = tempDir('home');
	const repo = demoRepo().dir;
	await saveSettings(request, { 'consoleTabs@e2e': null, consoleSecs: null, consolePages: null, consoleSecPage: null, autoMove: null, homeDir: home });
	await page.goto('/');
	await expect(page.locator('[data-st]')).toHaveText('TTY active');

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

	// Switched off again: the tab is shown where it was started.
	await saveSettings(request, { autoMove: '0' });
	await page.reload();
	await expect(page.locator('.grp').nth(0).locator('[data-id]')).toHaveCount(1);
});
