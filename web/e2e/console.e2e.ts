import { expect, test } from '@playwright/test';
import { saveSettings, tempDir, terminalText, typeInTerminal } from './helpers';

test.beforeEach(async ({ request }) => {
	// Every test starts with no tabs and its own default folder.
	await saveSettings(request, { 'consoleTabs@e2e': null, consoleSecs: null, consoleLabels: null, consoleGrpNames: null, secSort: null, lang: null, homeDir: tempDir('home') });
});

test('a terminal runs commands and survives a reload', async ({ page }) => {
	await page.goto('/');
	await expect(page.locator('[data-st]')).toHaveText('TTY active');
	await typeInTerminal(page, 'echo hello-e2e');
	await expect(terminalText(page)).toContainText('hello-e2e');

	await page.reload();
	await expect(page.locator('[data-id]')).toHaveCount(1);
	await expect(terminalText(page)).toContainText('hello-e2e');
});

test('sections: add by path, rename, label, filter', async ({ page }) => {
	const dir = tempDir('sec');
	await page.goto('/');
	await page.locator('[data-q]').fill(dir);
	await page.locator('[data-addsec]').click();
	const grp = page.locator('.grp').nth(1);
	await expect(page.locator('.grp')).toHaveCount(2);

	await grp.locator('[data-ren-grp]').click();
	await page.keyboard.insertText('Project');
	await page.keyboard.press('Enter');
	await expect(grp.locator('[data-gt]')).toHaveText('Project');

	await grp.locator('[data-lab-edit]').click();
	await page.locator('[data-label-input]').fill('work');
	await page.keyboard.press('Enter');
	await grp.locator('[data-lab]').click();
	await expect(page.locator('[data-q]')).toHaveValue('work');
	await expect(page.locator('.grp')).toHaveCount(1);

	// Names and labels are shared through the server: still there after a reload.
	await page.reload();
	await expect(page.locator('.grp [data-gt]', { hasText: 'Project' })).toBeVisible();
});

test('settings are saved and the language switches', async ({ page }) => {
	await page.goto('/settings');
	await page.locator('[data-lang-sel]').selectOption('de');
	await expect(page.locator('[data-page=settings]')).toContainText('Einstellungen');
	await page.reload();
	await expect(page.locator('[data-page=settings]')).toContainText('Einstellungen');
	// Esc in the page goes back to the tabs (the terminal keeps Esc for itself).
	await page.locator('[data-lang-sel]').focus();
	await page.keyboard.press('Escape');
	await expect(page).toHaveURL(/\/$/);
});

test('folders, history and file view open in the sidebar', async ({ page }) => {
	await page.goto('/');
	await page.locator('[data-nav=folders]').click();
	await expect(page).toHaveURL(/\/folders$/);
	await page.locator('[data-back]').click();
	await page.locator('[data-nav=history]').click();
	await expect(page).toHaveURL(/\/history$/);
	await page.locator('[data-back]').click();
	await page.locator('[data-files]').first().click();
	await expect(page.locator('[data-filesview]')).toBeVisible();
});
