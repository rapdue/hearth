import fs from 'node:fs';
import path from 'node:path';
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
	// A click on the tab leads back to its session.
	await page.locator('[data-id] [data-title]').click();
	await expect(page.locator('[data-ask]')).toHaveCount(0);
	await page.locator('[data-asks]').click();
	await expect(page.locator('[data-question] textarea').nth(0)).toHaveValue('4455');
	await page.locator('[data-ask-submit]').click();

	await expect(page.locator('[data-ask]')).toHaveCount(0);
	await expect(page.locator('[data-asks]')).toHaveCount(0);
	await expect(terminalText(page)).toContainText('Answer: 4455');
	await expect(terminalText(page)).toContainText('Answer: hearth');

	// The next questions only say so: their page does not open by itself.
	await typeInTerminal(page, ask);
	await expect(page.locator('[data-asks]')).toHaveText('Questions: 2');
	await expect(page.locator('[data-ask]')).toHaveCount(0);
});

/** Stands in for the resumed CLI: takes a paste as one text, and reports like its hooks do. */
const FAKE_CLI = `process.stdin.setRawMode(true);
let got = '';
process.stdin.on('data', d => { got += d; if (got.endsWith('\\r')) { console.log('got-' + got.replace(/\\r/g, '\\n')); process.exit(); } });
fetch(process.env.HEARTH_HOOK_URL + '?tab=' + process.env.HEARTH_TAB + '&event=Stop', { method: 'POST', headers: { 'x-hearth-token': process.env.HEARTH_HOOK_TOKEN } })
	.then(() => process.stdout.write('\\x1b[?2004hcli-ready'));`;

test('unanswered questions stay with their tab over a restart', async ({ page, request }) => {
	await saveSettings(request, { 'consoleTabs@e2e': null, consoleSecs: null, consolePages: null, consoleSecPage: null, homeDir: tempDir('home') });
	await page.goto('/');
	await expect(page.locator('[data-st]')).toHaveText('TTY active');
	await typeInTerminal(page, ask);
	await page.locator('[data-asks]').click();
	await page.locator('[data-question] textarea').nth(1).fill('hearth');
	await page.locator('[data-ask-back]').click();

	// The process ends, and with it the call that waited for the answers.
	await page.locator('[data-restart]').click();
	await page.locator('[data-restart]').click();
	await expect(page.locator('[data-st]')).toHaveText('TTY active');
	await page.reload();
	await expect(page.locator('[data-asks]')).toHaveText('Questions: 2');
	await page.locator('[data-asks]').click();
	await expect(page.locator('[data-ask-lost]')).toBeVisible();
	await expect(page.locator('[data-question] textarea').nth(1)).toHaveValue('hearth');

	// At the shell prompt the answers would run as commands: not sent.
	await page.locator('[data-ask-submit]').click();
	await expect(page.locator('[data-ask-not-ready]')).toBeVisible();

	await page.locator('[data-ask-back]').click();
	const file = path.join(tempDir('cli'), 'cli.js');
	fs.writeFileSync(file, FAKE_CLI);
	await typeInTerminal(page, `node '${file.replace(/\\/g, '/')}'`);
	await expect(terminalText(page)).toContainText('cli-ready');
	await page.locator('[data-asks]').click();
	await page.locator('[data-ask-submit]').click();
	await expect(page.locator('[data-asks]')).toHaveCount(0);
	await expect(terminalText(page)).toContainText('Answer: hearth');
});
