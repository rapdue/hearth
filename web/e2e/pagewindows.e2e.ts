import { expect, test } from '@playwright/test';
import { saveSettings, tempDir, terminalText, typeInTerminal } from './helpers';

test('a page in its own window: its tabs move there, both windows keep each other’s tabs', async ({ page, context, request }) => {
	const home = tempDir('home'), work = tempDir('work');
	// The key of a section, as the app writes it: folder names ignore case only on Windows and macOS.
	const key = (dir: string) => (process.platform === 'linux' ? dir : dir.toLowerCase());
	await saveSettings(request, {
		'consoleTabs@e2e': null,
		homeDir: home,
		consoleSecs: JSON.stringify([home, work]),
		consolePages: JSON.stringify([{ id: 'main', name: 'Main' }, { id: 'w', name: 'Work' }]),
		consoleSecPage: JSON.stringify({ [key(home)]: 'main', [key(work)]: 'w' })
	});
	const tabTitles = async () => {
		const s = await (await request.get('/api/settings')).json();
		return (JSON.parse(s.settings['consoleTabs@e2e'] || '[]') as { cwd: string }[]).map((t) => (t.cwd === work ? 'work' : 'home')).sort();
	};
	await page.goto('/');
	await expect(page.locator('[data-st]')).toHaveText('TTY active');

	const chip = page.locator('[data-page-id="w"]');
	await chip.hover();
	const [win] = await Promise.all([context.waitForEvent('page'), chip.locator('[data-page-detach]').click()]);
	await expect(win.locator('[data-solo]')).toHaveText('Work');
	await expect(win.locator('.grp')).toHaveCount(1);
	// The main window marks the page as away and hides its section, also under All.
	await expect(chip).toHaveAttribute('title', /own window/);
	await page.locator('[data-page-id="__all__"]').click();
	await expect(page.locator('.grp')).toHaveCount(1);

	// A tab opened in each window at the same moment: both stay.
	const open = async (w: typeof page) => {
		await w.locator('[data-newb]').click();
		await w.locator('[data-sh="pwsh"]').click();
	};
	await Promise.all([open(win), open(page)]);
	await expect.poll(tabTitles, { timeout: 15_000 }).toEqual(['home', 'home', 'work']);
	await page.waitForTimeout(5000);
	expect(await tabTitles()).toEqual(['home', 'home', 'work']);
	await expect(win.locator('[data-id]')).toHaveCount(1);
	await expect(page.locator('[data-id]')).toHaveCount(2);

	await typeInTerminal(win, `node -e "console.log('mark-'+(40+2))"`);
	await expect(terminalText(win)).toContainText('mark-42');

	// A reload keeps it a page window; closing it gives the page back, with the same shell.
	await win.reload();
	await expect(win.locator('[data-solo]')).toHaveText('Work');
	await expect(terminalText(win)).toContainText('mark-42');
	await win.close();
	await expect(page.locator('.grp')).toHaveCount(2);
	await page.locator('[data-page-id="w"]').click();
	await page.locator('[data-id]').click();
	await expect(terminalText(page)).toContainText('mark-42');
});
