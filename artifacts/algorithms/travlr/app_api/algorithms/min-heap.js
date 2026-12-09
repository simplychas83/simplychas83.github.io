'use strict';

/**
 * A bounded binary min-heap. compare(a, b) < 0 means a belongs nearer the root.
 * When full, offer retains only the largest values under that comparator.
 * For recommendations the root is the worst retained candidate, so replacing
 * it never requires collecting or sorting all matching trips.
 */
class BoundedMinHeap {
  #items = [];
  #capacity;
  #compare;

  constructor(capacity, compare) {
    if (!Number.isSafeInteger(capacity) || capacity < 1) {
      throw new RangeError('Heap capacity must be a positive safe integer.');
    }
    if (typeof compare !== 'function') {
      throw new TypeError('Heap comparator must be a function.');
    }
    this.#capacity = capacity;
    this.#compare = compare;
  }

  get size() { return this.#items.length; }
  get capacity() { return this.#capacity; }

  peek() { return this.#items[0]; }

  // A copy supports inspection/final sorting without exposing mutable heap state.
  toArray() { return this.#items.slice(); }

  offer(value) {
    if (this.size < this.capacity) {
      this.#items.push(value);
      this.#siftUp(this.size - 1);
      return true;
    }
    if (this.#compare(value, this.peek()) <= 0) return false;
    this.#items[0] = value;
    this.#siftDown(0);
    return true;
  }

  pop() {
    if (!this.size) return undefined;
    const root = this.#items[0];
    const last = this.#items.pop();
    if (this.size) {
      this.#items[0] = last;
      this.#siftDown(0);
    }
    return root;
  }

  #siftUp(index) {
    while (index > 0) {
      const parent = Math.floor((index - 1) / 2);
      if (this.#compare(this.#items[index], this.#items[parent]) >= 0) break;
      [this.#items[index], this.#items[parent]] = [this.#items[parent], this.#items[index]];
      index = parent;
    }
  }

  #siftDown(index) {
    while (true) {
      const left = index * 2 + 1;
      const right = left + 1;
      let smallest = index;
      if (left < this.size && this.#compare(this.#items[left], this.#items[smallest]) < 0) smallest = left;
      if (right < this.size && this.#compare(this.#items[right], this.#items[smallest]) < 0) smallest = right;
      if (smallest === index) return;
      [this.#items[index], this.#items[smallest]] = [this.#items[smallest], this.#items[index]];
      index = smallest;
    }
  }
}

module.exports = BoundedMinHeap;
