// One console tab: an xterm.js terminal connected to a pty on the server (/ws/pty). The pty keeps
// running when the page closes; reconnecting replays its scrollback. The tab also notices which
// AI CLI runs in it and whether it is working.

import { Terminal } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import '@xterm/xterm/css/xterm.css';
import './fonts/fonts.css';
import { agentOfCommand, detectInOutput, detectInTitle, isAgent, isShellTitle } from '#lib/agents.js';
import { t } from '#lib/i18n.svelte.js';
import { settings } from '#lib/settings.svelte.js';
import { THEMES, resolveTheme } from '#lib/themes.js';
import { KeyboardModes } from './keys.js';

export type TabStatus = 'conn' | 'on' | 'off' | 'err';

/** What the tab needs from the console around it. */
export interface TabHost {
	isActive(tab: Tab): boolean;
	/** false: the tab's page is shown in another window, which decides the pty's size. */
	owns(tab: Tab): boolean;
	/** Size of the active terminal, for a tab connecting in the background. */
	activeSize(): { cols: number; rows: number } | null;
	saveMeta(): void;
	notify(tab: Tab, msg: string): void;
	fetchInfo(dir: string): void;
	paste(tab: Tab): void;
	/** The AI CLI in the tab works in another folder now. create: a section may be opened for it. */
	follow(tab: Tab, dir: string, create: boolean): void;
	/** A new process was started in the tab: it is shown in its start folder again. */
	home(tab: Tab): void;
	/** The same questions got another id: their page stays open. */
	askMoved(from: number, to: number): void;
}

/** Questions of the AI CLI, answered on their own page instead of in the terminal. */
export type Ask = { id: number; questions: { title: string; body: string; recommendation: string }[] };

/** Open questions as they are saved with their tab, to be there again after a restart. */
export type SavedAsk = { questions: Ask['questions']; drafts: string[] };
// Ids of saved questions: below zero, the server's are above.
let savedIds = 0;
// Control characters could end the paste early and run what follows.
const plain = (s: string) => s.replace(/[\x00-\x08\x0b-\x1f\x7f-\x9f]/g, '');

export type TabMeta = {
	ask?: SavedAsk;
	id: string;
	cwd: string;
	shell: string;
	title: string;
	customTitle?: boolean;
	kind?: string;
	unread?: boolean;
	doneAt?: number;
	resume?: string;
	/** Its AI CLI reported a new conversation without a prompt: nothing to resume. */
	blank?: boolean;
	/** The AI CLI was started without permission prompts. */
	yolo?: boolean;
	/** Folder of the section the tab moved to with its AI CLI ('' = the one it was started in). */
	moved?: string;
};

