import type { NumericValues } from './types';

export type Expression =
  | { type: 'number'; value: number }
  | { type: 'field'; name: string }
  | { type: 'unary'; op: '+' | '-'; value: Expression }
  | { type: 'binary'; op: '+' | '-' | '*' | '/'; left: Expression; right: Expression };

export class ExpressionError extends Error {
  constructor(message: string) { super(message); this.name = 'ExpressionError'; }
}

const NUMERIC_FIELDS = new Set(['payMin', 'payMax', 'experienceMinYears', 'experienceMaxYears']);
type Token = { type: 'number' | 'field' | 'operator' | 'paren'; value: string };

function tokenize(source: string): Token[] | ExpressionError {
  if (source.length > 256) return new ExpressionError('Expression is limited to 256 characters.');
  const tokens: Token[] = [];
  let position = 0;
  while (position < source.length) {
    if (/\s/.test(source[position])) { position += 1; continue; }
    const rest = source.slice(position);
    const number = /^(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?/.exec(rest);
    if (number) {
      tokens.push({ type: 'number', value: number[0] });
      if (tokens.length > 64) return new ExpressionError('Expression is too complex.');
      position += number[0].length;
      continue;
    }
    const identifier = /^[A-Za-z][A-Za-z0-9_]*/.exec(rest);
    if (identifier) {
      if (!NUMERIC_FIELDS.has(identifier[0])) return new ExpressionError(`Unknown or non-numeric field “${identifier[0]}”.`);
      tokens.push({ type: 'field', value: identifier[0] });
      if (tokens.length > 64) return new ExpressionError('Expression is too complex.');
      position += identifier[0].length;
      continue;
    }
    const char = source[position];
    if ('+-*/'.includes(char)) tokens.push({ type: 'operator', value: char });
    else if ('()'.includes(char)) tokens.push({ type: 'paren', value: char });
    else return new ExpressionError(`Unsupported character “${char}” in expression.`);
    position += 1;
    if (tokens.length > 64) return new ExpressionError('Expression is too complex.');
  }
  if (!tokens.length) return new ExpressionError('Expression cannot be empty.');
  return tokens;
}

class Parser {
  private index = 0;
  private depth = 0;
  constructor(private readonly tokens: Token[]) {}
  parse(): Expression | ExpressionError {
    const result = this.additive();
    if (result instanceof ExpressionError) return result;
    if (this.index !== this.tokens.length) return new ExpressionError('Unexpected token after expression.');
    return result;
  }
  private additive(): Expression | ExpressionError {
    let left = this.multiplicative();
    if (left instanceof ExpressionError) return left;
    while (this.peek('+') || this.peek('-')) {
      const op = this.take()!.value as '+' | '-';
      const right = this.multiplicative();
      if (right instanceof ExpressionError) return right;
      left = { type: 'binary', op, left, right };
    }
    return left;
  }
  private multiplicative(): Expression | ExpressionError {
    let left = this.unary();
    if (left instanceof ExpressionError) return left;
    while (this.peek('*') || this.peek('/')) {
      const op = this.take()!.value as '*' | '/';
      const right = this.unary();
      if (right instanceof ExpressionError) return right;
      left = { type: 'binary', op, left, right };
    }
    return left;
  }
  private unary(): Expression | ExpressionError {
    if (this.peek('+') || this.peek('-')) {
      const op = this.take()!.value as '+' | '-';
      const value = this.unary();
      return value instanceof ExpressionError ? value : { type: 'unary', op, value };
    }
    return this.primary();
  }
  private primary(): Expression | ExpressionError {
    const token = this.take();
    if (!token) return new ExpressionError('Expected a number, numeric field, or parenthesized expression.');
    if (token.type === 'number') {
      const value = Number(token.value);
      return Number.isFinite(value) ? { type: 'number', value } : new ExpressionError('Number must be finite.');
    }
    if (token.type === 'field') return { type: 'field', name: token.value };
    if (token.value === '(') {
      this.depth += 1;
      if (this.depth > 16) return new ExpressionError('Expression nesting is limited to 16 levels.');
      const value = this.additive();
      this.depth -= 1;
      if (value instanceof ExpressionError) return value;
      if (!this.peek(')')) return new ExpressionError('Missing closing parenthesis.');
      this.take();
      return value;
    }
    return new ExpressionError('Expected a number, numeric field, or parenthesized expression.');
  }
  private peek(value: string): boolean {
    const token = this.tokens[this.index];
    return token !== undefined && token.value === value;
  }
  private take(): Token | undefined { const token = this.tokens[this.index]; this.index += 1; return token; }
}

export function parseExpression(source: string): Expression | ExpressionError {
  if (typeof source !== 'string') return new ExpressionError('Expression must be text.');
  const tokens = tokenize(source);
  return tokens instanceof ExpressionError ? tokens : new Parser(tokens).parse();
}

export function evaluateExpression(expression: Expression, values: NumericValues): number | null {
  const visit = (node: Expression, depth: number): number | null => {
    if (depth > 20) return null;
    if (node.type === 'number') return node.value;
    if (node.type === 'field') {
      const value = values[node.name];
      return typeof value === 'number' && Number.isFinite(value) ? value : null;
    }
    if (node.type === 'unary') {
      const value = visit(node.value, depth + 1);
      return value === null ? null : node.op === '-' ? -value : value;
    }
    const left = visit(node.left, depth + 1);
    const right = visit(node.right, depth + 1);
    if (left === null || right === null || (node.op === '/' && right === 0)) return null;
    const value = node.op === '+' ? left + right : node.op === '-' ? left - right : node.op === '*' ? left * right : left / right;
    return Number.isFinite(value) ? value : null;
  };
  return visit(expression, 0);
}
