const createCalculator = require('./study-bud/calculator.js');
function run(keys) {
  const c = createCalculator();
  for (const k of keys.split(' ')) c.press(k);
  return c.display();
}
const cases = [
  ['7 + 5 =', '12'],
  ['0 . 1 + 0 . 2 =', '0.3'],
  ['5 * 3 + 2 =', '17'],
  ['1 0 - 4 - 3 =', '3'],
  ['9 / 0 =', 'Can’t divide by 0'],
  ['5 0 %', '0.5'],
  ['8 neg', '-8'],
  ['1 2 3 back back', '1'],
  ['2 + * 3 =', '6'],
  ['6 / 4 =', '1.5'],
  ['3 + 4 = + 1 =', '8'],
  ['9 / 0 = 5', '5'],
  ['1 . 5 . 5', '1.55']
];
let failed = 0;
for (const [keys, want] of cases) {
  const got = run(keys);
  if (got !== want) { failed++; console.log('FAIL', keys, 'got', got, 'want', want); }
}
console.log(failed ? `${failed} failed` : `all ${cases.length} passed`);
