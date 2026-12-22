// Pages in their own window. Such a window is opened with ?page=<id> and shows only that page; it
// holds a Web Lock while it lives, so the other windows know the page is taken (the browser drops
// the lock when the window closes or crashes).

const PREFIX = 'hearth-page:';

/** The page this window was opened for ('' = a main window, showing every page not taken). */
export const solo = typeof location === 'undefined' ? '' : new URLSearchParams(location.search).get('page') || '';

/** Web Locks need a secure context (localhost or https): without them pages stay in one window. */
export const canDetach = typeof navigator !== 'undefined' && !!navigator.locks;

export const pageUrl = (id: string) => '/?page=' + encodeURIComponent(id);

/** Opens the page's window; the desktop app brings an existing one to the front instead. */
export const openPageWindow = (id: string) => void window.open(pageUrl(id), 'hearth-page-' + id, 'popup,width=1100,height=750');

/** Holds the lock of this window's page for as long as the window lives. */
export function claimPage() {
	if (solo && canDetach) navigator.locks.request(PREFIX + solo, { mode: 'shared' }, () => new Promise(() => {}));
}

/** The pages that have a window of their own. */
export async function takenPages(): Promise<string[]> {
	if (!canDetach) return [];
	const held = (await navigator.locks.query()).held || [];
	return [...new Set(held.filter((l) => l.name?.startsWith(PREFIX)).map((l) => l.name!.slice(PREFIX.length)))].sort();
}
