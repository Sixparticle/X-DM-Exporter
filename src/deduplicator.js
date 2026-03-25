(function initDeduplicator(globalScope) {
  class Deduplicator {
    #seen = new Set();

    isNew(messageId) {
      if (!messageId || this.#seen.has(messageId)) {
        return false;
      }
      this.#seen.add(messageId);
      return true;
    }

    get count() {
      return this.#seen.size;
    }

    reset() {
      this.#seen.clear();
    }
  }

  const api = { Deduplicator };

  if (!globalScope.XDMExporter) {
    globalScope.XDMExporter = {};
  }
  globalScope.XDMExporter.Deduplicator = Deduplicator;

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
