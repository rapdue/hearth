// Tracks keyboard protocol modes negotiated by the program running in xterm.js and encodes
// modified Enter keys (especially Shift+Enter) that xterm.js 5.x otherwise flattens to plain CR.
//
// Protocols tracked from PTY output (CSI sequences):
// - Kitty keyboard protocol: CSI ? u (query), CSI > flags u (push), CSI = flags [; mode] u (set),
//   CSI < count u (pop), with separate stacks for the main and alternate screen.
// - xterm modifyOtherKeys: CSI > 4 ; mode m (mode 2 encodes modified keys as CSI 27;mod;code~).
// - ConPTY win32-input-mode: CSI ? 9001 h/l (lets Shift+Enter insert a newline in PowerShell).

import type { Terminal } from '@xterm/xterm';

export type KeyEventLike = Pick<KeyboardEvent, 'key' | 'shiftKey' | 'ctrlKey' | 'altKey' | 'metaKey' | 'isComposing'>;

/** Win32 KEY_EVENT_RECORD for Shift+Enter (VK_RETURN=13, scancode=28, CR=13, SHIFT_PRESSED=16), down + up. */
export const WIN32_SHIFT_ENTER = '\x1b[13;28;13;1;16;1_\x1b[13;28;13;0;16;1_';

const MAX_STACK = 64;
const ALT_MODES = new Set([47, 1047, 1049]);

const num = (v: number | number[] | undefined, fallback = 0) => (typeof v === 'number' && v >= 0 ? v : fallback);

export class KeyboardModes {
	#main: number[] = [];
	#alt: number[] = [];
	#inAlt = false;
	#modifyOtherKeys = 0;
	#win32Input = false;

	get #stack() {
		return this.#inAlt ? this.#alt : this.#main;
	}

	/** Current Kitty keyboard protocol enhancement flags (0 = disabled). */
	get kittyFlags() {
		const s = this.#stack;
		return s.length ? s[s.length - 1] : 0;
	}

	/** Current xterm modifyOtherKeys level (0, 1 or 2). */
	get modifyOtherKeys() {
		return this.#modifyOtherKeys;
	}

	/** Whether ConPTY requested DECSET 9001 (win32-input-mode). */
	get win32Input() {
		return this.#win32Input;
	}

	/** Resets all protocol state (terminal reset, fresh connection, exit). */
	reset() {
		this.#main = [];
		this.#alt = [];
		this.#inAlt = false;
		this.#modifyOtherKeys = 0;
		this.#win32Input = false;
	}

	/** Resets app-level modes when returning to a shell prompt, keeping ConPTY's win32-input-mode. */
	resetAppModes() {
		this.#main = [];
		this.#alt = [];
		this.#inAlt = false;
		this.#modifyOtherKeys = 0;
	}

	/** CSI > flags u: push enhancement flags onto the active screen's stack. */
	pushKitty(flags = 0) {
		const s = this.#stack;
		if (s.length >= MAX_STACK) s.shift();
		s.push(flags & 0x1f);
	}

	/** CSI = flags ; mode u: set (1), OR (2) or AND NOT (3) flags on the top of the stack. */
	setKitty(flags = 0, mode = 1) {
		const s = this.#stack;
		const f = flags & 0x1f;
		const cur = s.length ? s[s.length - 1] : 0;
		const next = mode === 2 ? cur | f : mode === 3 ? cur & ~f : f;
		if (s.length) s[s.length - 1] = next;
		else s.push(next);
	}

	/** CSI < count u: pop entries from the active screen's stack. */
	popKitty(count = 1) {
		const s = this.#stack;
		const n = Math.max(1, count);
		s.splice(Math.max(0, s.length - n), n);
	}

	/** CSI ? u response: reports the active screen's current Kitty flags. */
	kittyQueryReply() {
		return `\x1b[?${this.kittyFlags}u`;
	}

	/** CSI > 4 ; mode m (or CSI > m to reset). */
	handleModifyOtherKeys(params: (number | number[])[]) {
		if (params.length === 0 || (params.length === 1 && params[0] === 0)) {
			this.#modifyOtherKeys = 0;
		} else if (params[0] === 4) {
			this.#modifyOtherKeys = params.length > 1 ? num(params[1], 0) : 0;
		}
	}

	/** DECSET/DECRST (? h / ? l): track alternate screen (separate Kitty stack) and win32-input-mode (9001). */
	handleDecPrivateMode(params: (number | number[])[], enable: boolean) {
		for (const p of params) {
			if (typeof p !== 'number') continue;
			if (p === 9001) this.#win32Input = enable;
			else if (ALT_MODES.has(p)) {
				if (enable) {
					this.#inAlt = true;
					this.#alt = [];
				} else {
					this.#inAlt = false;
				}
			}
		}
	}

	/** Attaches CSI listeners to an xterm.js Terminal. `reply` is called for live CSI ? u queries. */
	attach(term: Terminal, reply: (seq: string) => void) {
		const p = term.parser;
		p.registerCsiHandler({ prefix: '?', final: 'u' }, () => {
			reply(this.kittyQueryReply());
			return true;
		});
		p.registerCsiHandler({ prefix: '>', final: 'u' }, (params) => {
			this.pushKitty(num(params[0], 0));
			return true;
		});
		p.registerCsiHandler({ prefix: '=', final: 'u' }, (params) => {
			this.setKitty(num(params[0], 0), params.length > 1 ? num(params[1], 1) : 1);
			return true;
		});
		p.registerCsiHandler({ prefix: '<', final: 'u' }, (params) => {
			this.popKitty(num(params[0], 1));
			return true;
		});
		p.registerCsiHandler({ prefix: '>', final: 'm' }, (params) => {
			this.handleModifyOtherKeys(params);
			return false;
		});
		p.registerCsiHandler({ prefix: '?', final: 'h' }, (params) => {
			this.handleDecPrivateMode(params, true);
			return false;
		});
		p.registerCsiHandler({ prefix: '?', final: 'l' }, (params) => {
			this.handleDecPrivateMode(params, false);
			return false;
		});
	}

	/**
	 * Encodes modified Enter keys for the active protocol, or null to let xterm.js handle the key.
	 * `agent`: whether an AI coding CLI is running in the tab (used as fallback when no protocol is active).
	 */
	encodeEnter(e: KeyEventLike, agent: boolean): string | null {
		if (e.key !== 'Enter' || e.isComposing || e.altKey || e.metaKey) return null;
		if (!e.shiftKey && !e.ctrlKey) return null;
		const mod = 1 + (e.shiftKey ? 1 : 0) + (e.ctrlKey ? 4 : 0);
		if (this.kittyFlags > 0) return `\x1b[13;${mod}u`;
		if (this.#modifyOtherKeys === 2) return `\x1b[27;${mod};13~`;
		// Without an explicit protocol, only remap plain Shift+Enter.
		if (!e.shiftKey || e.ctrlKey) return null;
		// AI CLIs universally treat LF (Ctrl+J) as newline without submitting.
		if (agent) return '\n';
		// Windows ConPTY shells (PowerShell / PSReadLine): Win32 Shift+Enter inserts a newline.
		if (this.#win32Input) return WIN32_SHIFT_ENTER;
		return null;
	}
}
