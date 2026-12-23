import { expect, test } from '@playwright/test';
import { saveSettings, tempDir, terminalText, typeInTerminal } from './helpers';

/** What the CLI's MCP client does, typed into the terminal: asks, and prints the result. */
const ask = `node -e "const e=process.env;fetch(e.HEARTH_MCP_URL,{method:'POST',headers:{'x-hearth-token':e.HEARTH_HOOK_TOKEN,'x-hearth-tab':e.HEARTH_TAB},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'ask_user',arguments:{questions:[{title:'Which port?',recommendation:'4455'},{title:'Which name?'}]}}})}).then(r=>r.text()).then(t=>console.log(JSON.parse(t.split('data: ')[1]).result.content[0].text))"`;

test('questions of an AI CLI are answered on their page', async ({ page, request }) => {
	await saveSettings(request, { 'consoleTabs@e2e': null, consoleSecs: null, consolePages: null, consoleSecPage: null, homeDir: tempDir('home') });
	await page.goto('/');
	await expect(page.locator('[data-st]')).toHaveText('TTY active');
	await typeInTerminal(page, ask);
	await expect(page.locator('[data-asks]')).toHaveText('Questions: 2');

	// Still there after a reload.
	await page.reload();
	await page.locator('[data-asks]').click();
	await expect(page.locator('[data-question]')).toHaveCount(2);
	await page.locator('[data-use]').click();
	await page.locator('[data-question] textarea').nth(1).fill('hearth');
	if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
	// Back and forth keeps what was typed.
	await page.locator('[data-ask-back]').click();
	await page.locator('[data-ask-open]').click();
	await expect(page.locator('[data-question] textarea').nth(0)).toHaveValue('4455');
	await page.locator('[data-ask-submit]').click();

	await expect(page.locator('[data-ask]')).toHaveCount(0);
	await expect(page.locator('[data-asks]')).toHaveCount(0);
	await expect(terminalText(page)).toContainText('Answer: 4455');
	await expect(terminalText(page)).toContainText('Answer: hearth');
});
