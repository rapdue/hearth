// UI language: English by default, German when the setting "lang" is "de". Messages live in
// web/messages/<lang>.json (Paraglide). `t.key(params)` reads the language from the settings, so
// every text in a template updates when the language changes.

import { m } from './paraglide/messages.js';
import { settings } from './settings.svelte';

export type Lang = 'en' | 'de';

export const lang = {
	get current(): Lang {
		return settings.get('lang') === 'de' ? 'de' : 'en';
	}
};

type Messages = typeof m;

export const t = new Proxy({} as Messages, {
	get(_, key: string) {
		const fn = (m as unknown as Record<string, (p?: object, o?: { locale: Lang }) => string>)[key];
		if (!fn) return () => key;
		return (params?: object) => fn(params ?? {}, { locale: lang.current });
	}
});
