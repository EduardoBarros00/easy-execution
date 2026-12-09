// Neutralize spreadsheet formulas even after leading whitespace/control characters.
// Preserve plain decimal numbers (including negative balances) and CSV escaping.
export function csvCell(value: unknown): string {
  let text = String(value);
  const numeric = /^-?\d+(?:\.\d+)?$/.test(text);
  if (!numeric && /^[\s\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]*[=+\-@＝＋－＠\t\r\n]/u.test(text)) {
    text = "'" + text;
  }
  return '"' + text.replace(/"/g, '""') + '"';
}
