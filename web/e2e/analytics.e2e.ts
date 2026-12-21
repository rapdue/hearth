import { expect, test } from '@playwright/test';

test('analytics page loads', async ({ page }) => {
	await page.goto('/analytics');
	await expect(page).toHaveTitle(/Hearth/);
	await expect(page.locator('[data-kpi]').first()).toBeVisible();
});
