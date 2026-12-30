# Architecture

```mermaid
flowchart LR
  F[PDF / DOCX / MD / TXT] --> D[documents.ts<br/>passages with location]
  T[Draft] --> C[claims.ts<br/>quotes and figures]
  C --> V[verify.ts]
  D --> V
  V --> R[Report]
  R --> W[Web app]
  R --> L[CLI]
  L -. --blackboard .-> B[IRYS Blackboard MCP<br/>local stdio server]
```

`src/core` has no DOM or Node dependency and is shared by both front ends.

| File | Job |
| --- | --- |
| `documents.ts` | Validate files and split them into located passages |
| `numbers.ts` | Turn written figures into comparable values with a unit and precision |
| `claims.ts` | Pick out quotes and figures with their sentences |
| `context.ts` | Word-list rules for subject, period, direction and negation |
| `verify.ts` | Match claims to passages and explain the result |
| `export.ts` | Markdown report |
| `cli/blackboard.ts` | MCP client for the IRYS Blackboard server |
| `web/main.ts` | Interface |

## Matching

**Quotes.** Text is normalised, then searched for exactly. Otherwise passages sharing adjacent word pairs are searched with a sliding window and longest common subsequence. A similarity of 0.7 or higher is reported as altered, with the added and missing words.

**Figures.** Each figure gets its own clause, so in "Chennai had 500 and Bengaluru had 800" the 500 belongs to Chennai. A figure is Found only when the value matches and none of these differ: capitalised names, common opposite groups, year/quarter/month, currency, unit, sign, rise or fall, negation, "only", limits such as "up to", and ranges. Any difference gives Check with the reason. A more precise source value that rounds to the draft figure is also Check.

**Coverage.** Sentences with no quote or figure are listed as not examined.

## Privacy and security

- No backend. The web app makes no requests with your content, and a Content Security Policy limits it to its own origin.
- Draft and source text is inserted as text, never as HTML.
- Files are limited to 20 MB and drafts to 100,000 characters.
- `--blackboard` stores full source text under `.blackboard/`. Delete it for sensitive documents. The folder is git-ignored here.
