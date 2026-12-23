const test = require('node:test');
const assert = require('node:assert');
const { pick, preparePrizes, buildSpinPayload, DEFAULT_PRIZES } = require('./spin');

test('draw follows the weights and skips zero', () => {
  const list = [{ id: 'a', weight: 0 }, { id: 'b', weight: 1 }, { id: 'c', weight: 3 }];
  assert.strictEqual(pick(list, () => 0).id, 'b');
  assert.strictEqual(pick(list, () => 100).id, 'c');
  assert.strictEqual(pick([{ weight: 0 }]), null);
});
test('prizes are validated', () => {
  assert.ok(preparePrizes(DEFAULT_PRIZES).prizes);
  assert.ok(preparePrizes([{ label: '', weight: 1 }]).error);
  assert.ok(preparePrizes([{ label: 'x', weight: -1 }]).error);
});
test('winner message hides the full key', () => {
  const body = JSON.stringify(buildSpinPayload({ name: 'A', prize: '20% OFF', code: 'FS-ABCD-EFGH', left: 0, date: 0 }));
  assert.ok(body.includes('FS-ABCD-••••') && !body.includes('EFGH'));
});
