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
  /** Measurement unit written after the figure, e.g. "km" or "pp" (percentage points). */
  unit?: string;
  /** Both ends, when the figure is part of a range such as "10 to 15%". */
  range?: [number, number];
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
  /** The source sentence that the result is based on. */
  evidence?: string;
}

export interface Report {
  findings: Finding[];
  counts: Record<Status, number>;
  coverage: Coverage;
}

export interface Coverage {
  /** Sentences in the draft, headings excluded. */
  sentences: number;
  /** Sentences that held at least one quote or figure TieOut could check. */
  examined: number;
  /** Sentences nothing was checked in. */
  unexamined: string[];
}
