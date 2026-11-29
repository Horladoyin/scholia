/**
 * Models often write LaTeX inside JSON with one backslash ("\text", "\rightarrow", "\frac", "\nabla"), which JSON
 * reads as a tab, carriage return, form feed or newline, so "\text{Ag}" arrives as a tab + "ext{Ag}".
 */

/**
 * Before JSON.parse: a JSON escape \t \r \f \b followed by two lowercase letters (\text, \rightarrow, \frac, \beta), or \n followed by a LaTeX command name,
 * is LaTeX, so its backslash is doubled. Escapes already doubled ("\\text") are left alone.
 */
const TEX_ESCAPE = /(?<!\\)((?:\\\\)*)\\(?:([bfrt])(?=[a-z]{2})|(n)(?=(?:abla|eq|eg|u|ot|otin|ewline|i|ormalsize)(?![a-zA-Z])))/g;

export function fixTexEscapes(json: string): string {
  return json.replace(TEX_ESCAPE, (_m, pre: string, c?: string, n?: string) => `${pre}\\\\${c ?? n}`);
}

const CTRL_TEX: Record<string, string> = { "\t": "\\t", "\r": "\\r", "\f": "\\f", "\x08": "\\b", "\v": "\\v" };

/** For text saved before the fix above: a control character followed by a letter, in text with maths, goes back to "\x" */
export function restoreTexControls(s: string): string {
  return /[$\\]/.test(s) ? s.replace(/[\t\r\f\x08\v](?=[a-z])/g, (c) => CTRL_TEX[c]) : s;
}