// Links printed by programs (OSC 8, e.g. gh or git): open directly, without xterm's confirm and
// its blank window first, which the desktop app blocks. Only http(s); the app hands them to the browser.
const linkHandler = {
	allowNonHttpProtocols: false,
	activate: (_e: MouseEvent, uri: string) => {
		if (/^https?:\/\//i.test(uri)) window.open(uri, '_blank', 'noopener');
	}
};

const ANSI = /\x1b\[[0-9;?]*[a-zA-Z]/g;
const ANSI_OSC = /\x1b\[[0-9;?]*[a-zA-Z]|\x1b\][^\x07\x1b]*(\x07|\x1b\\)/g;
const PROMPT = /(?:^|\r|\n)(?:PS )?[A-Z]:\\[^\r\n>]*>\s*$/;

// The fallbacks only matter if the shipped font fails to load.
const FONT = '"Hearth Mono", "Cascadia Mono", Consolas, "Courier New", monospace';
export const FONT_SIZES = [11, 12, 13, 14, 15, 16, 18, 20];

/** The font picked in the settings, else the shipped one (also when the picked one is not installed). */
export function termFont() {
	const own = (settings.get('consoleFont') || '').replace(/["\\]/g, '').trim();
	const size = Number(settings.get('consoleFontSize'));
	return { fontFamily: own ? `"${own}", ${FONT}` : FONT, fontSize: FONT_SIZES.includes(size) ? size : 13 };
}

export class Tab {
	readonly id: string;
	/** Where the tab was started: its shell starts, and an AI session resumes, there. */
	readonly cwd: string;
	readonly shell: string;
	moved = $state('');
	title = $state('');
	customTitle = $state(false);
	/** The AI CLI running in the tab ('' = a shell). */
	kind = $state('');
	unread = $state(false);
	doneAt = $state(0);
	working = $state(false);
	status = $state<TabStatus>('conn');
	/** The connection dropped (e.g. standby); the pty on the server runs on. */
	lost = $state(false);
	/** Seconds of the current run, while working. */
	runSec = $state(0);
	resume: string;
	blank = false;
	readonly yolo: boolean;
	/** Open questions of the AI CLI, and what the user has typed so far. */
	ask = $state.raw<Ask | null>(null);
	drafts = $state<string[]>([]);
	/** No call waits for the answers any more (restart): they are typed into the session. */
	askLost = $state(false);
	/** A shell prompt is in front, not an AI CLI. */
	#atShell = false;
	#waiting = false;

	readonly el: HTMLDivElement;
	readonly term: Terminal;
	readonly fit: FitAddon;
	ws: WebSocket | null = null;
	pendingInput = '';
	/** Connected while another window shows this tab: the pty kept its size and drew nothing anew. */
	watching = false;
	#host: TabHost;
	/** Not started yet: the user is asked first whether the CLI's hooks may be added. */
	held = $state(false);
	#autoResume: string;
	#live = false;
	/** The AI CLI reports its state through hooks: its output is not judged then. */
	#hooked = false;
	#kindAt = 0;
	#tries = 0;
	#cmdBuf = '';
	#keys = new KeyboardModes();
	#replaying = false;
	#timers: Record<string, ReturnType<typeof setTimeout> | undefined> = {};
	#disposed = false;

	constructor(host: TabHost, parent: HTMLElement, m: TabMeta, restored: boolean) {
		this.#host = host;
		this.id = m.id;
		this.cwd = m.cwd;
		this.moved = m.moved || '';
		this.shell = m.shell;
		this.title = m.title;
		this.customTitle = !!m.customTitle;
		// A tab opened as an AI CLI is that CLI, whatever its output or title mention.
		this.kind = isAgent(m.shell) ? m.shell : m.kind || '';
		this.unread = !!m.unread;
		this.doneAt = m.doneAt || 0;
		this.resume = m.resume || '';
		this.blank = !!m.blank;
		this.yolo = !!m.yolo;
		if (m.ask) this.#restoreAsk(m.ask);
		// A restored AI CLI tab picks up its last session when its pty is gone.
		// Not for a blank one: the folder's last conversation is then another tab's or an older one.
		this.#autoResume = restored && !this.resume && !this.blank && this.kind ? '__last__' : '';

		this.el = document.createElement('div');
		this.el.className = 'pane';
		this.el.dataset.tab = this.id;
		parent.appendChild(this.el);
		this.term = new Terminal({
			linkHandler,
			cursorBlink: true,
			...termFont(),
			// More than 1 leaves gaps in Powerline segments and box drawings.
			lineHeight: 1,
			theme: THEMES[resolveTheme(settings.get('theme'))].xterm
		});
		this.fit = new FitAddon();
		this.term.loadAddon(this.fit);
		this.term.open(this.el);
		this.#measureWithFont();
		this.#wire();
	}

	// xterm measures its cells when it opens, maybe before the font has arrived: measure again then.
	async #measureWithFont() {
		if (document.fonts.check('13px "Hearth Mono"')) return;
		await document.fonts.load('13px "Hearth Mono"').catch(() => {});
		if (this.#disposed) return;
		// Only a changed value makes xterm measure.
		this.term.options.fontFamily = 'monospace';
		this.term.options.fontFamily = termFont().fontFamily;
		if (this.#host.isActive(this)) this.fitNow();
	}

	/** Folder of the section the tab is shown in. With the setting off, always the start folder. */
	get dir() {
		return (settings.get('autoMove') === '1' && this.moved) || this.cwd;
	}

	get meta(): TabMeta {
		return { id: this.id, cwd: this.cwd, shell: this.shell, title: this.title, customTitle: this.customTitle, kind: this.kind, unread: this.unread, doneAt: this.doneAt, resume: this.resume, blank: this.blank, moved: this.moved, yolo: this.yolo, ask: this.ask ? { questions: this.ask.questions, drafts: [...this.drafts] } : undefined };
	}

	#restoreAsk(saved: SavedAsk) {
		this.ask = { id: --savedIds, questions: saved.questions };
		this.drafts = saved.questions.map((_, i) => saved.drafts[i] || '');
		this.askLost = true;
	}

	/** Saves what was typed, once the typing pauses. */
	draftChanged() {
		clearTimeout(this.#timers.draft);
		this.#timers.draft = setTimeout(() => this.#host.saveMeta(), 400);
	}

	/** Takes over what another window saved about this tab. */
	apply(m: TabMeta) {
		this.title = m.title;
		this.moved = m.moved || '';
		this.customTitle = !!m.customTitle;
		this.kind = isAgent(this.shell) ? this.shell : m.kind || '';
		this.unread = !!m.unread;
		this.doneAt = m.doneAt || 0;
		this.resume = m.resume || '';
		this.blank = !!m.blank;
		// What is typed here counts in the window that shows the tab.
		if (this.#host.owns(this)) return;
		if (m.ask) this.#restoreAsk(m.ask);
		else this.ask = null;
	}

	#setKind(k: string) {
		if (this.kind === k) return;
		this.kind = k;
		// The conversation belonged to the CLI before.
		this.resume = '';
		this.blank = false;
		this.#kindAt = Date.now();
		this.#host.saveMeta();
	}

	// Output, the bell and the notification codes only count while no hooks report.
	#signal(msg: string) {
		if (this.#live && !this.#hooked) this.#host.notify(this, msg);
	}

	#unhook() {
		this.#hooked = false;
		clearTimeout(this.#timers.quiet);
	}

	// An interrupted turn reports no end: without output for this long it is over.
	#watchQuiet() {
		clearTimeout(this.#timers.quiet);
		this.#timers.quiet = setTimeout(() => (this.working = false), 15000);
	}

	#onState(state: string, replay: boolean) {
		clearTimeout(this.#timers.idle);
		clearTimeout(this.#timers.wt);
		clearTimeout(this.#timers.quiet);
		this.#hooked = state !== 'end';
		this.#waiting = state === 'waiting';
		if (state !== 'end') this.#atShell = false;
		this.working = state === 'working';
		if (this.working) this.#watchQuiet();
		else if (!replay && state === 'waiting') this.#host.notify(this, t.notify_waiting());
		else if (!replay && state === 'done') this.#host.notify(this, t.notify_done());
	}

	#wire() {
		const term = this.term;
		this.#keys.attach(term, (seq) => {
			if (!this.#replaying && !this.watching) this.send({ type: 'input', data: seq });
		});
		term.attachCustomKeyEventHandler((e) => {
			const enter = this.#keys.encodeEnter(e, isAgent(this.kind));
			if (enter !== null) {
				if (e.type === 'keydown') {
					e.preventDefault();
					clearTimeout(this.#timers.idle);
					if (term.buffer.active.viewportY !== term.buffer.active.baseY) term.scrollToBottom();
					this.send({ type: 'input', data: enter });
				}
				return false;
			}
			if (e.type !== 'keydown') return true;
			const k = e.key.toLowerCase();
			if (e.ctrlKey && k === 'c' && (e.shiftKey || term.hasSelection())) {
				if (term.hasSelection()) navigator.clipboard?.writeText(term.getSelection());
				return false;
			}
			if (e.ctrlKey && k === 'v') {
				if (e.shiftKey) this.#host.paste(this);
				return false; // plain Ctrl+V: the browser's paste event delivers the text
			}
			return true;
		});
		this.el.addEventListener('contextmenu', (e) => {
			e.preventDefault();
			if (term.hasSelection()) {
				navigator.clipboard?.writeText(term.getSelection());
				term.clearSelection();
			} else this.#host.paste(this);
		});
		term.onTitleChange((title) => {
			// CLIs put their current topic in the title, which may name another CLI: only a shell
			// without a known one is detected this way.
			if (!this.#live || isAgent(this.shell)) return;
			if (!this.kind) this.#setKind(detectInTitle(title));
			else if (isShellTitle(title)) this.#setKind('');
		});
		term.onBell(() => this.#signal(t.notify_signal()));
		term.parser.registerOscHandler(9, (d) => {
			// 9;9 is the shell telling its folder, not a notification.
			if (d.startsWith('9;')) {
				this.#atShell = true;
				return true;
			}
			this.#signal(d || t.notify_done());
			return true;
		});
		term.parser.registerOscHandler(777, (d) => {
			this.#signal(d.split(';').pop() || t.notify_done());
			return true;
		});
		term.onData((data) => {
			clearTimeout(this.#timers.idle);
			if (!this.kind) {
				// A typed command that starts an AI CLI.
				for (const ch of data) {
					if (ch === '\r' || ch === '\n') {
						const k = agentOfCommand(this.#cmdBuf);
						if (k) this.#setKind(k);
						this.#cmdBuf = '';
					} else if (ch === '\x7f' || ch === '\b') this.#cmdBuf = this.#cmdBuf.slice(0, -1);
					else if (ch === '\x03' || ch === '\x15') this.#cmdBuf = '';
					else if (ch >= ' ' && ch.length === 1) this.#cmdBuf += ch;
				}
			}
			this.send({ type: 'input', data });
		});
		term.onResize(({ cols, rows }) => {
			if (this.#host.isActive(this) && this.el.clientWidth > 50) this.send({ type: 'resize', cols, rows });
		});
	}

	send(msg: object) {
		if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify(msg));
	}

	/** Fits the terminal to its pane (only while visible). */
	fitNow() {
		if (this.el.clientWidth > 50) this.fit.fit();
	}

	scrollEnd() {
		this.term.scrollToBottom();
		const vp = this.el.querySelector<HTMLElement>('.xterm-viewport');
		if (vp) vp.scrollTop = vp.scrollHeight;
	}

	// Output counts as work ("running" / "done") only once the tab is live: after (re)connecting, the
	// replayed scrollback, a restarted shell's banner and an AI CLI redrawing its screen are not work.
	// Live = 1.5 s without output after the connection opened, at the latest after 10 s.
	#settle(data = false) {
		clearTimeout(this.#timers.lt);
		if (!data) {
			clearTimeout(this.#timers.ltMax);
			this.#timers.ltMax = setTimeout(() => {
				clearTimeout(this.#timers.lt);
				this.#live = true;
			}, 10000);
		}
		this.#timers.lt = setTimeout(() => {
			clearTimeout(this.#timers.ltMax);
			this.#live = true;
		}, 1500);
	}

	connect(restart = false) {
		if (this.#disposed || this.held) return;
		if (this.ws) {
			this.ws.onclose = null;
			this.ws.close();
		}
		const active = this.#host.isActive(this);
		if (active) this.fitNow();
		const size = active ? { cols: this.term.cols, rows: this.term.rows } : this.#host.activeSize() || { cols: 100, rows: 30 };
		this.status = 'conn';
		this.#live = false;
		this.#replaying = false;
		this.#unhook();
		for (const k of ['idle', 'lt', 'ltMax', 'retry']) clearTimeout(this.#timers[k]);
		const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
		const sh = isAgent(this.kind) ? this.kind : this.shell;
		const res = this.resume || (!restart && this.#autoResume ? this.#autoResume : '');
		const q = new URLSearchParams({ id: this.id, cwd: this.cwd, shell: sh, cols: String(size.cols), rows: String(size.rows) });
		if (res) q.set('resume', res);
		// Only for the CLI the tab was opened as, not one typed into it later.
		if (this.yolo && sh === this.shell) q.set('yolo', '1');
		if (restart) q.set('restart', '1');
		this.watching = !this.#host.owns(this);
		if (this.watching) q.set('bg', '1');
		const ws = new WebSocket(`${proto}//${location.host}/ws/pty?${q}`);
		this.ws = ws;
		ws.onopen = () => {
			if (this.pendingInput) {
				const cmd = this.pendingInput;
				this.pendingInput = '';
				setTimeout(() => ws.readyState === 1 && ws.send(JSON.stringify({ type: 'input', data: cmd })), 1500);
			}
			this.status = 'on';
			this.lost = false;
			this.#tries = 0;
			this.#settle();
			if (this.#host.isActive(this)) this.term.focus();
		};
		ws.onmessage = (e) => this.#onMessage(JSON.parse(e.data));
		ws.onclose = () => {
			if (this.status === 'off') return;
			this.status = 'err';
			this.lost = true;
			this.working = false;
			this.#timers.retry = setTimeout(() => this.reconnect(), Math.min(1000 * 2 ** this.#tries++, 10000));
		};
		this.#host.fetchInfo(this.cwd);
	}

	/** Attaches again after a dropped connection; nothing is ended. */
	reconnect() {
		if (!this.lost || this.status === 'conn') return;
		// Should the server be gone, an AI CLI picks up its session, as after a reload.
		if (isAgent(this.kind) && !this.resume) this.#autoResume = this.blank ? '' : '__last__';
		this.connect();
	}

	#onMessage(m: { type: string; cols?: number; rows?: number; fresh?: boolean; data?: string; code?: number; state?: string; replay?: boolean; cli?: string; dir?: string; create?: boolean; ask?: Ask | null; status?: string; conversation?: string }) {
		const fits = (m.cols || 0) > 20 && (m.rows || 0) > 5;
		if (m.type === 'resize') {
			if (fits)
				try {
					this.term.resize(m.cols!, m.rows!);
				} catch {
					/* disposed */
				}
		} else if (m.type === 'init') {
			// The scrollback follows: without this a reconnect would show it twice.
			if (!m.fresh) this.term.reset();
			// A new pty has no call waiting; the questions of a running one are sent again.
			if (m.fresh) {
				this.#atShell = false;
				this.#waiting = false;
				if (this.ask) this.askLost = true;
			}
			this.#keys.reset();
			this.#replaying = false;
			if (fits)
				try {
					this.term.resize(m.cols!, m.rows!);
				} catch {
					/* disposed */
				}
			// A size fitted while the socket was still connecting never reached the pty (a tab opened
			// from the git, files or empty view): fit again, which sends it.
			if (this.#host.isActive(this)) this.fitNow();
			if (m.fresh) {
				// A new process works in the tab's own folder, wherever the one before had gone.
				if (this.moved) this.#host.home(this);
				const k = isAgent(this.shell) ? this.shell : '';
				if (this.kind !== k || this.unread) {
					this.kind = k;
					this.unread = false;
					this.#host.saveMeta();
				}
			}
		} else if (m.type === 'state') {
			// The hook names its CLI: nothing to guess.
			if (isAgent(m.cli)) this.#setKind(m.cli);
			// Its hooks run, so they are trusted: the hint about that is not needed (any more).
			if (m.cli === 'codex' && settings.get('codexHooksOk') !== '1') settings.set('codexHooksOk', '1');
			this.#onState(m.state || '', !!m.replay);
		} else if (m.type === 'questions') {
			const ask = m.ask || null;
			if (ask) {
				// The same questions again after a reconnect or reload: keep what was typed.
				if (JSON.stringify(ask.questions) !== JSON.stringify(this.ask?.questions)) this.drafts = ask.questions.map(() => '');
				else this.#host.askMoved(this.ask!.id, ask.id);
				this.ask = ask;
				this.askLost = false;
				if (!m.replay) this.#host.notify(this, t.notify_questions());
			} else if (m.status === 'closed') {
				// Not answered, the session just ended: they stay with the tab.
				this.askLost = !!this.ask;
			} else this.ask = null;
			this.#host.saveMeta();
		} else if (m.type === 'conversation') {
			// What a restart, or a start after the server was gone, resumes.
			const id = m.conversation || '';
			if (m.cli === this.kind && (this.resume !== id || this.blank !== !id)) {
				this.resume = id;
				this.blank = !id;
				this.#host.saveMeta();
			}
		} else if (m.type === 'folder') {
			this.#host.follow(this, m.dir!, !!m.create);
		} else if (m.type === 'data') {
			const data = m.data || '';
			if (!this.#live) this.#settle(true);
			const wasLive = this.#live;
			const isReplay = !!m.replay;
			if (isReplay) this.#replaying = true;
			this.term.write(data, () => {
				if (isReplay) this.#replaying = false;
				if (!wasLive && this.#host.isActive(this)) this.scrollEnd();
			});
			if (wasLive) {
				if (!this.kind) {
					const k = detectInOutput(data);
					if (k) this.#setKind(k);
				} else if (!isAgent(this.shell) && Date.now() - this.#kindAt > 1500 && PROMPT.test(data.replace(ANSI_OSC, ''))) {
					// Back at the shell prompt: the AI CLI has ended.
					this.#cmdBuf = '';
					this.#keys.resetAppModes();
					this.#setKind('');
					this.#unhook();
				}
			}
			const plain = data.replace(ANSI, '').trim();
			if (this.#hooked) {
				if (this.working && plain.length > 2) this.#watchQuiet();
				return;
			}
			if (this.#live && plain.length > 2) {
				this.working = true;
				clearTimeout(this.#timers.wt);
				this.#timers.wt = setTimeout(() => (this.working = false), 1500);
			}
			if (this.#live && (!this.#host.isActive(this) || document.hidden) && plain.length > 8) {
				clearTimeout(this.#timers.idle);
				this.#timers.idle = setTimeout(() => this.#host.notify(this, t.notify_waiting()), 2500);
			}
		} else if (m.type === 'exit') {
			clearTimeout(this.#timers.idle);
			clearTimeout(this.#timers.wt);
			this.working = false;
			this.#keys.reset();
			this.#unhook();
			this.status = 'off';
			this.term.writeln(`\r\n\x1b[90m${t.process_exited_line({ code: String(m.code) })}\x1b[0m`);
			this.#host.notify(this, t.notify_exited());
		}
	}

	/** Starts the shell (or AI CLI) of the tab again. */
	restart() {
		this.kind = isAgent(this.shell) ? this.shell : '';
		this.moved = '';
		// A shell tab starts its shell again, not the CLI typed into it.
		if (!isAgent(this.shell)) this.resume = '';
		this.lost = false;
		this.#keys.reset();
		this.term.reset();
		this.connect(true);
	}

	/** Sends the answers to the open questions; dismiss: none. false: nobody there to take them. */
	answer(dismiss = false) {
		if (!this.ask) return false;
		if (this.askLost) return this.#answerLost(dismiss);
		if (this.ws?.readyState !== 1) return false;
		this.send({ type: 'answer', askId: this.ask.id, answers: dismiss ? null : [...this.drafts] });
		return true;
	}

	#answerLost(dismiss: boolean) {
		if (!dismiss) {
			// Only into a running program that takes a paste as one text, and not into its permission prompt.
			if (this.ws?.readyState !== 1 || this.#atShell || this.#waiting || !this.term.modes.bracketedPasteMode) return false;
			const text = this.ask!.questions.map((q, i) => `${i + 1}. ${q.title}\nAnswer: ${this.drafts[i]?.trim() || '(left open)'}`).join('\n\n');
			this.term.paste(plain(`My answers to the questions you asked in Hearth before the restart:\n\n${text}`));
			// On its own: together with the paste it would be a line break in it.
			setTimeout(() => this.send({ type: 'input', data: '\r' }), 300);
		}
		this.ask = null;
		this.#host.saveMeta();
		return true;
	}

	/** Closes the connection and the terminal; the pty keeps running unless the caller kills it. */
	dispose() {
		this.#disposed = true;
		for (const k of Object.keys(this.#timers)) clearTimeout(this.#timers[k]);
		if (this.ws) {
			this.ws.onclose = null;
			this.ws.close();
		}
		this.term.dispose();
		this.el.remove();
	}
}
