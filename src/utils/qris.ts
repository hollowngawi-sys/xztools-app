export interface QrisField {
  tag: string;
  name: string;
  length: number;
  value: string;
  children?: QrisField[];
}

const TAG_NAMES: Record<string, string> = {
  '00': 'Payload Format Indicator',
  '01': 'Point of Initiation Method',
  '26': 'Merchant Account Info (26)',
  '27': 'Merchant Account Info (27)',
  '28': 'Merchant Account Info (28)',
  '29': 'Merchant Account Info (29)',
  '51': 'Domestic Central Repository (ID)',
  '52': 'Merchant Category Code (MCC)',
  '53': 'Transaction Currency',
  '54': 'Transaction Amount',
  '55': 'Tip or Convenience Indicator',
  '56': 'Value of Convenience Fee (Fixed)',
  '57': 'Value of Convenience Fee (%)',
  '58': 'Country Code',
  '59': 'Merchant Name',
  '60': 'Merchant City',
  '61': 'Postal Code',
  '62': 'Additional Data Field',
  '63': 'CRC16 Checksum',
};

const SUB_TAG_NAMES: Record<string, string> = {
  '00': 'Globally Unique Identifier',
  '01': 'Merchant PAN',
  '02': 'Merchant ID',
  '03': 'Merchant Criteria',
  '07': 'Terminal Label',
  '08': 'Purpose of Transaction',
};

const NESTED_TAGS = new Set(['26', '27', '28', '29', '51', '62']);

export function parseQrisTlv(raw: string, isNested = false): QrisField[] {
  const input = raw.trim();
  const fields: QrisField[] = [];
  let i = 0;

  while (i + 4 <= input.length) {
    const tag = input.slice(i, i + 2);
    const lenStr = input.slice(i + 2, i + 4);
    if (!/^\d{2}$/.test(lenStr)) break;
    const length = parseInt(lenStr, 10);
    const valueStart = i + 4;
    const valueEnd = valueStart + length;
    if (valueEnd > input.length) break;
    const value = input.slice(valueStart, valueEnd);

    const field: QrisField = {
      tag,
      name: isNested ? SUB_TAG_NAMES[tag] || `Sub-Tag ${tag}` : TAG_NAMES[tag] || `Tag ${tag}`,
      length,
      value,
    };

    if (!isNested && NESTED_TAGS.has(tag) && value.length >= 4) {
      const parsedChildren = parseQrisTlv(value, true);
      if (parsedChildren.length > 0) {
        field.children = parsedChildren;
      }
    }

    fields.push(field);
    i = valueEnd;
  }

  return fields;
}

export function extractQrisSummary(raw: string): {
  merchantName: string;
  merchantCity: string;
  countryCode: string;
  currency: string;
  amount: string;
  crc: string;
  initiationType: string;
  fields: QrisField[];
} {
  const fields = parseQrisTlv(raw);
  const byTag = new Map<string, string>();
  for (const f of fields) {
    byTag.set(f.tag, f.value);
  }
  const initVal = byTag.get('01') || '';
  return {
    merchantName: byTag.get('59') || '-',
    merchantCity: byTag.get('60') || '-',
    countryCode: byTag.get('58') || '-',
    currency: byTag.get('53') === '360' ? 'IDR (360)' : byTag.get('53') || '-',
    amount: byTag.get('54') || 'Dinamis / Input manual',
    crc: byTag.get('63') || '-',
    initiationType: initVal === '11' ? 'Statis' : initVal === '12' ? 'Dinamis' : initVal || '-',
    fields,
  };
}
