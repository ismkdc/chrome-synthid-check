(function (root) {
  'use strict';

  class CheckQueue {
    constructor({ maxPending = 3, ttlMs = 90_000, now = Date.now } = {}) {
      this.maxPending = maxPending;
      this.ttlMs = ttlMs;
      this.now = now;
      this.pending = [];
      this.current = null;
    }

    enqueue(item) {
      const existing = this.findByKey(item.key);
      if (existing) {
        return { accepted: true, item: existing.item, position: 0, duplicate: true };
      }
      if (this.pending.length >= this.maxPending) {
        return { accepted: false, reason: 'full' };
      }
      const entry = Object.assign({}, item);
      if (entry.createdAt === undefined) entry.createdAt = this.now();
      this.pending.push(entry);
      return {
        accepted: true,
        item: entry,
        position: this.pending.length,
        duplicate: false
      };
    }

    findByKey(key) {
      if (this.current && this.current.key === key) return { item: this.current, state: 'active' };
      const pending = this.pending.find((entry) => entry.key === key);
      return pending ? { item: pending, state: 'pending' } : null;
    }

    startNext(now = this.now()) {
      if (this.current) return { item: this.current, expired: [] };
      const expired = [];
      while (this.pending.length > 0) {
        const entry = this.pending.shift();
        if (now - entry.createdAt > this.ttlMs) {
          expired.push(entry);
          continue;
        }
        this.current = entry;
        return { item: entry, expired };
      }
      return { item: null, expired };
    }

    completeActive() {
      const active = this.current;
      this.current = null;
      return active;
    }

    clearPending() {
      const pending = this.pending;
      this.pending = [];
      return pending;
    }

    clearAll() {
      const active = this.current;
      const pending = this.pending;
      this.current = null;
      this.pending = [];
      return { active, pending };
    }

    removeWhere(predicate) {
      const removed = [];
      this.pending = this.pending.filter((entry) => {
        if (predicate(entry)) {
          removed.push(entry);
          return false;
        }
        return true;
      });
      return removed;
    }

    get active() {
      return this.current;
    }

    get pendingCount() {
      return this.pending.length;
    }

    get size() {
      return this.pending.length + (this.current ? 1 : 0);
    }
  }

  const api = { CheckQueue };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.SynthIDCheck = Object.assign(root.SynthIDCheck || {}, api);
})(typeof globalThis !== 'undefined' ? globalThis : this);
