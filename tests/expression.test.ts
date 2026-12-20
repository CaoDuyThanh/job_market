import { describe, expect, it } from 'vitest';
import { evaluateExpression, parseExpression } from '../src/query/expression';

describe('safe calculated expressions', () => {
  it('parses arithmetic and parentheses with normal precedence', () => {
    const expression = parseExpression('(payMin + payMax) / 2 * 1.1');
    expect(expression).not.toBeInstanceOf(Error);
    if (!(expression instanceof Error)) expect(evaluateExpression(expression, { payMin: 10, payMax: 30 })).toBe(22);
  });

  it('returns unknown for blank inputs and division by zero', () => {
    const expression = parseExpression('payMin / payMax');
    if (!(expression instanceof Error)) {
      expect(evaluateExpression(expression, { payMin: null, payMax: 2 })).toBeNull();
      expect(evaluateExpression(expression, { payMin: 2, payMax: 0 })).toBeNull();
    }
  });

  it('rejects function calls, property access, and excessive nesting', () => {
    expect(parseExpression('constructor.constructor("return 1")()')).toBeInstanceOf(Error);
    expect(parseExpression('payMin.toString')).toBeInstanceOf(Error);
    expect(parseExpression('('.repeat(20) + 'payMin' + ')'.repeat(20))).toBeInstanceOf(Error);
  });

  it('rejects unknown fields, unsupported syntax, and expressions over the token budget', () => {
    expect(parseExpression('salary + 1')).toMatchObject({ message: expect.stringMatching(/Unknown or non-numeric field/) });
    expect(parseExpression('payMin ** 2')).toBeInstanceOf(Error);
    const overTokenLimit = Array.from({ length: 33 }, () => 'payMin').join('+');
    expect(overTokenLimit.length).toBeLessThanOrEqual(256);
    expect(parseExpression(overTokenLimit)).toMatchObject({ message: 'Expression is too complex.' });
    expect(parseExpression(' '.repeat(257))).toMatchObject({ message: 'Expression is limited to 256 characters.' });
  });

  it('does not execute rejected JavaScript-like input', () => {
    Reflect.deleteProperty(globalThis, '__formulaProbe');
    expect(parseExpression('globalThis.__formulaProbe = true')).toBeInstanceOf(Error);
    expect(Reflect.get(globalThis, '__formulaProbe')).toBeUndefined();
  });
});
