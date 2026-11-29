/**
 * A small maths expression reader for graphs the AI asks for ("y = x^2 - 4", "sin(2x)").
 * It builds a function from a fixed grammar, so model text is never run as code.
 * Supports + - * / ^, brackets, implicit multiplication (2x, 3(x+1), x sin x), pi, e,
 * and sin cos tan asin acos atan sqrt abs ln log exp floor ceil.
 */

type Fn = (x: number) => number;

const FUNCS: Record<string, (v: number) => number> = {
  sin: Math.sin,
  cos: Math.cos,
  tan: Math.tan,
  asin: Math.asin,
  acos: Math.acos,
  atan: Math.atan,
  sqrt: Math.sqrt,
  abs: Math.abs,
  ln: Math.log,
  log: Math.log10,
  exp: Math.exp,
  floor: Math.floor,
  ceil: Math.ceil,
};

type Tok = { t: "num"; v: number } | { t: "id"; v: string } | { t: "op"; v: string };

function tokenize(src: string): Tok[] | null {
  const s = src
    .replace(/[−–]/g, "-")
    .replace(/[×·]/g, "*")
    .replace(/÷/g, "/")
    .replace(/²/g, "^2")
    .replace(/³/g, "^3")
    .replace(/π/g, "pi")
    .replace(/\\cdot|\\times/g, "*")
    .replace(/\\(sin|cos|tan|sqrt|ln|log|exp|pi)/g, "$1")
    .replace(/[{]/g, "(")
    .replace(/[}]/g, ")")
    .replace(/\*\*/g, "^");
  const out: Tok[] = [];
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (/\s/.test(c)) {
      i++;
    } else if (/[0-9.]/.test(c)) {
      const m = /^\d*\.?\d+(e[+-]?\d+)?/i.exec(s.slice(i));
      if (!m) return null;
      out.push({ t: "num", v: Number(m[0]) });
      i += m[0].length;
    } else if (/[a-z]/i.test(c)) {
      const m = /^[a-z]+/i.exec(s.slice(i))!;
      let word = m[0].toLowerCase();
      i += m[0].length;
      // Split runs like "xsin" or "2pix" into known words and single letters
      while (word) {
        const known = ["asin", "acos", "atan", "sqrt", "floor", "ceil", "sin", "cos", "tan", "abs", "exp", "log", "ln", "pi"].find((k) => word.startsWith(k));
        const piece = known || word[0];
        out.push({ t: "id", v: piece });
        word = word.slice(piece.length);
      }
    } else if ("+-*/^()".includes(c)) {
      out.push({ t: "op", v: c });
      i++;
    } else {
      return null;
    }
  }
  return out;
}

/** Recursive-descent parser: expr → term (± term)*, term → factor ((*|/|implicit) factor)*, factor → unary (^ factor)? */
function parse(tokens: Tok[]): Fn | null {
  let p = 0;
  const peek = () => tokens[p];
  const isOp = (v: string) => peek()?.t === "op" && peek()!.v === v;
  const startsFactor = () => {
    const k = peek();
    return !!k && (k.t === "num" || k.t === "id" || (k.t === "op" && k.v === "("));
  };

  function expr(): Fn {
    let left = term();
    while (isOp("+") || isOp("-")) {
      const op = tokens[p++].v;
      const a = left;
      const b = term();
      left = op === "+" ? (x) => a(x) + b(x) : (x) => a(x) - b(x);
    }
    return left;
  }
  function term(): Fn {
    let left = unary();
    for (;;) {
      if (isOp("*") || isOp("/")) {
        const op = tokens[p++].v;
        const a = left;
        const b = unary();
        left = op === "*" ? (x) => a(x) * b(x) : (x) => a(x) / b(x);
      } else if (startsFactor()) {
        const a = left;
        const b = power();
        left = (x) => a(x) * b(x);
      } else {
        return left;
      }
    }
  }
  function unary(): Fn {
    if (isOp("-")) {
      p++;
      const a = unary();
      return (x) => -a(x);
    }
    if (isOp("+")) {
      p++;
      return unary();
    }
    return power();
  }
  function power(): Fn {
    const base = atom();
    if (isOp("^")) {
      p++;
      const e = unary();
      return (x) => Math.pow(base(x), e(x));
    }
    return base;
  }
  function atom(): Fn {
    const k = tokens[p++];
    if (!k) throw new Error("end");
    if (k.t === "num") {
      const v = k.v;
      return () => v;
    }
    if (k.t === "op" && k.v === "(") {
      const inner = expr();
      if (!isOp(")")) throw new Error("bracket");
      p++;
      return inner;
    }
    if (k.t === "id") {
      if (k.v === "x") return (x) => x;
      if (k.v === "pi") return () => Math.PI;
      if (k.v === "e") return () => Math.E;
      const f = FUNCS[k.v];
      if (f) {
        // sin(x), sin x, sin 2x
        const arg = isOp("(") ? atom() : power();
        return (x) => f(arg(x));
      }
    }
    throw new Error("token");
  }

  try {
    const f = expr();
    return p === tokens.length ? f : null;
  } catch {
    return null;
  }
}

/** "y = x^2 - 4" or "f(x) = 2x + 1" or "x^2 - 4" → a function of x, or null if it can't be read */
export function compileExpression(src: string): Fn | null {
  const rhs = src.includes("=") ? src.slice(src.lastIndexOf("=") + 1) : src;
  if (!rhs.trim() || rhs.length > 120) return null;
  const tokens = tokenize(rhs);
  if (!tokens?.length) return null;
  const f = parse(tokens);
  if (!f) return null;
  // Must give a number somewhere on a normal range
  const ok = [-2, -1, -0.5, 0.5, 1, 2, 3].some((x) => Number.isFinite(f(x)));
  return ok ? f : null;
}
