export interface Passage {
  id: string;
  doc: string;
  /** Human-readable position, e.g. "page 3, para 2". */
  locator: string;
  text: string;
}

export interface SourceDoc {
  name: string;
  passages: Passage[];
}

export type NumberKind = 'percent' | 'money' | 'count';

export interface NumberValue {
  kind: NumberKind;
  value: number;
  /** "INR", "USD"... only for money. */
  currency?: string;
  /** Half a unit of the last written digit, used to judge rounding. */
  tolerance: number;
  raw: string;
  start: number;
  end: number;
}

export interface Claim {
  id: string;
  type: 'quote' | 'number';
  text: string;
  start: number;
  end: number;
  sentence: string;
  number?: NumberValue;
}

/**
 * match   - found in a source as written
 * check   - something close exists; a person must look
 * missing - not found in any supplied source
 */
export type Status = 'match' | 'check' | 'missing';

export interface Finding {
  claim: Claim;
  status: Status;
  reason: string;
  passage?: Passage;
  /** For quotes: the closest wording found in the source. */
  closest?: string;
}

export interface Report {
  findings: Finding[];
  counts: Record<Status, number>;
}
