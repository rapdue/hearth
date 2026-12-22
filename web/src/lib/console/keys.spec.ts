import { describe, expect, it } from 'vitest';
import type { IFunctionIdentifier, Terminal } from '@xterm/xterm';
import { KeyboardModes, WIN32_SHIFT_ENTER, type KeyEventLike } from './keys';

const key = (over: Partial<KeyEventLike> = {}): KeyEventLike => ({
	key: 'Enter',
	shiftKey: false,
	ctrlKey: false,
	altKey: false,
	metaKey: false,
	isComposing: false,
	...over
});

describe('KeyboardModes', () => {
	it('tracks the Kitty keyboard protocol stack and replies to queries', () => {
		const m = new KeyboardModes();
		expect(m.kittyFlags).toBe(0);
		expect(m.kittyQueryReply()).toBe('\x1b[?0u');

		m.pushKitty(1);
		expect(m.kittyFlags).toBe(1);
		expect(m.kittyQueryReply()).toBe('\x1b[?1u');

		m.pushKitty(5);
		expect(m.kittyFlags).toBe(5);
		m.setKitty(2, 2); // OR
		expect(m.kittyFlags).toBe(7);
		m.setKitty(4, 3); // AND NOT
		expect(m.kittyFlags).toBe(3);
		m.setKitty(1, 1); // replace
		expect(m.kittyFlags).toBe(1);

		m.popKitty();
		expect(m.kittyFlags).toBe(1);
		m.popKitty(5);
		expect(m.kittyFlags).toBe(0);
		m.popKitty(); // empty stack stays 0
		expect(m.kittyFlags).toBe(0);
	});

	it('keeps separate Kitty stacks for the main and alternate screens', () => {
		const m = new KeyboardModes();
		m.pushKitty(1);
		m.handleDecPrivateMode([1049], true);
		expect(m.kittyFlags).toBe(0);
		m.pushKitty(5);
		expect(m.kittyFlags).toBe(5);
		m.handleDecPrivateMode([1049], false);
		expect(m.kittyFlags).toBe(1);
		// Re-entering the alternate screen starts with an empty stack.
		m.handleDecPrivateMode([1049], true);
		expect(m.kittyFlags).toBe(0);
	});

	it('encodes Shift+Enter and Ctrl+Enter by protocol priority', () => {
		const m = new KeyboardModes();
		const shiftEnter = key({ shiftKey: true });
		const ctrlEnter = key({ ctrlKey: true });
		const ctrlShiftEnter = key({ ctrlKey: true, shiftKey: true });

		// Plain shell without protocols: leave Enter alone.
		expect(m.encodeEnter(key(), false)).toBeNull();
		expect(m.encodeEnter(shiftEnter, false)).toBeNull();
		expect(m.encodeEnter(ctrlEnter, false)).toBeNull();

		// Windows ConPTY shell: win32-input-mode encodes Shift+Enter for PSReadLine.
		m.handleDecPrivateMode([9001], true);
		expect(m.encodeEnter(shiftEnter, false)).toBe(WIN32_SHIFT_ENTER);
		expect(m.encodeEnter(ctrlEnter, false)).toBeNull();

		// AI CLI fallback (no Kitty / modifyOtherKeys): LF (Ctrl+J) inserts a newline.
		expect(m.encodeEnter(shiftEnter, true)).toBe('\n');

		// xterm modifyOtherKeys level 2 overrides the fallback.
		m.handleModifyOtherKeys([4, 2]);
		expect(m.encodeEnter(shiftEnter, true)).toBe('\x1b[27;2;13~');
		expect(m.encodeEnter(ctrlEnter, false)).toBe('\x1b[27;5;13~');
		expect(m.encodeEnter(ctrlShiftEnter, false)).toBe('\x1b[27;6;13~');

		// Kitty keyboard protocol takes highest priority (as when a CLI enables both).
		m.pushKitty(5);
		expect(m.encodeEnter(shiftEnter, true)).toBe('\x1b[13;2u');
		expect(m.encodeEnter(ctrlEnter, false)).toBe('\x1b[13;5u');
		expect(m.encodeEnter(ctrlShiftEnter, false)).toBe('\x1b[13;6u');

		// Returning to a shell prompt resets app modes but preserves ConPTY's win32-input-mode.
		m.resetAppModes();
		expect(m.kittyFlags).toBe(0);
		expect(m.modifyOtherKeys).toBe(0);
		expect(m.win32Input).toBe(true);
		expect(m.encodeEnter(shiftEnter, false)).toBe(WIN32_SHIFT_ENTER);
	});

	it('ignores plain Enter, Alt/Meta Enter, non-Enter keys and IME composition', () => {
		const m = new KeyboardModes();
		m.pushKitty(1);
		expect(m.encodeEnter(key(), true)).toBeNull();
		expect(m.encodeEnter(key({ shiftKey: true, altKey: true }), true)).toBeNull();
		expect(m.encodeEnter(key({ shiftKey: true, metaKey: true }), true)).toBeNull();
		expect(m.encodeEnter(key({ shiftKey: true, isComposing: true }), true)).toBeNull();
		expect(m.encodeEnter(key({ key: 'a', shiftKey: true }), true)).toBeNull();
	});

	it('wires xterm CSI handlers and lets non-Kitty modes pass through', () => {
		const handlers = new Map<string, (params: (number | number[])[]) => boolean>();
		const fakeTerm = {
			parser: {
				registerCsiHandler(id: IFunctionIdentifier, cb: (params: (number | number[])[]) => boolean) {
					handlers.set(`${id.prefix || ''}${id.final}`, cb);
					return { dispose() {} };
				}
			}
		} as unknown as Terminal;
		const replies: string[] = [];
		const m = new KeyboardModes();
		m.attach(fakeTerm, (s) => replies.push(s));

		expect(handlers.get('?u')!([])).toBe(true);
		expect(replies).toEqual(['\x1b[?0u']);

		expect(handlers.get('>u')!([5])).toBe(true);
		expect(handlers.get('?u')!([])).toBe(true);
		expect(replies).toEqual(['\x1b[?0u', '\x1b[?5u']);

		expect(handlers.get('<u')!([0])).toBe(true); // omitted param arrives as 0 in xterm
		expect(m.kittyFlags).toBe(0);

		// modifyOtherKeys and DEC private modes must return false so xterm still handles them.
		expect(handlers.get('>m')!([4, 2])).toBe(false);
		expect(m.modifyOtherKeys).toBe(2);
		expect(handlers.get('>m')!([4])).toBe(false);
		expect(m.modifyOtherKeys).toBe(0);

		expect(handlers.get('?h')!([9001, 1004])).toBe(false);
		expect(m.win32Input).toBe(true);
		expect(handlers.get('?l')!([9001])).toBe(false);
		expect(m.win32Input).toBe(false);
	});
});
