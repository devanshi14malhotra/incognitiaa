// Runs in the page itself. Some sites open a file picker that is not part of the page, where the
// extension cannot see it. This adds it, hidden, so the chosen file is checked. It reads nothing.
(() => {
  for (const name of ["click", "showPicker"]) {
    const original = HTMLInputElement.prototype[name];
    HTMLInputElement.prototype[name] = function (...args) {
      if (this.type === "file" && !this.isConnected) { this.hidden = true; document.documentElement.append(this); }
      return original.apply(this, args);
    };
  }
})();
