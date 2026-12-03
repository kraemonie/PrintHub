const test = require('node:test');
const assert = require('node:assert/strict');

test('saved rates replace the built-in rates, and invalid rates are refused', async () => {
  const p = await import('../pricing.mjs');
  assert.equal(p.validRates(p.DEFAULT_RATES), true);
  assert.equal(p.validRates({ ...p.DEFAULT_RATES, 'Full color': [0, 5] }), false);
  assert.equal(p.validRates({ ...p.DEFAULT_RATES, 'Full color': [25] }), false);
  assert.equal(p.validRates({ ...p.DEFAULT_RATES, 'Full color': [25, 1001] }), false);
  p.setRates({ ...p.DEFAULT_RATES, 'Full color': [30, 35] });
  try {
    assert.equal(p.unitRate({ coverage: 'Full color', size: 'A4' }), 30);
    assert.equal(p.unitRate({ coverage: 'Full color', size: 'Long bond' }), 35);
  } finally {
    p.setRates(p.DEFAULT_RATES);
  }
  assert.equal(p.unitRate({ coverage: 'Full color', size: 'A4' }), 25);
});
