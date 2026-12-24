// Settings and sidebar state shared by every Hearth window (browser and desktop app) live in the
// server's SQLite file. This store loads them before the app renders, saves changes back and picks
// up changes made in other windows. Values are strings, as in localStorage, which mirrors them for
// a server without a store.

import { get, post } from './api';

export type BrowserState = { open: number | null; port: number; err?: string } | null;
export type Env = {
	platform: string;
	home: string;
	shell: string;
	server?: string;
	app?: boolean;
	browser?: BrowserState;
	version?: string;
	/** Folder of the System section (installs and updates of AI CLIs). */
	systemDir?: string;
};

// Shared everywhere, whatever server a window talks to.
const SHARED = ['lang', 'theme', 'homeDir', 'diffMode', 'allb', 'consoleNotify', 'moreAi', 'consoleLabels', 'consoleGrpNames', 'secSort',
	'consoleSecs', 'consoleCol', 'consoleSideW', 'appClose', 'agentHooks', 'agentHooksCli', 'consolePages', 'consoleSecPage', 'consoleCloneDir',
	'consoleFont', 'consoleFontSize', 'cloneCard', 'autoMove', 'shellStart', 'codexHooksOk', 'consoleSecAuto', 'revealReuse'];
// Open tabs point at processes of one server, so they are shared per server only:
// two servers sharing one list would each start every tab (AI sessions resumed twice).
const PER_SERVER = ['consoleTabs'];
// Keys of the first version: a browser that synced then has already brought these in.
const FIRST_KEYS = ['lang', 'homeDir', 'diffMode', 'allb', 'consoleNotify', 'moreAi', 'consoleLabels', 'consoleGrpNames', 'secSort'];

type SettingsReply = { settings: Record<string, string | null>; file?: string; env?: Env };

class Settings {
	/** localStorage-style key -> value (null when not set). Reactive. */
	values = $state<Record<string, string | null>>({});
	env = $state<Env>({ platform: 'win32', home: '', shell: 'pwsh' });
	/** The database file, null when the server has no store. */
	db = $state<string | null>(null);
	#map: Record<string, string> = {};
	#last: Record<string, string | null> = {};
	#pulling = false;
	/** Settled once every change sent so far has reached the server. */
	#sending: Promise<unknown> = Promise.resolve();
	/** Tab changes sent one after the other; gen counts them, busy those still out. */
	#tabSave: Promise<unknown> = Promise.resolve();
	#tabGen = 0;
	#tabBusy = 0;
	#started = false;

