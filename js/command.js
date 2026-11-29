// Command-window parser. Syntax like MATLAB function calls: name, name(arg, ...), name(key=value).
// Values: numbers, 'strings' or "strings", bare words (taken as strings). Commands separated by ; or
// new lines; % starts a comment. No eval: input is only tokenized and parsed.

const TOKEN = /\s*(?:(%[^\n]*)|([A-Za-z_][A-Za-z0-9_.]*)|(-?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?)|('[^'\n]*'|"[^"\n]*")|(['"])|([(),=;\n]))/y;

function tokenize(src) {
  const out = [];
  TOKEN.lastIndex = 0;
  let pos = 0;
  while (pos < src.length) {
    if (/^\s*$/.test(src.slice(pos))) break;
    TOKEN.lastIndex = pos;
    const m = TOKEN.exec(src);
    if (!m) throw new Error(`unexpected "${src.slice(pos).trim()[0]}" at position ${pos + 1}`);
    pos = TOKEN.lastIndex;
    if (m[1]) continue; // comment
    if (m[2]) out.push({ type: 'word', value: m[2] });
    else if (m[3]) out.push({ type: 'num', value: Number(m[3]) });
    else if (m[4]) out.push({ type: 'str', value: m[4].slice(1, -1) });
    else if (m[5]) throw new Error('unterminated string');
    else out.push({ type: m[6] === '\n' ? ';' : m[6] });
  }
  return out;
}

export function parseCommands(src) {
  const toks = tokenize(src);
  let i = 0;
  const peek = () => toks[i];
  const expect = (type) => {
    if (!toks[i] || toks[i].type !== type) throw new Error(`expected "${type}"`);
    return toks[i++];
  };
  const value = () => {
    const t = toks[i];
    if (!t || !['num', 'str', 'word'].includes(t.type)) throw new Error('expected a value');
    i++;
    return t.value;
  };

  const cmds = [];
  while (i < toks.length) {
    if (peek().type === ';') { i++; continue; }
    const name = toks[i];
    if (name.type !== 'word') throw new Error('expected a command name');
    i++;
    const cmd = { name: name.value, args: [], kw: {} };
    if (peek()?.type === '(') {
      i++;
      if (peek()?.type !== ')') {
        for (;;) {
          if (peek()?.type === 'word' && toks[i + 1]?.type === '=') {
            const key = toks[i].value;
            i += 2;
            cmd.kw[key] = value();
          } else {
            cmd.args.push(value());
          }
          if (peek()?.type === ',') { i++; continue; }
          break;
        }
      }
      expect(')');
    }
    if (i < toks.length && peek().type !== ';') throw new Error(`unexpected "${peek().value ?? peek().type}" after ${cmd.name}`);
    cmds.push(cmd);
  }
  return cmds;
}
