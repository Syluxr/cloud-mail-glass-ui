import { describe, expect, it } from 'vitest';
import { buildCsv } from '../../src/features/admin/csv-export';

describe('CSV export', () => {
  it('escapes spreadsheet formula prefixes without changing ordinary cells', () => {
    expect(buildCsv([['email'], ['=HYPERLINK("https://evil.example")'], ['  +1+1'], ['normal@example.com']])).toBe(
      '\uFEFF"email"\r\n"\'=HYPERLINK(""https://evil.example"")"\r\n"\'  +1+1"\r\n"normal@example.com"',
    );
  });
});
