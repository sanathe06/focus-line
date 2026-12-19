// jsdom has no layout; CodeMirror measures text, so give ranges empty boxes.
const empty = () => ({ x: 0, y: 0, top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0, toJSON() {} }) as DOMRect;
const list = () => Object.assign([], { item: () => null }) as unknown as DOMRectList;
Range.prototype.getBoundingClientRect = empty;
Range.prototype.getClientRects = list;
