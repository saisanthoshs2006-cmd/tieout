# Technical decisions

| Decision | Why | Cost |
| --- | --- | --- |
| Rules, not a language model, for matching | Repeatable, explainable, private, free | No paraphrase or meaning checks |
| Three results instead of a score | A score invites trust it has not earned | Less compact |
| TypeScript core shared by web and CLI | One set of behaviour and tests | Browser and Node need different pdf.js builds, passed in by the caller |
| No UI framework | One screen; less to install and audit | Lists are redrawn by hand |
| Static site | Nothing to run or secure; documents stay local | No shared team review |
| DOCX read with `fflate` | Only paragraph text is needed | Footnotes, headers and footers are not read |
| IRYS Blackboard over MCP | A documented, open-source, local interface that adds lasting provenance | CLI only |
| Exit code 1 on unfound claims | Works in CI and pre-commit hooks | Calculated figures also trigger it |

## A bug the example caught

The first version scored context over a whole paragraph. It marked "18% reported late payments" as Found because the paragraph mentioned late payments (31%) and, separately, 18% of traders closing. Context is now scored per sentence, the closer figure is reported, and `tests/verify.test.ts` covers it.

## Why doubtful matches go to Check

An earlier version said Found when the number matched and the words overlapped. A test set showed it passing the wrong city, year, unit and direction. Any detected difference now gives Check. This raises some false alarms, which cost a reader seconds; a false Found costs their trust.
