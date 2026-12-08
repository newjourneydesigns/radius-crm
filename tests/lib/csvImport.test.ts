import { describe, expect, it } from 'vitest';
import {
  formatImportPhone,
  normalizeImportCircleType,
  parseCsv,
  parseCsvRecords,
  toImportTime,
} from '../../lib/csvImport';

describe('parseCsvRecords', () => {
  it('splits simple rows and trims fields', () => {
    expect(parseCsvRecords('a, b ,c\n1,2,3')).toEqual([
      ['a', 'b', 'c'],
      ['1', '2', '3'],
    ]);
  });

  it('keeps commas inside quoted fields', () => {
    expect(parseCsvRecords('name,campus\n"Smith, Jane",Main')).toEqual([
      ['name', 'campus'],
      ['Smith, Jane', 'Main'],
    ]);
  });

  it('unescapes doubled quotes inside quoted fields', () => {
    expect(parseCsvRecords('note\n"She said ""hi"""')).toEqual([['note'], ['She said "hi"']]);
  });

  it('keeps newlines inside quoted fields as one record', () => {
    expect(parseCsvRecords('name,notes\nJane,"line one\nline two"\nBob,x')).toEqual([
      ['name', 'notes'],
      ['Jane', 'line one\nline two'],
      ['Bob', 'x'],
    ]);
  });

  it('handles Windows line endings and skips blank lines', () => {
    expect(parseCsvRecords('a,b\r\n1,2\r\n\r\n3,4\r\n')).toEqual([
      ['a', 'b'],
      ['1', '2'],
      ['3', '4'],
    ]);
  });

  it('returns nothing for empty input', () => {
    expect(parseCsvRecords('')).toEqual([]);
    expect(parseCsvRecords('\n\n')).toEqual([]);
  });
});

describe('parseCsv', () => {
  it('maps each data row onto the header names', () => {
    const { headers, rows } = parseCsv('Name,Email\nJane,jane@example.com\nBob');
    expect(headers).toEqual(['Name', 'Email']);
    expect(rows).toEqual([
      { Name: 'Jane', Email: 'jane@example.com' },
      { Name: 'Bob', Email: '' },
    ]);
  });

  it('returns no rows for a header-only file', () => {
    expect(parseCsv('Name,Email\n').rows).toEqual([]);
  });
});

describe('formatImportPhone', () => {
  it('formats a 10-digit number', () => {
    expect(formatImportPhone('555.123.4567')).toBe('(555) 123-4567');
  });

  it('leaves other lengths as bare digits', () => {
    expect(formatImportPhone('+1 555 123 4567')).toBe('15551234567');
    expect(formatImportPhone('')).toBe('');
  });
});

describe('toImportTime', () => {
  it.each([
    ['7:00 PM', '19:00'],
    ['7:30 pm', '19:30'],
    ['12:15 PM', '12:15'],
    ['12:00 AM', '00:00'],
    ['9:05 AM', '09:05'],
    ['6:45PM', '18:45'],
    ['6:45 p.m.', '18:45'],
  ])('converts %s to %s', (input, expected) => {
    expect(toImportTime(input)).toBe(expected);
  });

  it('passes 24-hour times through', () => {
    expect(toImportTime('19:00')).toBe('19:00');
  });
});

describe('normalizeImportCircleType', () => {
  it('maps known spellings regardless of case', () => {
    expect(normalizeImportCircleType('Mens')).toBe("Men's");
    expect(normalizeImportCircleType('YOUNG ADULTS | WOMENS')).toBe("Young Adult | Women's");
  });

  it('keeps unknown values as given', () => {
    expect(normalizeImportCircleType('Mixed')).toBe('Mixed');
  });
});
