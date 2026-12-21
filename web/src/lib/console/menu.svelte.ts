// The one pop-up of the console at a time: the "new console" menu of a folder, the sort menu or
// the colour picker of a section. Opened next to the element that was clicked.

export type MenuState =
	| { type: 'new'; cwd: string; anchor: HTMLElement }
	| { type: 'sort'; anchor: HTMLElement }
	| { type: 'color'; key: string; anchor: HTMLElement }
	| null;

class Menu {
	state = $state<MenuState>(null);
	/** Opens a menu, or closes it when the same one is open. */
	toggle(m: NonNullable<MenuState>) {
		const s = this.state;
		if (s && s.type === m.type && s.anchor === m.anchor) this.state = null;
		else this.state = m;
	}
	close() {
		this.state = null;
	}
}

export const menu = new Menu();
