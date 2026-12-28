// CSV for spreadsheets (issue #248): UTF-8 with a byte order mark so Excel reads Korean text, CRLF line
// ends, and cells that a spreadsheet could run as a formula neutralized.

import { csvCell } from './standard/files.js';

const byteOrderMark = '﻿';

// Cells are escaped by the shared helper (#513, standard/files.ts): text a spreadsheet would run as a formula
// gets a leading apostrophe; numbers stay numbers.
export type CsvValue = string | number | boolean | Date | null | undefined;

export { csvCell };

export function toCsv(headers: readonly string[], rows: readonly (readonly CsvValue[])[]) {
  const lines = [headers, ...rows].map((row) => row.map(csvCell).join(','));
  return `${byteOrderMark}${lines.join('\r\n')}\r\n`;
}
