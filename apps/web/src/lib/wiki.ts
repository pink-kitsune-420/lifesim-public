declare const __WIKI__: boolean;

/** The wiki's pages lie beside a game built with `npm run build`. The single file and the development server have none. */
export const hasWiki = import.meta.env.PROD && __WIKI__ && globalThis.location?.protocol !== 'file:';
