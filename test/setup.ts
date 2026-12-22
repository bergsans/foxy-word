// CodeMirror measures text, which jsdom cannot do. Empty rectangles are enough
// for everything that does not depend on where a line happens to wrap.
const rect = { x: 0, y: 0, left: 0, right: 0, top: 0, bottom: 0, width: 0, height: 0, toJSON: () => ({}) };
Range.prototype.getBoundingClientRect ??= () => rect as DOMRect;
Range.prototype.getClientRects ??= () => [] as unknown as DOMRectList;
document.getSelection ??= () => null;