	get keys() {
		return Object.keys(this.#map);
	}

	async init() {
		if (this.#started) return;
		this.#started = true;
		const keys = [...SHARED, ...PER_SERVER];
		for (const k of keys) this.values[k] = localStorage.getItem(k);
		let srv: SettingsReply;
		try {
			srv = await get<SettingsReply>('settings');
		} catch {
			return; // no store on the server: work with localStorage only
		}
		if (srv.env) this.env = srv.env;
		this.db = srv.file || null;
		const server = srv.env?.server || location.port || 'default';
		this.#map = Object.fromEntries([...SHARED.map((k) => [k, k]), ...PER_SERVER.map((k) => [k, `${k}@${server}`])]);

		// Bring in what this browser had for keys it has not synced yet: first contact, or keys
		// added in a later version. Only fills what the database does not know yet.
		const first = localStorage.hearthSynced !== '1';
		let done: string[] = [];
		try {
			done = JSON.parse(localStorage.hearthSyncedKeys || 'null') || (first ? [] : FIRST_KEYS);
		} catch {
			/* keep [] */
		}
		const todo = keys.filter((k) => !done.includes(k));
		if (todo.length) {
			const set: Record<string, string> = {};
			for (const k of todo) {
				const v = localStorage.getItem(k);
				if (v !== null) set[this.#map[k]] = v;
			}
			let hist: Record<string, unknown> | null = null;
			if (first)
				try {
					hist = JSON.parse(localStorage.consoleAiHist || 'null');
					const cur = JSON.parse(localStorage.consoleAiTime || 'null');
					if (cur && cur.day && cur.sec) (hist ||= {})[cur.day] = cur.sec;
				} catch {
					/* ignore */
				}
			try {
				srv = { ...srv, ...(await post<SettingsReply>('savesettings', { init: true, set, hist })) };
				localStorage.hearthSynced = '1';
				localStorage.hearthSyncedKeys = JSON.stringify([...done, ...todo]);
			} catch {
				/* try again next time */
			}
		}
		for (const k of keys) {
			const v = srv.settings?.[this.#map[k]] ?? null;
			this.#apply(k, v);
			this.#last[k] = v;
		}
		setInterval(() => this.flush(false), 1000);
		addEventListener('pagehide', () => this.flush(true));
		setInterval(() => this.#pull(), 3000);
	}

	#apply(k: string, v: string | null) {
		this.values[k] = v;
		if (v === null) localStorage.removeItem(k);
		else localStorage.setItem(k, v);
	}

	get(k: string): string | null {
		return this.values[k] ?? null;
	}

	set(k: string, v: string | null | undefined) {
		const val = v === undefined || v === '' ? null : v;
		if (this.values[k] === val) return;
		this.#apply(k, val);
	}

	json<T>(k: string, def: T): T {
		const v = this.values[k];
		if (v == null) return def;
		try {
			return JSON.parse(v) as T;
		} catch {
			return def;
		}
	}

	setJson(k: string, v: unknown) {
		this.set(k, JSON.stringify(v));
	}

	/** Sends changed keys to the server. */
	async flush(keepalive: boolean) {
		if (!this.keys.length) return;
		const set: Record<string, string | null> = {};
		let n = 0;
		for (const k of this.keys) {
			if (k === 'consoleTabs') continue; // sent as changes, see saveTabs
			const v = this.values[k] ?? null;
			if (v !== this.#last[k]) {
				set[this.#map[k]] = v;
				this.#last[k] = v;
				n++;
			}
		}
		if (n) this.#sending = Promise.all([this.#sending, post('savesettings', { set }, { keepalive }).catch(() => {})]);
		await this.#sending;
	}

	/** Saves this window's changes to the open tabs; the server merges them with other windows'. */
	saveTabs(change: { add: { id: string }[]; update: { id: string }[]; remove: string[] }) {
		const byId = new Map(this.json<{ id: string }[]>('consoleTabs', []).map((t) => [t.id, t]));
		for (const t of [...change.add, ...change.update]) byId.set(t.id, t);
		for (const id of change.remove) byId.delete(id);
		this.set('consoleTabs', JSON.stringify([...byId.values()]));
		const key = this.#map.consoleTabs;
		if (!key) return; // no store on the server
		this.#tabGen++;
		this.#tabBusy++;
		this.#tabSave = this.#tabSave
			.then(() => post('savetabs', { key, ...change }, { keepalive: true }))
			.catch(() => {})
			.finally(() => this.#tabBusy--);
	}

	/** Changes from other windows: applied to keys this window has not changed since it asked. */
	async #pull() {
		if (this.#pulling) return;
		this.#pulling = true;
		try {
			// Send own changes first, so the answer already has them.
			await this.flush(false);
			const asked = { ...this.#last };
			// -1: a tab change is still on its way, the answer may not have it.
			const tabGen = this.#tabBusy ? -1 : this.#tabGen;
			let s: SettingsReply;
			try {
				s = await get<SettingsReply>('settings');
			} catch {
				return;
			}
			if (!s?.settings) return;
			if (s.env) this.env = { ...this.env, ...s.env, browser: s.env.browser ?? this.env.browser };
			for (const k of this.keys) {
				const v = s.settings[this.#map[k]] ?? null;
				if (k === 'consoleTabs') {
					// An answer from before this window's last tab change is older than what it has.
					if (tabGen === this.#tabGen && v !== this.values[k]) this.#apply(k, v);
					continue;
				}
				// Changed here while the request was out (sent or not yet): the answer is older.
				if (v === this.#last[k] || this.#last[k] !== asked[k] || (this.values[k] ?? null) !== this.#last[k]) continue;
				this.#apply(k, v);
				this.#last[k] = v;
			}
		} finally {
			this.#pulling = false;
		}
	}

	/** Folder path key: case-insensitive on Windows and macOS (their file systems are), exact on Linux. */
	pk = (p: string) => (this.env.platform === 'win32' || this.env.platform === 'darwin' ? String(p).toLowerCase() : String(p));

	homeDir() {
		return this.get('homeDir') || localStorage.consoleCwd || localStorage.root || this.env.home || '';
	}

	get inElectron() {
		return /\bElectron\//.test(navigator.userAgent);
	}
}

export const settings = new Settings();
