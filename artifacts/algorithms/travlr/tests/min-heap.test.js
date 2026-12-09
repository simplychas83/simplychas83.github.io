'use strict';

const BoundedMinHeap = require('../app_api/algorithms/min-heap');
const ascending = (left, right) => left - right;

function assertHeapInvariant(heap, compare) {
  const items = heap.toArray();
  expect(items).toHaveLength(heap.size);
  expect(heap.size).toBeLessThanOrEqual(heap.capacity);
  for (let child = 1; child < items.length; child += 1) {
    const parent = Math.floor((child - 1) / 2);
    expect(compare(items[parent], items[child])).toBeLessThanOrEqual(0);
  }
  if (items.length) expect(heap.peek()).toEqual(items[0]);
}

function seededNumbers(count) {
  let state = 0x499;
  return Array.from({ length: count }, () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state % 1000;
  });
}

describe('BoundedMinHeap', () => {
  test.each([0, -1, 1.5, NaN, Infinity, '3', Number.MAX_SAFE_INTEGER + 1])('rejects invalid capacity %p', capacity => {
    expect(() => new BoundedMinHeap(capacity, ascending)).toThrow(RangeError);
  });

  test.each([undefined, null, 3, {}])('requires a comparator, not %p', compare => {
    expect(() => new BoundedMinHeap(3, compare)).toThrow(TypeError);
  });

  test('empty, single and fewer-than-three states are valid', () => {
    const heap = new BoundedMinHeap(3, ascending);
    expect(heap.size).toBe(0);
    expect(heap.toArray()).toEqual([]);
    expect(heap.peek()).toBeUndefined();
    expect(heap.pop()).toBeUndefined();
    expect(heap.offer(8)).toBe(true);
    expect(heap.peek()).toBe(8);
    expect(heap.size).toBe(1);
    assertHeapInvariant(heap, ascending);
    expect(heap.offer(2)).toBe(true);
    expect(heap.size).toBe(2);
    expect(heap.peek()).toBe(2);
    assertHeapInvariant(heap, ascending);
    expect(heap.pop()).toBe(2);
    expect(heap.pop()).toBe(8);
    expect(heap.size).toBe(0);
    assertHeapInvariant(heap, ascending);
  });

  test('at k=3 rejects worse/equal values and replaces only the minimum', () => {
    const heap = new BoundedMinHeap(3, ascending);
    [9, 4, 7].forEach(value => heap.offer(value));
    expect(heap.peek()).toBe(4);
    expect(heap.offer(3)).toBe(false);
    expect(heap.offer(4)).toBe(false);
    expect(heap.toArray().sort(ascending)).toEqual([4, 7, 9]);
    expect(heap.offer(8)).toBe(true);
    expect(heap.peek()).toBe(7);
    expect(heap.toArray().sort(ascending)).toEqual([7, 8, 9]);
    assertHeapInvariant(heap, ascending);
  });

  test('capacity one remains bounded over replacements and draining', () => {
    const heap = new BoundedMinHeap(1, ascending);
    for (const value of [5, 2, 7, 7, 1, 9]) {
      heap.offer(value);
      assertHeapInvariant(heap, ascending);
      expect(heap.size).toBe(1);
    }
    expect(heap.pop()).toBe(9);
    expect(heap.pop()).toBeUndefined();
  });

  test('generic object comparator can retain lexically smallest labels', () => {
    const compare = (left, right) => left.label > right.label ? -1 : left.label < right.label ? 1 : 0;
    const heap = new BoundedMinHeap(3, compare);
    for (const label of ['z', 'm', 'a', 'c', 'b']) {
      heap.offer({ label });
      assertHeapInvariant(heap, compare);
    }
    expect(heap.peek().label).toBe('c');
    expect([heap.pop().label, heap.pop().label, heap.pop().label]).toEqual(['c', 'b', 'a']);
  });

  test('inspection returns a copy and cannot corrupt the heap array', () => {
    const heap = new BoundedMinHeap(3, ascending);
    [4, 6, 5].forEach(value => heap.offer(value));
    const copy = heap.toArray();
    copy[0] = -100;
    copy.push(500);
    expect(heap.size).toBe(3);
    expect(heap.peek()).toBe(4);
    assertHeapInvariant(heap, ascending);
  });

  test.each([1, 3, 17])('every seeded offer and pop preserves structure and the best %i values', capacity => {
    const heap = new BoundedMinHeap(capacity, ascending);
    const all = [];
    for (const value of seededNumbers(500)) {
      all.push(value);
      heap.offer(value);
      assertHeapInvariant(heap, ascending);
      const expected = all.slice().sort((left, right) => right - left).slice(0, capacity).sort(ascending);
      expect(heap.toArray().sort(ascending)).toEqual(expected);
    }
    const retained = heap.toArray().sort(ascending);
    const drained = [];
    while (heap.size) {
      drained.push(heap.pop());
      assertHeapInvariant(heap, ascending);
    }
    expect(drained).toEqual(retained);
  });
});
