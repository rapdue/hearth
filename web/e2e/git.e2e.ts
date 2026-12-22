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

test('git view: a repository inside the repository shows a note, not an error', async ({ page }) => {
	const { dir, git } = demoRepo();
	git('init', '-q', path.join(dir, 'nested'));
	fs.writeFileSync(path.join(dir, 'nested', 'a.txt'), 'x\n');
	await page.goto('/?git=' + encodeURIComponent(dir));
	await page.locator('[data-zone=u] [data-file="nested/"]').click();
	await expect(page.locator('[data-detail]')).toContainText('folder with its own git repository');
});

test('/git?repo= opens the git view in the console', async ({ page }) => {
	const { dir } = demoRepo();
	await page.goto('/git?repo=' + encodeURIComponent(dir));
	await expect(page).toHaveURL(/\/\?git=/);
	await expect(page.locator('[data-main=git]')).toBeVisible();
});

test('folders view: green only once a commit made elsewhere is committed and pushed', async ({ page }) => {
	const { dir, git } = demoRepo();
	const remote = tempDir('remote');
	git('init', '-q', '--bare', remote);
	git('remote', 'add', 'origin', remote);
	git('push', '-q', '-u', 'origin', 'main');
	await page.goto('/folders');
	const input = page.locator('[data-page=folders] input');
	await input.fill(path.dirname(dir));
	await input.press('Enter');
	const row = page.locator(`[data-page=folders] [data-path$="${path.basename(dir)}"]`);
	await expect(row).toHaveClass(/text-repo/);

	git('commit', '-q', '-am', 'Second commit');
	await expect(row).toContainText('↑1', { timeout: 15_000 });
	await expect(row).toHaveClass(/text-repo/);

	git('push', '-q');
	await expect(row).toHaveClass(/text-ok/, { timeout: 15_000 });
});

test('a repo clicked in the folders view opens the git view without adding a section', async ({ page }) => {
	const { dir } = demoRepo();
	await page.goto('/folders');
	const input = page.locator('[data-page=folders] input');
	await input.fill(path.dirname(dir));
	await input.press('Enter');
	await expect(page.locator('[data-page=folders] [data-repo]')).not.toHaveCount(0);
	const sections = await page.locator('.grp').count();
	await page.locator(`[data-page=folders] [data-path$="${path.basename(dir)}"]`).click();
	await expect(page.locator('[data-main=git]')).toBeVisible();
	await expect(page.locator('.grp')).toHaveCount(sections);
});
