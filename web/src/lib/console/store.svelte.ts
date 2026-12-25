// State of the console page: the open tabs, the sections (folders) of the sidebar, git info per
// section, running time and notifications. Sections, names, colours and the tab list live in the
// shared settings (database), so every Hearth window shows the same sidebar.

import { get, post } from '#lib/api.js';
import { AGENT_IDS, HOOK_CLIS, AGENTS, isAgent } from '#lib/agents.js';
import { t } from '#lib/i18n.svelte.js';
import { colorOf, type StoredLabels } from '#lib/labels.js';
import { settings } from '#lib/settings.svelte.js';
import { baseName } from '#lib/format.js';
import { Tab, type TabHost, type TabMeta } from './tab.svelte.js';
import { claimPage, openPageWindow, solo, takenPages } from './windows.svelte.js';

export type Shell = { id: string; name: string; icon: string };
/** An AI CLI and how to install it; main: one of the five Hearth opens tabs for;
 *  needs 'node': npm is missing (install then sets up Node.js first, or url is the Node.js download). */
export type AiCli = { cmd: string; name: string; url: string; install: string; installed: boolean; main?: boolean; needs?: 'node' };
/** Installed and newest version of an AI CLI, and the command that updates it. */
/** Hearth's own update: newest release; mode auto (installed app: downloads and installs), portable, dev, server. */
export type AppUpdate = { version: string; latest: string; url: string; mode: string; status: string; percent?: number; error?: string; ready?: string };
/** -1, 0 or 1 for two versions such as 1.2.3. */
export function cmpVersion(a: string, b: string) {
	const pa = a.split('.').map(Number), pb = b.split('.').map(Number);
	for (let i = 0; i < Math.max(pa.length, pb.length); i++) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) < (pb[i] || 0) ? -1 : 1;
	return 0;
}
export type CliVersion = { cmd: string; version: string; latest: string; update: string; outdated: boolean };
export type GInfo = { branch: string; ins: number; del: number; name: string; gone?: boolean };
/** Containers of a section's compose project; urls: web addresses of the running ones. */
export type Pod = { running: number; total: number; services: string[]; engines?: string[]; urls?: string[] };
/** A sidebar page (workspace) with its own sections, e.g. work and private. */
export type Page = { id: string; name: string };
/** The page that shows the sections of every page. */
export const ALL = '__all__';
export type SortMode = 'fixed' | 'alpha' | 'done';
/** A section in the sidebar. `page`: its page's name when it is shown from another page (search). */
export type Group = { key: string; cwd: string; name: string; list: Tab[]; page?: string };

const uid = () => 't' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const zeroSec = () => Object.fromEntries([...AGENT_IDS, 'shell'].map((k) => [k, 0])) as Record<string, number>;

class ConsoleStore implements TabHost {
	tabs = $state<Tab[]>([]);
	act = $state<string | null>(null);
	ginfo = $state<Record<string, GInfo>>({});
	podman = $state<Record<string, Pod>>({});
	shells = $state<Shell[]>([]);
	shellsOk = $state(false);
	aiclis = $state<AiCli[] | null>(null);
	cliVersions = $state<CliVersion[] | null>(null);
	cliChecking = $state(false);
	appUpdate = $state<AppUpdate | null>(null);
	aiTime = $state<{ day: string; sec: Record<string, number> }>({ day: '', sec: zeroSec() });
	/** Repo shown in the git view ('' = none); follows the URL (?git=). */
	gitRepo = $state('');
	/** Folder shown in the file view ('' = none). */
	filesDir = $state('');
	/** Questions shown in place of their tab's terminal (their id, 0 = none). */
	askOpen = $state(0);
	query = $state('');
	/** Section or tab being renamed in place. */
	renaming = $state<{ kind: 'tab' | 'grp'; id: string } | null>(null);
	/** A section being dragged to a new place. */
	drag = $state({ key: '', over: '', after: false });
	/** Navigation, provided by the page: sidebar page and git repo go into the URL. */
	nav: { git: (repo: string) => void } = { git: () => {} };

	/** Pages shown in a window of their own, as far as this (main) window cares. */
	detached = $state<string[]>([]);

	#wrap: HTMLElement | null = null;
	/** The tabs as this window last saved or received them (id -> meta as JSON). */
	#synced = new Map<string, string>();
	#intervals: ReturnType<typeof setInterval>[] = [];
	#aiPend: Record<string, { kind: string; dir: string; secs: number[] }> = {};
	#aiStore = true;
	#onPageHide = () => this.flushAiTime(true);

