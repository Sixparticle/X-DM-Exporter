const test = require('node:test');
const assert = require('node:assert/strict');
const { Deduplicator } = require('../src/deduplicator.js');

test('Deduplicator should reject duplicate IDs', () => {
  const d = new Deduplicator();
  assert.equal(d.isNew('abc-1'), true);
  assert.equal(d.isNew('abc-1'), false);
  assert.equal(d.count, 1);
});

test('Deduplicator reset should clear all seen IDs', () => {
  const d = new Deduplicator();
  d.isNew('x');
  d.reset();
  assert.equal(d.isNew('x'), true);
  assert.equal(d.count, 1);
});
