# Contributing

1. Open an issue describing the draft text, source text and the result you expected. Do not paste private documents.
2. Add a failing test in `tests/` before changing matching rules.
3. Run `npm run typecheck && npm test && npm run test:e2e`.

Good first areas: number words ("fifteen"), more date formats, DOCX footnotes, moving matching to a Web Worker, other languages.
