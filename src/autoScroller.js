(function initAutoScroller(globalScope) {
  class AutoScroller {
    #container = null;
    #containerSource = 'none';
    #running = false;
    #lastScrollTop = -1;
    #stuckCount = 0;
    #noRangeCount = 0;
    #STEP = 300;
    #INTERVAL = 400;
    #STUCK_LIMIT = 5;
    #NO_RANGE_LIMIT = 15;
    #TOP_THRESHOLD = 5;
    #TOP_STABLE_LIMIT = 25;
    #topStableCount = 0;

    #isScrollable(node) {
      if (!node) {
        return false;
      }
      return node.scrollHeight > node.clientHeight + 2;
    }

    #resolveScrollContainer() {
      const base = globalScope.document.querySelector('[data-testid="dm-message-list"]');
      if (!base) {
        return { node: null, source: 'missing-dm-message-list' };
      }

      if (this.#isScrollable(base)) {
        return { node: base, source: 'dm-message-list' };
      }

      let cur = base.parentElement;
      while (cur && cur !== globalScope.document.body) {
        if (this.#isScrollable(cur)) {
          return { node: cur, source: 'ancestor-scrollable' };
        }
        cur = cur.parentElement;
      }

      const descendants = base.querySelectorAll('*');
      for (const el of descendants) {
        if (this.#isScrollable(el)) {
          return { node: el, source: 'descendant-scrollable' };
        }
      }

      return { node: base, source: 'dm-message-list-no-range' };
    }

    start(onScroll, onDone) {
      const resolved = this.#resolveScrollContainer();
      this.#container = resolved.node;
      this.#containerSource = resolved.source;

      if (!this.#container) {
        console.error('Cannot find dm-message-list container');
        return false;
      }

      this.#running = true;
      this.#noRangeCount = 0;

      // Ensure we start from the visual bottom so upward scrolling can load older messages.
      const maxScrollTop = Math.max(0, this.#container.scrollHeight - this.#container.clientHeight);
      if (maxScrollTop > 0) {
        this.#container.scrollTop = maxScrollTop;
      }

      this.#lastScrollTop = this.#container.scrollTop;
      this.#stuckCount = 0;
      this.#topStableCount = 0;
      if (typeof onScroll === 'function') {
        onScroll({
          phase: 'start',
          before: this.#container.scrollTop,
          after: this.#container.scrollTop,
          maxScrollTop,
          scrollHeight: this.#container.scrollHeight,
          clientHeight: this.#container.clientHeight,
          containerSource: this.#containerSource,
          containerTag: this.#container.tagName,
          containerTestId: this.#container.getAttribute?.('data-testid') || '',
          noRangeCount: this.#noRangeCount,
          stuckCount: this.#stuckCount
        });
      }
      // Wait one tick so X virtual list can settle after jump-to-bottom.
      globalScope.setTimeout(() => {
        if (!this.#running) {
          return;
        }
        this.#tick(onScroll, onDone);
      }, 150);

      return true;
    }

    stop() {
      this.#running = false;
    }

    isRunning() {
      return this.#running;
    }

    #tick(onScroll, onDone) {
      if (!this.#running || !this.#container) {
        return;
      }

      const maxScrollTop = Math.max(0, this.#container.scrollHeight - this.#container.clientHeight);
      if (maxScrollTop <= 0) {
        const refreshed = this.#resolveScrollContainer();
        if (refreshed.node && refreshed.node !== this.#container) {
          this.#container = refreshed.node;
          this.#containerSource = refreshed.source;
        }

        this.#noRangeCount += 1;

        if (typeof onScroll === 'function') {
          onScroll({
            phase: 'no-range',
            before: 0,
            after: 0,
            maxScrollTop: 0,
            scrollHeight: this.#container.scrollHeight,
            clientHeight: this.#container.clientHeight,
            containerSource: this.#containerSource,
            containerTag: this.#container.tagName,
            containerTestId: this.#container.getAttribute?.('data-testid') || '',
            noRangeCount: this.#noRangeCount,
            stuckCount: this.#stuckCount
          });
        }

        if (this.#noRangeCount >= this.#NO_RANGE_LIMIT) {
          this.#running = false;
          if (typeof onDone === 'function') {
            onDone({
              success: false,
              reason: 'no-scroll-range',
              containerSource: this.#containerSource,
              scrollHeight: this.#container.scrollHeight,
              clientHeight: this.#container.clientHeight
            });
          }
          return;
        }

        globalScope.setTimeout(() => {
          if (this.#running) {
            this.#tick(onScroll, onDone);
          }
        }, this.#INTERVAL);
        return;
      }

      this.#noRangeCount = 0;
      const before = this.#container.scrollTop;
      const target = Math.max(0, before - this.#STEP);
      this.#container.scrollTop = target;

      globalScope.setTimeout(() => {
        if (!this.#running || !this.#container) {
          return;
        }

        const after = this.#container.scrollTop;

        if (after > before + 100) {
          globalScope.setTimeout(() => {
            if (!this.#running) {
              return;
            }
            this.#tick(onScroll, onDone);
          }, 500);
          return;
        }

        if (typeof onScroll === 'function') {
          onScroll({
            phase: 'tick',
            before,
            after,
            maxScrollTop,
            scrollHeight: this.#container.scrollHeight,
            clientHeight: this.#container.clientHeight,
            containerSource: this.#containerSource,
            containerTag: this.#container.tagName,
            containerTestId: this.#container.getAttribute?.('data-testid') || '',
            noRangeCount: this.#noRangeCount,
            stuckCount: this.#stuckCount
          });
        }

        if (after === this.#lastScrollTop) {
          this.#stuckCount += 1;
        } else {
          this.#stuckCount = 0;
        }

        if (after <= this.#TOP_THRESHOLD && this.#stuckCount >= this.#STUCK_LIMIT) {
          this.#topStableCount += 1;
        } else {
          this.#topStableCount = 0;
        }
        this.#lastScrollTop = after;

        // Only consider completion when truly near top, otherwise keep waiting/retrying.
        if (after <= this.#TOP_THRESHOLD && this.#topStableCount >= this.#TOP_STABLE_LIMIT) {
          this.#running = false;
          if (typeof onDone === 'function') {
            onDone({ success: true, reason: 'reached-top' });
          }
          return;
        }

        this.#tick(onScroll, onDone);
      }, this.#INTERVAL);
    }
  }

  if (!globalScope.XDMExporter) {
    globalScope.XDMExporter = {};
  }
  globalScope.XDMExporter.AutoScroller = AutoScroller;

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { AutoScroller };
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
