import { describe, expect, it } from 'vitest';
import { extractNumbers } from '../src/core/numbers.js';

const one = (s: string) => extractNumbers(s)[0]!;

describe('extractNumbers', () => {
  it('treats Indian and western scales as the same amount', () => {
    expect(one('₹30 lakh crore').value).toBe(3e13);
    expect(one('Rs 30,00,000 crore').value).toBe(3e13);
    expect(one('INR 30 trillion').value).toBe(3e13);
  });
  it('reads percentages written three ways', () => {
    for (const s of ['15%', '15 per cent', '15 percent']) expect(one(s)).toMatchObject({ kind: 'percent', value: 15 });
  });
  it('keeps currencies apart', () => {
    expect(one('$5 billion')).toMatchObject({ kind: 'money', currency: 'USD', value: 5e9 });
    expect(one('₹5 crore').currency).toBe('INR');
  });
  it('ignores years, list markers and units that look like scales', () => {
    expect(extractNumbers('In 2025 we met.')).toHaveLength(0);
    expect(extractNumbers('1. First step')).toHaveLength(0);
    expect(one('a 5 m cable').value).toBe(5);
    expect(extractNumbers('Use IPv4 and H2O')).toHaveLength(0);
  });
  it('skips dates, ordinals and digits that are part of a name', () => {
    for (const s of ['COVID-19', 'FY2025-26', 'on 14 November 2025', 'the 21st century']) expect(extractNumbers(s)).toHaveLength(0);
    expect(extractNumbers('10-15 firms').map((n) => n.value)).toEqual([10, 15]);
  });
});
