export function buildCsv(rows: string[][]): string {
  const cells = rows.map((row) => row.map((value) => {
    const safeValue = /^[\u0000-\u0020]*[=+\-@]/.test(value) ? `'${value}` : value;
    return `"${safeValue.replaceAll('"', '""')}"`;
  }).join(','));
  return `\uFEFF${cells.join('\r\n')}`;
}
