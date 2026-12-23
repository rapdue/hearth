import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { saveSettings, tempDir, terminalText, typeInTerminal } from './helpers';

test.beforeEach(async ({ request }) => {
	// Every test starts with no tabs and its own default folder.
	await saveSettings(request, { 'consoleTabs@e2e': null, consoleSecs: null, consoleLabels: null, consoleGrpNames: null, secSort: null, lang: null, consolePages: null, consoleSecPage: null, cloneCard: null, homeDir: tempDir('home') });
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

test('Shift+Enter negotiates Kitty keyboard protocol and survives reload without stale query replies', async ({ page }) => {
	const dir = tempDir('kitty');
	const probe = path.join(dir, 'probe.cjs');
	fs.writeFileSync(
		probe,
		`process.stdin.setRawMode(true);
let got = '';
let step = 0;
process.stdin.on('data', (d) => {
  const s = d.toString();
  got += s;
  if (step === 0 && got.includes('\\x1b[?0u')) {
    process.stdout.write('KITTY_OK\\r\\n');
    got = '';
    step = 1;
    process.stdout.write('\\x1b[>1u');
  } else if (step === 1 && s.includes('q')) {
    process.stdout.write('\\x1b[<uDONE:' + Buffer.from(got).toString('hex') + '\\r\\n');
    process.exit(0);
  }
});
process.stdout.write('\\x1b[?u');
`
	);

	await page.goto('/');
	await expect(page.locator('[data-st]')).toHaveText('TTY active');
	await typeInTerminal(page, `node "${probe}"`);
	await expect(terminalText(page)).toContainText('KITTY_OK');

	await page.locator('.pane.act textarea').focus();
	await page.keyboard.press('Shift+Enter');
	await page.reload();
	await expect(page.locator('[data-st]')).toHaveText('TTY active');
	await expect(terminalText(page)).toContainText('KITTY_OK');

	await page.locator('.pane.act textarea').focus();
	await page.keyboard.press('Shift+Enter');
	await page.keyboard.type('q');
	// Two Shift+Enter presses (\x1b[13;2u = 1b5b31333b3275) + 'q' (71), no stray \r or replayed \x1b[?0u.
	const expected = Buffer.from('\x1b[13;2u\x1b[13;2uq').toString('hex');
	await expect(terminalText(page)).toContainText(`DONE:${expected}`);
});

test('Shift+Enter inserts a newline in PowerShell on Windows', async ({ page }) => {
	test.skip(process.platform !== 'win32');
	await page.goto('/');
	await expect(page.locator('[data-st]')).toHaveText('TTY active');
	await expect(terminalText(page)).toContainText('PS ');
	await page.locator('.pane.act textarea').focus();
	await page.keyboard.insertText('echo line1;');
	await page.keyboard.press('Shift+Enter');
	await expect(terminalText(page)).toContainText('>>');
	await page.keyboard.insertText('echo line2');
	await page.keyboard.press('Enter');
	await expect(terminalText(page)).toContainText('line1');
	await expect(terminalText(page)).toContainText('line2');
});

test('sections: add by path, rename, colour, filter', async ({ page }) => {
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

	// A colour tints the section; there is no label badge.
	await grp.locator('[data-color-edit]').click();
	await page.locator('[data-menu=color] [data-color="#c586c0"]').click();
	await expect(grp).toHaveClass(/\blab\b/);
	await expect(grp.locator('[data-lab]')).toHaveCount(0);

	// The search filters the sections of the open page.
	await page.locator('[data-q]').fill('hearth-e2e-sec');
	await expect(page.locator('.grp')).toHaveCount(1);
	await page.locator('[data-q]').fill('');

	// Names and colours are shared through the server: still there after a reload.
	await page.reload();
	await expect(page.locator('.grp [data-gt]', { hasText: 'Project' })).toBeVisible();
	await expect(page.locator('.grp.lab')).toHaveCount(1);
});

test('settings are saved and the language switches', async ({ page }) => {
	await page.goto('/settings');
	await page.locator('[data-lang-sel]').selectOption('de');
	await expect(page.locator('[data-page=settings]')).toContainText('Einstellungen');
	await page.reload();
	await expect(page.locator('[data-page=settings]')).toContainText('Einstellungen');
	// Esc in the page goes back to the tabs (the terminal keeps Esc for itself).
	// (retried: right after the reload the page may not handle keys yet)
	await expect(async () => {
		await page.locator('[data-lang-sel]').focus();
		await page.keyboard.press('Escape');
		await expect(page).toHaveURL(/\/$/, { timeout: 1000 });
	}).toPass();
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

test('pages: each shows its own sections; All, search, move and delete', async ({ page }) => {
	const dir = tempDir('priv');
	await page.goto('/');
	await expect(page.locator('.grp')).toHaveCount(1);
	const chips = page.locator('[data-page-id]');
	await expect(chips).toHaveCount(2); // All + Main

	// A new page starts empty and is renamed right away.
	await page.locator('[data-page-add]').click();
	await page.keyboard.insertText('Private');
	await page.keyboard.press('Enter');
	await expect(chips).toHaveCount(3);
	await expect(page.locator('[data-page-id][data-on]')).toHaveText('Private');
	await expect(page.locator('.grp')).toHaveCount(0);

	// A section added here belongs to this page.
	await page.locator('[data-q]').fill(dir);
	await page.locator('[data-addsec]').click();
	await expect(page.locator('.grp')).toHaveCount(1);
	await page.locator('[data-q]').press('Control+PageUp');
	await expect(page.locator('.grp')).toHaveCount(1);
	await expect(page.locator('.grp [data-on-page]')).toHaveCount(0);

	// The search covers the open page only; All shows and searches every page.
	await page.locator('[data-q]').fill('hearth-e2e-priv');
	await expect(page.locator('.grp')).toHaveCount(0);
	await chips.first().click();
	await expect(page.locator('.grp')).toHaveCount(1);
	await expect(page.locator('.grp [data-on-page]')).toHaveText('Private');
	await page.locator('[data-q]').fill('');
	await expect(page.locator('.grp')).toHaveCount(2);
	await chips.nth(1).click();

	// Drag the first page's section onto "Private".
	await page.locator('.grp .gh').first().dragTo(chips.nth(2));
	await expect(page.locator('.grp')).toHaveCount(0);
	await page.keyboard.press('Control+PageDown');
	await expect(page.locator('.grp')).toHaveCount(2);

	// Pages are shared: still there after a reload. Deleting one moves its sections to the first.
	await page.reload();
	await expect(chips).toHaveCount(3);
	await chips.nth(2).hover();
	await chips.nth(2).locator('[data-page-del]').click();
	await expect(chips).toHaveCount(2);
	await expect(page.locator('.grp')).toHaveCount(2);
});

test('an AI CLI update runs in its own System section', async ({ page }) => {
	// A pretend CLI with a newer version: its "update" only echoes, so nothing is installed.
	await page.route('**/api/aiclis', (r) => r.fulfill({ json: [{ cmd: 'fakecli', name: 'Fake CLI', url: '', install: '', installed: true }] }));
	await page.route('**/api/cliversions*', (r) =>
		r.fulfill({ json: { clis: [{ cmd: 'fakecli', version: '1.0.0', latest: '2.0.0', update: 'echo hearth-update-ok', outdated: true }], checkedAt: 0 } }),
	);
	await page.goto('/settings');
	await page.locator('[data-update=fakecli]').click();
	const sys = page.locator('.grp', { hasText: 'System' });
	await expect(sys).toHaveCount(1);
	await expect(sys).toContainText('Update Fake CLI');
	await expect(terminalText(page)).toContainText('hearth-update-ok', { timeout: 15000 });
});

test('the plus of a section opens its menu even when the mouse moves during the click', async ({ page }) => {
	await page.goto('/');
	const b = (await page.locator('[data-add]').first().boundingBox())!;
	await page.mouse.move(b.x + 8, b.y + 10);
	await page.mouse.down();
	await page.mouse.move(b.x + 16, b.y + 10, { steps: 3 });
	await page.mouse.up();
	await expect(page.locator('[data-menu=new]')).toBeVisible();
});

test('git clone from the card below the sections; the folder is remembered per page', async ({ page }) => {
	const dest = tempDir('clones');
	await page.goto('/');
	await page.locator('[data-clone-open]').click();
	// An address nothing listens on: the folder, the section and the tab are what is tested.
	await page.locator('[data-clone-url]').fill('git clone http://127.0.0.1:1/foo/bar.git');
	await expect(page.locator('[data-clone-name]')).toHaveValue('bar');
	await page.locator('[data-clone-dest]').fill(dest);
	await page.locator('[data-clone-go]').click();
	await expect(page.locator('.grp')).toHaveCount(2);
	await expect(page.locator('.grp').nth(1).locator('[data-files]')).toContainText('bar');
	await expect(terminalText(page)).toContainText('git clone');

	await page.locator('[data-clone-open]').click();
	await page.locator('[data-clone-url]').fill('git@example.com:foo/next.git');
	await expect(page.locator('[data-clone-dest]')).toHaveValue(dest);
	await page.locator('[data-clone-close]').click();
	await expect(page.locator('[data-clone]')).toBeHidden();
});

test('+ Section picks a folder; the git clone button can be hidden in the settings', async ({ page }) => {
	const dir = tempDir('pick');
	await page.goto('/');
	await page.locator('[data-pick-open]').click();
	await page.locator('[data-pick-path]').fill(dir);
	await page.locator('[data-pick-path]').press('Enter');
	await expect(page.locator('[data-pick]')).toContainText('(empty)');
	await page.locator('[data-pick-go]').click();
	await expect(page.locator('[data-pick]')).toBeHidden();
	await expect(page.locator('.grp')).toHaveCount(2);

	await expect(page.locator('html')).toHaveAttribute('data-theme', 'nord');
	await page.goto('/settings');
	await page.locator('[data-set=cloneCard]').click();
	await page.locator('[data-back]').click();
	await expect(page.locator('[data-pick-open]')).toBeVisible();
	await expect(page.locator('[data-clone-open]')).toBeHidden();
});

test('the + menu opens with one click again after picking from it', async ({ page, request }) => {
	await saveSettings(request, { 'consoleTabs@e2e': null, consoleSecs: null, homeDir: tempDir('home') });
	await page.goto('/');
	await expect(page.locator('[data-st]')).toHaveText('TTY active');
	const menu = page.locator('[data-menu="new"]');
	for (const plus of ['[data-newb]', '[data-add]']) {
		for (let i = 0; i < 2; i++) {
			await page.locator(plus).first().click();
			await expect(menu).toBeVisible();
			await menu.locator('[data-sh]').first().click();
			await expect(menu).toBeHidden();
		}
	}
});