	// ---- shared state in the settings ----
	pk = (p: string) => settings.pk(p);
	get secs(): string[] {
		return settings.json('consoleSecs', []);
	}
	set secs(v: string[]) {
		settings.setJson('consoleSecs', v);
	}
	get collapsed(): Set<string> {
		return new Set(settings.json<string[]>('consoleCol', []));
	}
	set collapsed(v: Set<string>) {
		settings.setJson('consoleCol', [...v]);
	}
	get grpNames(): Record<string, string> {
		return settings.json('consoleGrpNames', {});
	}
	get labels(): StoredLabels {
		return settings.json('consoleLabels', {});
	}
	// ---- pages ----
	// The pages and which page a section is on are shared (database); the open page is per window.
	get pages(): Page[] {
		const p = settings.json<Page[]>('consolePages', []);
		return p.length ? p : [{ id: 'main', name: 'Main' }];
	}
	set pages(v: Page[]) {
		settings.setJson('consolePages', v);
	}
	get secPage(): Record<string, string> {
		return settings.json('consoleSecPage', {});
	}
	#page = $state(localStorage.consolePage || '');
	/** The page shown in this window (ALL: every page's sections). A page window has only its own. */
	get page(): string {
		if (solo) return solo;
		const p = this.pages, free = (id: string) => !this.detached.includes(id);
		if (this.#page === ALL || p.some((x) => x.id === this.#page && free(x.id))) return this.#page;
		return p.find((x) => free(x.id))?.id ?? ALL;
	}
	set page(id: string) {
		if (solo) return;
		this.#page = id;
		localStorage.consolePage = id;
	}
	/** Whether this window shows the section (key): its page is not in another window. */
	ownsKey(key: string) {
		const p = this.pageOf(key);
		return solo ? p === solo : !this.detached.includes(p);
	}
	owns = (tab: Tab) => this.ownsKey(this.pk(tab.dir));
	/** Opens the page in its own window. */
	async detach(id: string) {
		await settings.flush(false); // the new window reads the pages from the server
		openPageWindow(id);
	}
	/** Page of a section (key): sections without one are on the first page. */
	pageOf(key: string) {
		const id = this.secPage[key], p = this.pages;
		return p.some((x) => x.id === id) ? id : p[0].id;
	}
	#assign(key: string, page: string) {
		if (this.secPage[key] === page) return;
		settings.setJson('consoleSecPage', { ...this.secPage, [key]: page });
	}
	/** A new section goes on the open page; a page window takes over what is opened in it. */
	#placeNew(key: string) {
		if (solo) this.#assign(key, solo);
		else if (!this.secPage[key]) this.#assign(key, this.page === ALL ? this.pages.find((p) => !this.detached.includes(p.id))?.id ?? this.pages[0].id : this.page);
	}
	addPage(name: string) {
		const id = 'p' + Date.now().toString(36);
		this.pages = [...this.pages, { id, name }];
		this.page = id;
		return id;
	}
	renamePage(id: string, name: string) {
		if (!name) return;
		this.pages = this.pages.map((p) => (p.id === id ? { ...p, name } : p));
	}
	/** Deletes a page; its sections move to the first remaining page. The last page stays. */
	deletePage(id: string) {
		const rest = this.pages.filter((p) => p.id !== id);
		if (!rest.length) return;
		const map = { ...this.secPage };
		for (const k of Object.keys(map)) if (map[k] === id) map[k] = rest[0].id;
		const first = this.pages[0].id;
		// Sections without an entry were on the first page: keep them where they are shown.
		if (first !== id) for (const s of this.secs) map[this.pk(s)] ??= first;
		this.pages = rest;
		settings.setJson('consoleSecPage', map);
		if (this.page === id || !rest.some((p) => p.id === this.page)) this.page = rest[0].id;
	}
	movePage(id: string, dir: -1 | 1) {
		const p = [...this.pages], i = p.findIndex((x) => x.id === id), j = i + dir;
		if (i < 0 || j < 0 || j >= p.length) return;
		[p[i], p[j]] = [p[j], p[i]];
		this.pages = p;
	}
	/** Shows the page left (-1) or right (+1) of the open one. */
	stepPage(dir: -1 | 1) {
		const p = [ALL, ...this.pages.map((x) => x.id).filter((id) => !this.detached.includes(id))], i = p.indexOf(this.page);
		this.page = p[(i + dir + p.length) % p.length];
	}
	/** Moves a section (key) to another page. */
	moveToPage(key: string, page: string) {
		if (page !== ALL) this.#assign(key, page);
	}
	/** Running and finished tabs per page, for the dots on the page bar. */
	pageState(id: string) {
		let working = false, done = false;
		for (const t of this.tabs) {
			if (id !== ALL && this.pageOf(this.pk(t.dir)) !== id) continue;
			if (t.working) working = true;
			else if (t.unread) done = true;
		}
		return { working, done };
	}
	get sortMode(): SortMode {
		const v = settings.get('secSort');
		return v === 'alpha' || v === 'done' ? v : 'fixed';
	}
	get notifyOn() {
		return settings.get('consoleNotify') === '1' && typeof Notification !== 'undefined' && Notification.permission === 'granted';
	}
	get cur() {
		return this.tabs.find((t) => t.id === this.act) || null;
	}
	get defShell() {
		return settings.env.shell || 'pwsh';
	}
	/** Display names of shells and AI CLIs, for tab titles. */
	get shellNames(): Record<string, string> {
		const win = settings.env.platform === 'win32';
		return { pwsh: 'pwsh', powershell: 'PowerShell', cmd: 'cmd', bash: win ? 'Git Bash' : 'bash', wsl: 'WSL', shell: 'Shell', zsh: 'zsh', fish: 'fish', ...Object.fromEntries(AGENT_IDS.map((k) => [k, AGENTS[k].short])) };
	}
	colorOf = (key: string) => colorOf(this.labels, key);
	baseDir = () => this.cur?.dir || (solo && this.secs.find((s) => this.ownsKey(this.pk(s)))) || settings.homeDir();

	// ---- lifecycle ----

	/** Starts the console in `wrap` (the element terminals live in) and restores the saved tabs. */
	init(wrap: HTMLElement, cwdParam: string) {
		this.#wrap = wrap;
		this.shells = settings.env.platform !== 'win32' ? [{ id: 'shell', name: 'Shell', icon: '$_' }] : [{ id: 'pwsh', name: 'PowerShell (pwsh)', icon: '>_' }, { id: 'cmd', name: 'Command Prompt (cmd)', icon: 'c:' }];
		const raw = settings.get('consoleTabs');
		let saved: TabMeta[] = [];
		try {
			saved = JSON.parse(raw || '[]');
		} catch {
			/* none */
		}
		this.#synced = new Map();
		for (const s of saved) this.#synced.set(s.id, JSON.stringify(this.addTab(s.cwd, s.shell, { ...s, restore: true }).meta));
		claimPage();
		const lastAct = localStorage[this.#actKey];
		if (cwdParam) {
			const k = this.pk(cwdParam);
			this.uncollapse(k);
			const ex = this.tabs.find((t) => this.pk(t.dir) === k);
			if (ex) this.selectTab(ex.id, true);
			else this.addSection(cwdParam);
		} else if (raw === null && !solo) this.selectTab(this.addTab(settings.homeDir(), this.defShell, { defer: true }).id, true);
		else if (lastAct && this.tabs.some((t) => t.id === lastAct && this.owns(t))) this.selectTab(lastAct, true);
		else this.#selectOwned();

		// Before connecting: which pages other windows show, so their ptys keep their size.
		this.#checkWindows().finally(() =>
			requestAnimationFrame(() => {
				this.cur?.fitNow();
				for (const t of this.tabs) if (!t.ws) t.connect();
			})
		);

		get<{ today: { day: string; sec: Record<string, number> } }>('aitime', { days: 1 })
			.then((j) => this.#applyAiTotals(j.today))
			.catch(() => (this.#aiStore = false));
		get<Shell[]>('shells')
			.then((s) => {
				if (Array.isArray(s) && s.length) this.shells = s;
				this.shellsOk = true;
			})
			.catch(() => {});
		this.fetchPodman();
		this.loadCliVersions();
		this.loadAppUpdate();
		setInterval(() => this.loadAppUpdate(), 30 * 60e3);
		this.#intervals.push(
			setInterval(() => this.flushAiTime(false), 10000),
			setInterval(() => this.#tick(), 1000),
			setInterval(() => this.#checkWindows(), 1000),
			setInterval(() => this.fetchPodman(), 10000)
		);
		addEventListener('pagehide', this.#onPageHide);
		addEventListener('online', this.#onWake);
		addEventListener('focus', this.#onWake);
		document.addEventListener('visibilitychange', this.#onWake);
	}

	/** Leaves the console page: terminals close, the ptys keep running on the server. */
	destroy() {
		this.flushAiTime(true);
		removeEventListener('pagehide', this.#onPageHide);
		removeEventListener('online', this.#onWake);
		removeEventListener('focus', this.#onWake);
		document.removeEventListener('visibilitychange', this.#onWake);
		for (const i of this.#intervals) clearInterval(i);
		this.#intervals = [];
		for (const t of this.tabs) t.dispose();
		this.tabs = [];
		this.act = null;
		this.#wrap = null;
	}

	// Back from standby or another window: don't wait for the next retry.
	#onWake = () => {
		if (!document.hidden) for (const t of this.tabs) t.reconnect();
	};

	// ---- TabHost ----
	isActive = (tab: Tab) => tab.id === this.act;
	activeSize() {
		const c = this.cur;
		return c ? { cols: c.term.cols, rows: c.term.rows } : null;
	}
	get #actKey() {
		return solo ? 'consoleAct:' + solo : 'consoleAct';
	}
	saveMeta() {
		const add: TabMeta[] = [], update: TabMeta[] = [], remove: string[] = [];
		const open = new Set<string>();
		for (const t of this.tabs) {
			const meta = t.meta, json = JSON.stringify(meta), was = this.#synced.get(t.id);
			open.add(t.id);
			// A held tab has no process yet: another window would start one.
			if (was === json || t.held) continue;
			(was === undefined ? add : update).push(meta);
			this.#synced.set(t.id, json);
		}
		for (const id of this.#synced.keys())
			if (!open.has(id)) {
				remove.push(id);
				this.#synced.delete(id);
			}
		if (add.length || update.length || remove.length) settings.saveTabs({ add, update, remove });
		if (this.act) localStorage[this.#actKey] = this.act;
		else localStorage.removeItem(this.#actKey);
	}
	/** Takes over tabs other windows have opened, changed or closed. */
	syncTabs() {
		if (!this.#wrap) return;
		const list = settings.json<TabMeta[]>('consoleTabs', []);
		const ids = new Set(list.map((m) => m.id));
		for (const t of [...this.tabs])
			if (!ids.has(t.id) && !t.held) {
				this.#synced.delete(t.id);
				this.tabs.splice(this.tabs.indexOf(t), 1);
				t.dispose();
				if (this.act === t.id) this.act = null;
			}
		for (const m of list) {
			const json = JSON.stringify(m);
			if (this.#synced.get(m.id) === json) continue;
			this.#synced.set(m.id, json);
			const tab = this.tabs.find((t) => t.id === m.id);
			if (tab) tab.apply(m);
			else {
				const added = new Tab(this, this.#wrap, m, false);
				this.tabs.push(added);
				added.connect();
			}
		}
		if (!this.act) this.#selectOwned();
	}
	/** Selects a tab this window shows, or none. */
	#selectOwned() {
		const t = this.tabs.find((t) => this.owns(t) && (this.page === ALL || this.pageOf(this.pk(t.dir)) === this.page));
		if (t) this.selectTab(t.id, true);
		else {
			this.act = null;
			for (const t of this.tabs) t.el.classList.remove('act');
		}
	}
	/** Follows page windows opening and closing. */
	async #checkWindows() {
		if (solo) {
			// The page was deleted: nothing left to show here.
			if (!this.pages.some((p) => p.id === solo)) window.close();
		} else {
			const taken = await takenPages();
			if (taken.join() !== this.detached.join()) this.detached = taken;
		}
		// A tab came to this window (page closed, section moved): connect as the one showing it.
		for (const t of this.tabs) if (t.ws && t.watching && this.owns(t)) t.connect();
		// The open tab may have moved to another window (detached, or its section moved).
		if (this.cur ? !this.owns(this.cur) : this.tabs.some((t) => this.owns(t) && this.pageOf(this.pk(t.dir)) === this.page)) this.#selectOwned();
	}
	/** Tabs of this window with something new: the number on the app's taskbar icon. */
	get unseen() {
		return this.tabs.filter((t) => t.unread && this.owns(t)).length;
	}

	/** The window is looked at again: so is its open tab. */
	seen() {
		if (!this.cur?.unread) return;
		this.cur.unread = false;
		this.saveMeta();
	}

	notify(tab: Tab, msg: string) {
		if (!this.owns(tab)) return; // the window showing it tells
		// The open tab counts too while the window is in the background.
		if ((tab.id !== this.act || !document.hasFocus()) && !tab.unread) {
			tab.unread = true;
			tab.doneAt = Date.now();
			this.saveMeta();
		}
		if (this.notifyOn && (tab.id !== this.act || document.hidden)) {
			const n = new Notification(tab.title, { body: msg || t.notify_done() });
			n.onclick = () => {
				window.focus();
				this.selectTab(tab.id);
				n.close();
			};
		}
	}
	async fetchInfo(dir: string) {
		try {
			const k = this.pk(dir), info = await get<GInfo>('tabinfo', { cwd: dir });
			this.ginfo[k] = info;
			if (info.gone && !this.#hasTabs(k)) this.#removeSection(k);
		} catch {
			/* keep the last */
		}
	}
	paste(tab: Tab) {
		this.tryPasteClipboard(tab);
	}

	/**
	 * Moves a tab to the section of the folder its AI CLI works in now. A new section comes after the
	 * old one, on the same page. The tab's start folder stays: a restart or resume happens there.
	 */
	follow(tab: Tab, dir: string, create: boolean) {
		const from = this.pk(tab.dir), k = this.pk(dir);
		// Every window hears of it; the one showing the tab moves it, the others get it through sync.
		if (settings.get('autoMove') !== '1' || k === from || !this.owns(tab)) return;
		if (!this.secs.some((s) => this.pk(s) === k)) {
			if (!create) return;
			const secs = [...this.secs], i = secs.findIndex((s) => this.pk(s) === from);
			secs.splice(i < 0 ? secs.length : i + 1, 0, dir);
			this.secs = secs;
			this.#assign(k, this.pageOf(from));
			this.#setAuto(k, true);
		}
		tab.moved = k === this.pk(tab.cwd) ? '' : dir;
		this.uncollapse(k);
		if (tab.id === this.act && this.page !== ALL) this.page = this.pageOf(k);
		this.saveMeta();
		this.#dropAuto(from);
		this.fetchInfo(dir);
	}

	/** Shows a tab in the section of its start folder again. */
	home(tab: Tab) {
		const from = this.pk(tab.dir);
		tab.moved = '';
		this.saveMeta();
		this.#dropAuto(from);
	}

	// ---- tabs ----
	nextTabName(dir: string, shell: string) {
		const base = this.shellNames[shell] || shell, k = this.pk(dir);
		const used = new Set(this.tabs.filter((t) => this.pk(t.dir) === k).map((t) => t.title));
		let n = 1;
		while (used.has(`${base} ${n}`)) n++;
		return `${base} ${n}`;
	}

	addTab(cwd: string, shell = this.defShell, o: Partial<TabMeta> & { restore?: boolean; defer?: boolean; select?: boolean } = {}) {
		if (!this.#wrap) throw new Error('console not started');
		const dir = (cwd || this.baseDir()).trim();
		const meta: TabMeta = { id: o.id || uid(), cwd: dir, shell, title: o.title || this.nextTabName(dir, shell), customTitle: o.customTitle, kind: o.kind, unread: o.unread, doneAt: o.doneAt, resume: o.resume, blank: o.blank, moved: o.moved, yolo: o.yolo, ask: o.ask };
		const tab = new Tab(this, this.#wrap, meta, !!o.restore);
		const k = this.pk(tab.dir);
		if (!this.secs.some((s) => this.pk(s) === k)) this.secs = [...this.secs, tab.dir];
		if (!o.restore) this.#placeNew(k); // restored tabs stay where they are
		this.tabs.push(tab);
		// The first time a CLI is opened: ask about its hooks before it starts.
		if (!o.restore && this.#undecided(shell)) tab.held = true;
		if (!o.restore && !o.defer) {
			tab.connect();
			this.selectTab(tab.id);
		}
		if (!o.restore) this.saveMeta();
		return tab;
	}

	// ---- hooks of the AI CLIs ----
	#undecided(cli: string) {
		return !!settings.db && HOOK_CLIS.includes(cli) && settings.get('agentHooks') === null && !(cli in settings.json<Record<string, string>>('agentHooksCli', {}));
	}
	/** The CLI the user is asked about, '' when there is no question. */
	get hookAsk() {
		return this.tabs.find((t) => t.held)?.shell || '';
	}
	/** yes / no: for this CLI; always / never: for all, without asking again; later: nothing saved. */
	async answerHooks(answer: 'yes' | 'no' | 'always' | 'never' | 'later') {
		const cli = this.hookAsk;
		if (!cli) return;
		if (answer === 'yes' || answer === 'no' || answer === 'always')
			settings.setJson('agentHooksCli', { ...settings.json('agentHooksCli', {}), [cli]: answer === 'no' ? '0' : '1' });
		if (answer === 'always' || answer === 'never') settings.set('agentHooks', answer === 'always' ? '1' : '0');
		const all = answer === 'always' || answer === 'never';
		const waiting = this.tabs.filter((t) => t.held && (all || t.shell === cli));
		// The server has added the hooks once it has the answer: only then start the CLI.
		await settings.flush(false);
		for (const t of waiting) {
			t.held = false;
			t.connect();
		}
		this.saveMeta();
		this.cur?.term.focus();
	}

	/** Shows a tab. `keepView`: leave the git or file view open (restoring tabs on load). */
	selectTab(id: string, keepView = false) {
		const other = this.tabs.find((t) => t.id === id);
		if (other && !this.owns(other)) {
			// Shown in another window: bring that one up (a page window cannot reach the main one).
			if (!keepView && !solo) openPageWindow(this.pageOf(this.pk(other.dir)));
			return;
		}
		if (!keepView) {
			this.hideGit();
			this.filesDir = '';
		}
		this.act = id;
		// Selecting a tab shows its session; the questions open only when asked for.
		this.askOpen = 0;
		for (const t of this.tabs) t.el.classList.toggle('act', t.id === id);
		const t = this.cur;
		if (!t) return;
		// A tab on another page (notification, history): show its page.
		if (!keepView && this.page !== ALL) this.page = this.pageOf(this.pk(t.dir));
		t.unread = false;
		this.saveMeta();
		requestAnimationFrame(() => {
			t.fitNow();
			t.scrollEnd();
			setTimeout(() => t.scrollEnd(), 60);
			if (!this.renaming) t.term.focus();
		});
	}

	closeTab(id: string) {
		const idx = this.tabs.findIndex((t) => t.id === id);
		if (idx < 0) return;
		const [t] = this.tabs.splice(idx, 1);
		t.dispose();
		post('killpty', { id }).catch(() => {});
		this.#dropAuto(this.pk(t.dir));
		if (this.act === id) {
			if (this.tabs.length) {
				const g = this.gitRepo;
				const next = [...this.tabs.slice(idx), ...this.tabs.slice(0, idx).reverse()].find(this.owns);
				if (next) this.selectTab(next.id);
				else this.act = null;
				if (g) this.showGit(g);
			} else this.act = null;
		}
		this.saveMeta();
	}

	openAsk(id: string) {
		this.selectTab(id);
		if (this.act === id) this.askOpen = this.cur?.ask?.id ?? 0;
	}

	askMoved(from: number, to: number) {
		if (this.askOpen === from) this.askOpen = to;
	}

	closeAsk() {
		this.askOpen = 0;
		requestAnimationFrame(() => this.cur?.term.focus());
	}

	restartTab() {
		const t = this.cur;
		if (!t) return;
		const from = this.pk(t.dir);
		t.restart();
		this.saveMeta();
		this.#dropAuto(from);
	}

	renameTab(id: string, v: string) {
		const t = this.tabs.find((x) => x.id === id);
		if (!t) return;
		if (v) {
			t.title = v;
			t.customTitle = true;
		} else {
			t.customTitle = false;
			t.title = '';
			t.title = this.nextTabName(t.dir, t.shell);
		}
		this.saveMeta();
	}

	/** Opens a tab that types an install command (the user confirms it with Enter). */
	installCli(c: AiCli) {
		if (!c.install) return;
		const tab = this.systemTab(t.install_tab({ name: c.name }));
		tab.pendingInput = c.install;
	}

	sendUsage(kind: string, cmd: string, fallbackUrl = '') {
		const c = this.cur;
		const tab = c && c.kind === kind && c.ws?.readyState === 1 ? c : this.tabs.find((x) => x.kind === kind && x.ws?.readyState === 1);
		if (tab) {
			this.selectTab(tab.id);
			tab.send({ type: 'input', data: cmd + '\r' });
			return;
		}
		if (fallbackUrl) window.open(fallbackUrl, '_blank', 'noopener');
		else alert(t.no_active_session({ kind }));
	}

	/** A tab in the System section (its own folder, named System), for installs and updates. */
	systemTab(title: string) {
		const dir = settings.env.systemDir || this.baseDir();
		const k = this.pk(dir);
		if (settings.env.systemDir && !this.grpNames[k]) this.renameGroup(k, t.system_section());
		return this.addTab(dir, this.defShell, { title, customTitle: true });
	}

	// ---- git clone ----
	/** Target folder of a clone: remembered per page; the page ALL uses the default folder. */
	cloneDir() {
		const saved = settings.json<Record<string, string>>('consoleCloneDir', {});
		return (this.page !== ALL && saved[this.page]) || settings.homeDir();
	}
	/** Clones into dest/name: a new section whose first tab runs git, so its prompts can be answered. */
	async clone(url: string, dest: string, name: string) {
		const page = this.page;
		const r = await post<{ cwd: string; cloned: boolean }>('clonedir', { url, dest, name });
		if (page !== ALL) settings.setJson('consoleCloneDir', { ...settings.json('consoleCloneDir', {}), [page]: dest });
		this.uncollapse(this.pk(r.cwd));
		if (r.cloned) return this.addSection(r.cwd);
		const tab = this.addTab(r.cwd, this.defShell, { title: 'git clone', customTitle: true });
		tab.pendingInput = `git clone -- "${url}" .\r`;
	}

	// ---- sections ----
	addSection(p: string) {
		const dir = (p || this.baseDir()).trim();
		if (!dir) return;
		const k = this.pk(dir);
		if (!this.secs.some((s) => this.pk(s) === k)) this.secs = [...this.secs, dir];
		this.#setAuto(k, false); // added by hand: it stays
		this.#placeNew(k);
		this.fetchInfo(dir);
	}

	closeGroup(key: string) {
		for (const t of this.tabs.filter((t) => this.pk(t.dir) === key)) this.closeTab(t.id);
		this.#removeSection(key);
	}

	/** Takes a section out of the sidebar. Its name and colour are kept for the next time. */
	#removeSection(key: string) {
		this.#setAuto(key, false);
		if (this.secs.some((s) => this.pk(s) === key)) this.secs = this.secs.filter((s) => this.pk(s) !== key);
		const map = { ...this.secPage };
		if (key in map) {
			delete map[key];
			settings.setJson('consoleSecPage', map);
		}
	}

	/** Sections opened by a tab following its AI CLI: they close again with their last tab. */
	#setAuto(key: string, on: boolean) {
		const auto = settings.json<string[]>('consoleSecAuto', []);
		if (auto.includes(key) !== on) settings.setJson('consoleSecAuto', on ? [...auto, key] : auto.filter((k) => k !== key));
	}
	#hasTabs = (key: string) => this.tabs.some((t) => this.pk(t.dir) === key);
	/** Called where a tab leaves a section (in the window that did it, which knows where it went). */
	#dropAuto(key: string) {
		if (settings.json<string[]>('consoleSecAuto', []).includes(key) && !this.#hasTabs(key)) this.#removeSection(key);
	}

	renameGroup(key: string, v: string) {
		const names = { ...this.grpNames };
		if (v) names[key] = v;
		else delete names[key];
		settings.setJson('consoleGrpNames', names);
	}

	/** Colour of a section ('' removes it). */
	setColor(key: string, color: string) {
		const labels = { ...this.labels };
		if (color) labels[key] = { c: color };
		else delete labels[key];
		settings.setJson('consoleLabels', labels);
	}

	toggleCollapse(key: string) {
		const c = this.collapsed;
		if (c.has(key)) c.delete(key);
		else c.add(key);
		this.collapsed = c;
	}

	uncollapse(key: string) {
		const c = this.collapsed;
		if (c.delete(key)) this.collapsed = c;
	}

	/** Collapses every shown section, or expands them all when all are collapsed. */
	toggleAll(keys: string[]) {
		const c = this.collapsed;
		if (keys.length && keys.every((k) => c.has(k))) keys.forEach((k) => c.delete(k));
		else keys.forEach((k) => c.add(k));
		this.collapsed = c;
	}

	/** Drag and drop of a section: puts it before or after another one. */
	moveSection(from: string, to: string, after: boolean) {
		const secs = [...this.secs];
		const fi = secs.findIndex((s) => this.pk(s) === from);
		if (fi < 0) return;
		const [moved] = secs.splice(fi, 1);
		const ti = secs.findIndex((s) => this.pk(s) === to);
		if (ti >= 0) secs.splice(after ? ti + 1 : ti, 0, moved);
		else secs.push(moved);
		this.secs = secs;
	}

	/** The sidebar's sections with their tabs on the open page, filtered by the search text and sorted. */
	groups(q: string): Group[] {
		q = q.trim().toLowerCase();
		const page = this.page, pageName = Object.fromEntries(this.pages.map((p) => [p.id, p.name]));
		const groups = new Map<string, Group>();
		const names = this.grpNames;
		for (const dir of this.secs) {
			const key = this.pk(dir), name = baseName(dir);
			if (q && !dir.toLowerCase().includes(q) && !(names[key] || name).toLowerCase().includes(q)) continue;
			if (!groups.has(key)) groups.set(key, { key, cwd: dir, name, list: [] });
		}
		for (const tab of this.tabs) {
			const key = this.pk(tab.dir), gi = this.ginfo[key];
			if (q && !tab.title.toLowerCase().includes(q) && !tab.dir.toLowerCase().includes(q) && !(gi?.branch || '').toLowerCase().includes(q)) continue;
			if (!groups.has(key)) groups.set(key, { key, cwd: tab.dir, name: gi?.name || baseName(tab.dir), list: [] });
			groups.get(key)!.list.push(tab);
		}
		// The search covers the open page only; the page ALL shows (and searches) every page,
		// naming each section's page.
		const list = [...groups.values()].filter((g) => {
			const p = this.pageOf(g.key);
			if (!this.ownsKey(g.key)) return false;
			if (page !== ALL) return p === page;
			if (this.pages.length > 1) g.page = pageName[p];
			return true;
		});
		// fixed = order they were opened (drag to move), alpha = by name, done = sections with a
		// finished tab first, most recent first, the rest as fixed.
		if (this.sortMode === 'alpha') {
			const nm = (g: Group) => (names[g.key] || g.name).toLowerCase();
			return list.sort((a, b) => nm(a).localeCompare(nm(b)));
		}
		if (this.sortMode === 'done') {
			const d = (g: Group) => Math.max(0, ...g.list.filter((t) => t.unread && !t.working).map((t) => t.doneAt || 1));
			return list.map((g, i) => [g, i] as const).sort((a, b) => d(b[0]) - d(a[0]) || a[1] - b[1]).map((x) => x[0]);
		}
		return list;
	}

	// ---- views ----
	showGit(repo: string) {
		this.filesDir = '';
		this.nav.git(repo);
	}
	hideGit() {
		if (this.gitRepo) this.nav.git('');
	}
	showFiles(dir: string) {
		this.hideGit();
		this.filesDir = dir;
	}

	// ---- background info ----
	async fetchPodman() {
		try {
			const j = await get<{ ok: boolean; byDir?: Record<string, Pod> }>('podman');
			if (j.ok) this.podman = j.byDir || {};
		} catch {
			/* no containers */
		}
	}
	/** Versions of the AI CLIs (the server caches them for an hour; refresh checks again). */
	async loadCliVersions(refresh = false) {
		if (this.cliChecking) return;
		this.cliChecking = true;
		try {
			this.cliVersions = (await get<{ clis: CliVersion[] }>('cliversions', { refresh })).clis;
		} catch {
			/* keep */
		} finally {
			this.cliChecking = false;
		}
	}
	async loadAppUpdate(refresh = false) {
		try {
			this.appUpdate = await get<AppUpdate>('appupdate', refresh ? { refresh: '1' } : {});
		} catch {
			/* keep */
		}
	}
	/** A newer Hearth is out (or downloaded and ready). */
	get appOutdated() {
		const u = this.appUpdate;
		return !!u && (!!u.ready || (!!u.latest && cmpVersion(u.version, u.latest) < 0));
	}
	/** Installed app: check now and follow the download for a while. */
	async checkAppUpdate() {
		await post('appupdateact', { action: 'check' });
		await this.loadAppUpdate(true);
		for (let i = 0; i < 120 && ['checking', 'downloading'].includes(this.appUpdate?.status || ''); i++) {
			await new Promise((r) => setTimeout(r, 1000));
			await this.loadAppUpdate();
		}
	}
	installAppUpdate() {
		return post('appupdateact', { action: 'install' });
	}
	get outdatedClis() {
		return (this.cliVersions || []).filter((c) => c.outdated).length;
	}
	/** Runs a CLI's update command in a new tab. */
	updateCli(c: CliVersion, name: string) {
		const tab = this.systemTab(t.update_tab({ name }));
		tab.pendingInput = c.update + '\r';
	}

	async loadAiClis() {
		try {
			const j = await get<AiCli[]>('aiclis');
			if (Array.isArray(j)) this.aiclis = j;
		} catch {
			/* keep */
		}
	}

	// ---- running time ----
	// Counted on the server (SQLite) and shared by all windows: every second a tab is working is
	// collected per tab and sent in batches; the server drops seconds another window already sent
	// for the same session and answers with today's totals.
	#pendCount() {
		const c: Record<string, number> = {};
		for (const p of Object.values(this.#aiPend)) c[p.kind] = (c[p.kind] || 0) + p.secs.length;
		return c;
	}
	#applyAiTotals(r: { day: string; sec: Record<string, number> }) {
		const sec = { ...zeroSec(), ...r.sec };
		for (const [k, n] of Object.entries(this.#pendCount())) sec[k] = (sec[k] || 0) + n; // not sent yet
		this.aiTime = { day: r.day, sec };
	}
	flushAiTime(keepalive: boolean) {
		if (!this.#aiStore || !Object.keys(this.#aiPend).length) return;
		const ticks = this.#aiPend;
		this.#aiPend = {};
		post<{ day: string; sec: Record<string, number> }>('addtime', { ticks }, { keepalive })
			.then((r) => this.#applyAiTotals(r))
			.catch(() => {});
	}
	resetAiTime() {
		this.#aiPend = {};
		this.aiTime = { day: this.aiTime.day, sec: zeroSec() };
		if (this.#aiStore)
			post<{ day: string; sec: Record<string, number> }>('addtime', { reset: true })
				.then((r) => this.#applyAiTotals(r))
				.catch(() => {});
	}
	#tick() {
		const now = Math.floor(Date.now() / 1000);
		for (const t of this.tabs) {
			if (t.working) {
				const k = t.kind || 'shell';
				this.aiTime.sec[k] = (this.aiTime.sec[k] || 0) + 1;
				(this.#aiPend[t.id + '|' + k] ||= { kind: k, dir: t.dir, secs: [] }).secs.push(now);
				t.runSec++;
			} else if (t.runSec) t.runSec = 0;
		}
	}

	// ---- notifications ----
	async toggleNotify() {
		if (typeof Notification === 'undefined') {
			alert(t.notify_unsupported());
			return;
		}
		const on = settings.get('consoleNotify') === '1';
		if (!on && Notification.permission !== 'granted' && (await Notification.requestPermission()) !== 'granted') return;
		settings.set('consoleNotify', on ? '0' : '1');
	}

	// ---- paste ----
	async tryPasteClipboard(tab: Tab) {
		try {
			if (navigator.clipboard?.read) {
				for (const it of await navigator.clipboard.read()) {
					const img = it.types.find((x) => x.startsWith('image/'));
					if (img) {
						await this.pasteImage(await it.getType(img), tab);
						return;
					}
				}
			}
			const txt = await navigator.clipboard?.readText();
			if (txt) tab.term.paste(txt);
		} catch {
			/* no clipboard access */
		}
	}

	/** An image from the clipboard or dropped on the terminal: saved as a temp file, its path typed in. */
	async pasteImage(blob: Blob | null, tab: Tab | null) {
		if (!blob || !tab) return;
		try {
			const dataUrl = await new Promise<string>((res) => {
				const r = new FileReader();
				r.onload = () => res(String(r.result));
				r.readAsDataURL(blob);
			});
			const j = await post<{ path?: string }>('pasteimg', { dataUrl });
			if (j.path) tab.term.paste((j.path.includes(' ') ? `"${j.path}"` : j.path) + ' ');
		} catch (e) {
			tab.term.writeln(`\r\n\x1b[31m[${t.image_paste_failed({ error: e instanceof Error ? e.message : String(e) })}]\x1b[0m`);
		}
	}
}

export const con = new ConsoleStore();
