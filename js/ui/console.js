// Command window: an output area and an input line. ↑ ↓ recall earlier commands.
import { parseCommands } from '../command.js';

export function createConsole(root, { exec }) {
  root.innerHTML = '<div class="con-out"></div><label class="con-in"><span>»</span><input spellcheck="false" autocomplete="off" placeholder="type help, then Enter"></label>';
  const out = root.querySelector('.con-out');
  const input = root.querySelector('input');
  const history = [];
  let at = 0;

  function print(text, kind = '') {
    const line = document.createElement('div');
    line.className = `con-line ${kind}`;
    line.textContent = text;
    out.appendChild(line);
    out.scrollTop = out.scrollHeight;
  }

  function runLine(line) {
    print(`» ${line}`, 'cmd');
    try {
      for (const cmd of parseCommands(line)) {
        const result = exec(cmd);
        if (result) print(result);
      }
    } catch (e) {
      print(`error: ${e.message}`, 'err');
    }
  }

  input.addEventListener('keydown', (e) => {
    e.stopPropagation(); // typing here never triggers the global shortcuts
    if (e.key === 'Enter' && input.value.trim()) {
      const line = input.value;
      history.push(line);
      at = history.length;
      input.value = '';
      runLine(line);
    } else if (e.key === 'ArrowUp' && at > 0) {
      e.preventDefault();
      input.value = history[--at];
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      at = Math.min(history.length, at + 1);
      input.value = history[at] ?? '';
    }
  });

  print('V2X Lab command window. Type help for the list of commands.', 'muted');
  return { print, clear() { out.innerHTML = ''; }, focus() { input.focus(); } };
}
