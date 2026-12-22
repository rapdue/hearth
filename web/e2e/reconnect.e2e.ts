import { expect, test, type WebSocketRoute } from '@playwright/test';
import { saveSettings, tempDir, terminalText, typeInTerminal } from './helpers';

test('a dropped connection comes back by itself, with the same shell', async ({ page, request }) => {
	await saveSettings(request, { 'consoleTabs@e2e': null, consoleSecs: null, homeDir: tempDir('home') });
	const sockets: WebSocketRoute[] = [];
	await page.routeWebSocket(/\/ws\/pty/, (ws) => {
		ws.connectToServer();
		sockets.push(ws);
	});
	await page.goto('/');
	const status = page.locator('[data-st]');
	await expect(status).toHaveText('TTY active');
	await page.waitForTimeout(3000);
	await typeInTerminal(page, `node -e "console.log('mark-'+(40+2))"`);
	await expect(terminalText(page)).toContainText('mark-42');

	await sockets.at(-1)!.close();
	await expect(status).not.toHaveText('TTY active');
	await expect(page.locator('[data-restart]')).toHaveText('Reconnect');
	await expect(status).toHaveText('TTY active');
	// The scrollback is replayed once, not appended to what was there.
	await expect(terminalText(page)).toContainText('mark-42');
	await page.waitForTimeout(1000);
	expect((await terminalText(page).innerText()).split('mark-42').length - 1).toBe(1);
});

test('restart asks first while something runs', async ({ page, request }) => {
	await saveSettings(request, { 'consoleTabs@e2e': null, consoleSecs: null, homeDir: tempDir('home') });
	await page.goto('/');
	await expect(page.locator('[data-st]')).toHaveText('TTY active');
	await page.waitForTimeout(3000);
	await typeInTerminal(page, `node -e "setInterval(()=>console.log('still-running'),300)"`);
	await expect(terminalText(page)).toContainText('still-running');
	const restart = page.locator('[data-restart]');
	await restart.click();
	await expect(restart).toHaveText('Really restart?');
	await expect(terminalText(page)).toContainText('still-running');
	await restart.click();
	await expect(terminalText(page)).not.toContainText('still-running');
});
