// Tool version. Raise it with every release (see docs/GUIDE.md): results, files and links carry it.
export const TOOL_VERSION = '0.10.0';

// Same major.minor: the model is the same, results can be compared.
export function sameMinor(a, b) {
  if (!a || !b) return false;
  return a.split('.').slice(0, 2).join('.') === b.split('.').slice(0, 2).join('.');
}
