/**
 * A Map with a hard size limit (least-recently-used entry dropped first) and an optional time-to-live.
 * Used for the in-process caches and fallbacks so a long-running server cannot grow without bound.
 * Supports the Map methods the app uses: get, set, has, delete, clear, keys, values, size.
 */
export class BoundedMap {
  constructor({ maxEntries = 1000, ttlMs = 0, now = Date.now } = {}) {
    if (!Number.isInteger(maxEntries) || maxEntries < 1) throw new Error('maxEntries must be a positive integer');
    this.maxEntries = maxEntries;
    this.ttlMs = ttlMs;
    this.now = now;
    this.map = new Map(); // key -> { value, expiresAt }; Map keeps insertion order = LRU order
  }

  _expired(entry) {
    return this.ttlMs > 0 && entry.expiresAt <= this.now();
  }

  get(key) {
    const entry = this.map.get(key);
    if (!entry) return undefined;
    if (this._expired(entry)) {
      this.map.delete(key);
      return undefined;
    }
    this.map.delete(key); // move to most-recently-used position
    this.map.set(key, entry);
    return entry.value;
  }

  has(key) {
    const entry = this.map.get(key);
    if (!entry) return false;
    if (this._expired(entry)) {
      this.map.delete(key);
      return false;
    }
    return true;
  }

  set(key, value) {
    this.map.delete(key);
    this.map.set(key, { value, expiresAt: this.ttlMs > 0 ? this.now() + this.ttlMs : Infinity });
    this._prune();
    return this;
  }

  _prune() {
    // Oldest entries come first, so expired ones (same TTL for all) are at the front.
    if (this.ttlMs > 0) {
      for (const [k, entry] of this.map) {
        if (!this._expired(entry)) break;
        this.map.delete(k);
      }
    }
    while (this.map.size > this.maxEntries) {
      this.map.delete(this.map.keys().next().value);
    }
  }

  delete(key) {
    return this.map.delete(key);
  }

  clear() {
    this.map.clear();
  }

  get size() {
    return this.map.size;
  }

  *keys() {
    for (const [k, entry] of this.map) if (!this._expired(entry)) yield k;
  }

  *values() {
    for (const entry of this.map.values()) if (!this._expired(entry)) yield entry.value;
  }
}
