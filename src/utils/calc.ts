/**
 * Safe calculator for the search bar (no eval).
 * Supports + - * / ^ %, parentheses, "15% of 80", sqrt, sin, cos, tan, log, ln, pi, e.
 */

type Tok = {t: 'num'; v: number} | {t: 'op'; v: string} | {t: 'id'; v: string};

function tokenize(src: string): Tok[] | null {
  const s = src
    .toLowerCase()
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/,/g, '.')
    .replace(/\s+/g, '');
  const out: Tok[] = [];
  let i = 0;
  while (i < s.length) {
    const ch = s[i];
    if (/[0-9.]/.test(ch)) {
      let j = i;
      while (j < s.length && /[0-9.]/.test(s[j])) {
        j++;
      }
      const v = Number(s.slice(i, j));
      if (Number.isNaN(v)) {
        return null;
      }
      out.push({t: 'num', v});
      i = j;
    } else if ('+-*/^()%'.includes(ch)) {
      out.push({t: 'op', v: ch});
      i++;
    } else if (/[a-z]/.test(ch)) {
      let j = i;
      while (j < s.length && /[a-z]/.test(s[j])) {
        j++;
      }
      out.push({t: 'id', v: s.slice(i, j)});
      i = j;
    } else {
      return null;
    }
  }
  return out;
}

const FUNCS: Record<string, (x: number) => number> = {
  sqrt: Math.sqrt,
  sin: x => Math.sin((x * Math.PI) / 180),
  cos: x => Math.cos((x * Math.PI) / 180),
  tan: x => Math.tan((x * Math.PI) / 180),
  log: Math.log10,
  ln: Math.log,
  abs: Math.abs,
};

function parse(tokens: Tok[]): number | null {
  let pos = 0;
  const peek = () => tokens[pos];
  const isOp = (v: string) => peek()?.t === 'op' && peek()?.v === v;

  function primary(): number {
    const tok = peek();
    if (!tok) {
      throw new Error('end');
    }
    if (tok.t === 'num') {
      pos++;
      return tok.v;
    }
    if (tok.t === 'op' && tok.v === '(') {
      pos++;
      const v = expr();
      if (isOp(')')) {
        pos++;
      }
      return v;
    }
    if (tok.t === 'op' && tok.v === '-') {
      pos++;
      return -power();
    }
    if (tok.t === 'op' && tok.v === '+') {
      pos++;
      return power();
    }
    if (tok.t === 'id') {
      pos++;
      if (tok.v === 'pi') {
        return Math.PI;
      }
      if (tok.v === 'e') {
        return Math.E;
      }
      const fn = FUNCS[tok.v];
      if (fn) {
        return fn(power());
      }
    }
    throw new Error('bad');
  }

  function postfix(): number {
    let v = primary();
    while (isOp('%')) {
      pos++;
      // "15% of 80"
      if (peek()?.t === 'id' && peek()?.v === 'of') {
        pos++;
        return (v / 100) * power();
      }
      v = v / 100;
    }
    return v;
  }

  function power(): number {
    const base = postfix();
    if (isOp('^')) {
      pos++;
      return Math.pow(base, power());
    }
    return base;
  }

  function term(): number {
    let v = power();
    for (;;) {
      if (isOp('*')) {
        pos++;
        v *= power();
      } else if (isOp('/')) {
        pos++;
        v /= power();
      } else if (peek() && (peek()!.t === 'num' || (peek()!.t === 'op' && peek()!.v === '('))) {
        v *= power(); // implicit multiply: 2(3+4)
      } else {
        return v;
      }
    }
  }

  function expr(): number {
    let v = term();
    for (;;) {
      if (isOp('+')) {
        pos++;
        // "200 + 15%" means add 15% of 200
        const save = pos;
        const rhs = term();
        const wasPercent = tokens[pos - 1]?.t === 'op' && tokens[pos - 1]?.v === '%' && pos - save === 2;
        v = wasPercent ? v * (1 + rhs) : v + rhs;
      } else if (isOp('-')) {
        pos++;
        const save = pos;
        const rhs = term();
        const wasPercent = tokens[pos - 1]?.t === 'op' && tokens[pos - 1]?.v === '%' && pos - save === 2;
        v = wasPercent ? v * (1 - rhs) : v - rhs;
      } else {
        return v;
      }
    }
  }

  try {
    const v = expr();
    if (pos !== tokens.length) {
      return null;
    }
    return v;
  } catch {
    return null;
  }
}

/** Returns a formatted answer if the query looks like maths, otherwise null. */
export function calculate(query: string): string | null {
  const q = query.trim().replace(/^=/, '');
  if (!/[0-9]/.test(q)) {
    return null;
  }
  if (!/[+\-*/^%×÷()]|sqrt|sin|cos|tan|log|ln/.test(q)) {
    return null;
  }
  const tokens = tokenize(q);
  if (!tokens || tokens.length < 2) {
    return null;
  }
  const v = parse(tokens);
  if (v === null || !Number.isFinite(v)) {
    return null;
  }
  const rounded = Math.round(v * 1e10) / 1e10;
  return Math.abs(rounded) >= 1e12 || (Math.abs(rounded) < 1e-6 && rounded !== 0)
    ? rounded.toExponential(6)
    : rounded.toLocaleString('en-US', {maximumFractionDigits: 10});
}
