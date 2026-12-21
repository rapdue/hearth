import { expect, test } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { demoRepo, saveSettings, tempDir } from './helpers';

test.beforeEach(async ({ request }) => {
	await saveSettings(request, { 'consoleTabs@e2e': null, consoleSecs: null, homeDir: tempDir('home') });
});

test('git view: diff, stage, commit and auto-refresh', async ({ page }) => {
	const { dir, git } = demoRepo();
	await page.goto('/?git=' + encodeURIComponent(dir));
	const file = page.locator('[data-zone=u] [data-file="README.md"]');
	await expect(file).toBeVisible();
	await expect(page.locator('[data-detail]')).toContainText('second');

	await file.hover();
	await file.getByRole('button', { name: '+' }).click();
	await expect(page.locator('[data-zone=s] [data-file="README.md"]')).toBeVisible();

	await page.locator('[data-changes] > button', { hasText: /commit/i }).click();
	await page.locator('[data-changes] textarea').fill('Second commit');
	await page.locator('[data-commit]').click();
	await expect(page.locator('[data-graph] [data-h]').first()).toContainText('Second commit');

	// A change made outside Hearth shows up by itself.
	fs.writeFileSync(path.join(dir, 'new.txt'), 'x\n');
	await expect(page.locator('[data-zone=u] [data-file="new.txt"]')).toBeVisible({ timeout: 10_000 });
	git('status');
});

test('/git?repo= opens the git view in the console', async ({ page }) => {
	const { dir } = demoRepo();
	await page.goto('/git?repo=' + encodeURIComponent(dir));
	await expect(page).toHaveURL(/\/\?git=/);
	await expect(page.locator('[data-main=git]')).toBeVisible();
});
