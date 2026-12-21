// Server actions the console views share.
import { post } from '#lib/api.js';

/** Opens a folder in the file manager (Explorer, Finder …). */
export const revealPath = (path: string) => post('reveal', { path }).catch((e) => console.warn('reveal', e));
/** Opens a file or folder in VS Code (optionally at a line). */
export const openInEditor = (path: string, line = 0) => post('openeditor', { path, line }).catch((e) => console.warn('openeditor', e));
