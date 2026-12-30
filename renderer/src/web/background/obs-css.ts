/** Recorded node of the page (rrweb): only what is read here. */
export interface RecordedNode {
  id: number;
  tagName?: string;
  attributes?: Record<string, unknown>;
  childNodes?: RecordedNode[];
}

// A declaration with no value.
const LOST = /[{;]\s*[\w-]+:\s*;/;
// The whole url(), quotes included: a data: image may have another url() inside.
const URLS = /url\(\s*(?:"([^"]*)"|'([^']*)'|([^"')\s]+))\s*\)/gi;
const NOT_RELATIVE = /^(?:[a-z][a-z\d+.-]*:|#|\/\/|$)/i;

export const absoluteUrls = (css: string, base: string): string =>
  css.replace(URLS, (all: string, double?: string, single?: string, bare?: string) => {
    const url = double ?? single ?? bare ?? '';
    return NOT_RELATIVE.test(url) ? all : `url("${new URL(url, base).href}")`;
  });

/** On the element in use while OBS records ("key" = focus ring): the page in OBS never has the focus. */
export const FOCUS_MARK = 'data-obs-focus';

export const focusRules = (css: string): string =>
  css
    .replace(/:focus-visible/g, `[${FOCUS_MARK}="key"]`)
    .replace(/:focus-within/g, `:is([${FOCUS_MARK}], :has([${FOCUS_MARK}]))`)
    .replace(/:focus(?![\w-])/g, `[${FOCUS_MARK}]`);

/**
 * Chromium reads back a shorthand that uses var() as empty when the rule also sets one of its parts, and rrweb records what
 * is read back: those sheets go with their original text. `source` gives it by node id ('' = unknown, stays as recorded).
 */
export function restoreCss(node: RecordedNode, source: (id: number) => string): void {
  const css = node.attributes?.['_cssText'];
  if (typeof css === 'string') node.attributes!['_cssText'] = focusRules((LOST.test(css) && source(node.id)) || css);
  for (const child of node.childNodes ?? []) restoreCss(child, source);
}
