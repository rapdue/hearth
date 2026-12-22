import { expect, test, type Page } from '@playwright/test';
import { saveSettings, tempDir, terminalText, typeInTerminal } from './helpers';

/** The width the program in the active terminal sees. */
async function ptyCols(page: Page, mark: string) {
	await expect(page.locator('[data-st]')).toHaveText('TTY active');
	await page.waitForTimeout(3000);
	await typeInTerminal(page, `node -e "console.log('${mark}='+process.stdout.columns+';')"`);
	const re = new RegExp(`${mark}=(\\d+);`);
	await expect(terminalText(page)).toContainText(re);
	return Number(re.exec(await terminalText(page).innerText())![1]);
}

test('a console opened while no terminal is shown gets the full width', async ({ page, request }) => {
	await saveSettings(request, { 'consoleTabs@e2e': null, consoleSecs: null, homeDir: tempDir('home') });
	await page.goto('/');
	const full = await ptyCols(page, 'first');
	expect(full).toBeGreaterThan(100);

	await page.locator('[data-close]').click({ force: true });
	await expect(page.locator('[data-empty]')).toBeVisible();
	await page.locator('[data-newb]').click();
	await page.locator('[data-menu="new"] [data-sh]').first().click();
	expect(await ptyCols(page, 'second')).toBe(full);
});
