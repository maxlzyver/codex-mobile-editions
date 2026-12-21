// Chromium on some Android 11 devices predates ES2022.
for (const proto of [Array.prototype, String.prototype]) if (!proto.at) {
  Object.defineProperty(proto, 'at', {value(i) { return this[i < 0 ? this.length + i : i]; }});
}
if (!Object.hasOwn) Object.hasOwn = (value,key) => Object.prototype.hasOwnProperty.call(value,key);
if (!Element.prototype.replaceChildren) Element.prototype.replaceChildren = function(...children) { this.textContent=''; this.append(...children); };
if (!String.prototype.replaceAll) String.prototype.replaceAll = function(from, to) {
  return from instanceof RegExp ? this.replace(from, to) : this.split(from).join(to);
};
