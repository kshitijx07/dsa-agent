export const DETERMINISTIC_TEST_SUITES = {
  'two-sum': [
    { name: 'basic', input: { nums: [2, 7, 11, 15], target: 9 }, expected: [0, 1] },
    { name: 'negative_and_zero', input: { nums: [-3, 4, 3, 90], target: 0 }, expected: [0, 2] },
    { name: 'duplicates', input: { nums: [3, 3], target: 6 }, expected: [0, 1] },
  ],
  'binary-search': [
    { name: 'found', input: { nums: [-1, 0, 3, 5, 9, 12], target: 9 }, expected: 4 },
    { name: 'not_found', input: { nums: [-1, 0, 3, 5, 9, 12], target: 2 }, expected: -1 },
    { name: 'single_element', input: { nums: [5], target: 5 }, expected: 0 },
  ],
  'valid-parentheses': [
    { name: 'valid_mixed', input: { s: '()[]{}' }, expected: true },
    { name: 'nested', input: { s: '({[]})' }, expected: true },
    { name: 'mismatch', input: { s: '(]' }, expected: false },
    { name: 'unclosed', input: { s: '((' }, expected: false },
  ],
  'knapsack-01': [
    { name: 'classic', input: { weights: [1, 3, 4, 5], values: [1, 4, 5, 7], W: 7 }, expected: 9 },
    { name: 'zero_capacity', input: { weights: [2, 3], values: [10, 20], W: 0 }, expected: 0 },
  ],
  'merge-intervals': [
    { name: 'overlap', input: { intervals: [[1, 3], [2, 6], [8, 10], [15, 18]] }, expected: [[1, 6], [8, 10], [15, 18]] },
    { name: 'touching', input: { intervals: [[1, 4], [4, 5]] }, expected: [[1, 5]] },
  ],
};

export function generateConstraintEdgeCases(constraints = []) {
  const joined = constraints.join(' ').toLowerCase();
  const cases = ['Empty or minimum-size input (n = 0 or n = 1)'];

  if (joined.includes('negative') || joined.includes('-10^')) {
    cases.push('Negative values and zero boundaries');
  }
  if (joined.includes('sorted') || joined.includes('ascending')) {
    cases.push('Target smaller than min or larger than max element');
  }
  if (joined.includes('duplicate')) {
    cases.push('All duplicate elements');
  }
  if (joined.includes('10^5') || joined.includes('10^6')) {
    cases.push('Large input scale (n = 10^5) verifying O(N) or O(N log N) performance');
  }
  if (joined.includes('10^9')) {
    cases.push('32-bit integer overflow boundary (use 64-bit / long long in C++/Java)');
  }
  return cases;
}
