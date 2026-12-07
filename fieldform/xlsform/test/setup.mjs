import { JSDOM } from 'jsdom';
import { createRequire } from 'module';
import path from 'path';
const dom = new JSDOM('<!doctype html><html><body></body></html>');
for (const k of ['DOMParser','XMLSerializer','Node','Element','Document','XPathResult','document','XMLDocument','Attr','Text','NodeFilter','CharacterData','ProcessingInstruction','Comment','DocumentFragment']) globalThis[k] ??= dom.window[k];
globalThis.__dirname = path.resolve('node_modules/@getodk/xforms-engine/dist');
globalThis.__filename = globalThis.__dirname + '/index.js';
globalThis.require = createRequire(import.meta.url);
