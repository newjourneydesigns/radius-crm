/**
 * Pure helpers for the Circle Leader CSV import on /import.
 * Kept out of the page so they can be unit tested.
 */

export type CsvRow = Record<string, string>;

/**
 * Parse CSV text into rows of fields (RFC 4180 style): quoted fields may hold
 * commas, newlines, and doubled quotes (`""` → `"`). Fields are trimmed and
 * blank lines are skipped.
 */
export function parseCsvRecords(text: string): string[][] {
  const records: string[][] = [];
  let record: string[] = [];
  let field = '';
  let inQuotes = false;

  const endField = () => {
    record.push(field.trim());
    field = '';
  };
  const endRecord = () => {
    endField();
    if (record.some((value) => value !== '')) records.push(record);
    record = [];
  };

  for (let i = 0; i < text.length; i++) {
    const char = text[i];

    if (inQuotes) {
      if (char === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (char === '"') {
        inQuotes = false;
      } else {
        field += char;
      }
      continue;
    }

    if (char === '"') {
      inQuotes = true;
    } else if (char === ',') {
      endField();
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[i + 1] === '\n') i++;
      endRecord();
    } else {
      field += char;
    }
  }

  if (field !== '' || record.length > 0) endRecord();
  return records;
}

/** Parse CSV text into its header row and one object per data row. */
export function parseCsv(text: string): { headers: string[]; rows: CsvRow[] } {
  const [headers = [], ...dataRecords] = parseCsvRecords(text);
  const rows = dataRecords.map((values) => {
    const row: CsvRow = {};
    headers.forEach((header, index) => {
      row[header] = values[index] || '';
    });
    return row;
  });
  return { headers, rows };
}

/** Strip a phone to digits and format 10-digit US numbers as (555) 123-4567. */
export function formatImportPhone(value: string): string {
  const digits = value.replace(/[^\d]/g, '');
  if (digits.length === 10) {
    return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`;
  }
  return digits;
}

/**
 * Convert a meeting time like "7:00 PM" to 24-hour "19:00". Values already in
 * 24-hour form, or that don't look like a time, are returned with any AM/PM
 * marker stripped.
 */
export function toImportTime(value: string): string {
  const match = value.trim().match(/^(\d{1,2}):(\d{2})\s*([AaPp])\.?\s*[Mm]\.?$/);
  if (!match) return value.replace(/\s*[AaPp]\.?[Mm]\.?$/, '').trim();

  const [, rawHours, minutes, meridiem] = match;
  let hours = parseInt(rawHours, 10) % 12;
  if (meridiem.toUpperCase() === 'P') hours += 12;
  return `${String(hours).padStart(2, '0')}:${minutes}`;
}

const CIRCLE_TYPE_MAP: Record<string, string> = {
  mens: "Men's",
  womens: "Women's",
  couples: 'Couples',
  'young adults | mens': "Young Adult | Men's",
  'young adults | womens': "Young Adult | Women's",
  'young adult | mens': "Young Adult | Men's",
  'young adult | womens': "Young Adult | Women's",
  coed: 'Young Adult | Coed',
};

/** Map spreadsheet circle-type spellings onto the values Radius uses. */
export function normalizeImportCircleType(value: string): string {
  return CIRCLE_TYPE_MAP[value.toLowerCase()] || value;
}
