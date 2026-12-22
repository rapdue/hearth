import { expect, test } from '@playwright/test';
import { saveSettings, tempDir, terminalText, typeInTerminal } from './helpers';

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
