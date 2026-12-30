# TieOut

**Check every quote and figure in a draft against your own source files.**

**Live app:** https://saisanthoshs2006-cmd.github.io/tieout/

AI assistants and tired authors both change numbers, drop a "not" from a quote, or cite a figure that is nowhere in the source. TieOut lists each quote and figure in your draft, shows the passage it came from, and tells you which ones you still need to check.

It runs in your browser or terminal. No account, no API key, no AI model, and your documents are not uploaded.

![TieOut checking a fictional example](docs/screenshot-results.png)

## Who it is for

Students, researchers, analysts, and legal or policy teams who write from source documents and are accountable for the numbers.

## What it does

| Result | Meaning |
| --- | --- |
| **Found** | The wording or figure is in a source, with no difference detected |
| **Check** | Something close exists: a changed quote, an omission, a rounded figure, a different unit or a different subject |
| **Not found** | Nothing matching is in the files you supplied |

- Reads PDF (with page numbers), DOCX, Markdown and text.
- Treats `₹30 lakh crore`, `Rs 30,00,000 crore` and `INR 30 trillion` as the same amount.
- Calls out changes to words such as *not*, *only*, *may* and *never*.
- Compares each figure's subject, period, unit, sign and direction, not just the number.
- Reads numbers written in words, and both ends of a range.
- Lists the sentences it did **not** examine.
- Lets you mark each claim Confirmed or Needs fix, then export a report.

**"Found" does not mean true.** It means the text is in your source.

## Run it

Needs Node.js 22.13 or later.

```bash
npm ci
npm run dev        # open the address it prints
```

Click **Load fictional example** to try it.

### Command line

```bash
npm run build:cli
node dist/cli/cli/main.js examples/draft.md --source examples/source.md
```

The exit code is `1` when something is not found, so it can guard a CI job. Add `--strict` to fail on "Check" results too, `-o report.md` to save a report, or `--json` for data.

## IRYS integration

```bash
node dist/cli/cli/main.js examples/draft.md -s examples/source.md --blackboard
```

This starts IRYS's open-source [`@iqidis/blackboard-mcp`](https://www.npmjs.com/package/@iqidis/blackboard-mcp) on your machine and records the run: each source as a document, each claim as an entry with its passage, unfound claims as gaps, and open questions as signals. It writes an HTML graph under `.blackboard/`. An agent connected to the same Blackboard server from that folder can read the findings later.

What this is **not**: TieOut does not use the hosted IRYS platform or a Long-Context API. We found no public documentation for such an API while building. The Blackboard package makes no model calls, and the matching is done by TieOut. The confidence scores written to it are fixed values for Found, Check and Not found.

## Limits

- Only quotes of 4 or more words and figures are checked. A sentence with neither is listed as not examined.
- Subject, period, unit and direction are compared with word lists, not understanding. **It can still say Found when roles are swapped** ("Asha paid Ravi" and "Ravi paid Asha"), or when a subject is written in lower case and is not in the list of common opposites.
- It can also ask you to check a sentence that is correct but worded differently.
- Written for English. Scanned PDFs need OCR first. PDF locations are page numbers, and tables may extract out of order.
- Very large source sets can freeze the page for several seconds.
- Calculated figures (sums, ratios) show as Not found.

## Known dependency warning

`npm audit` reports a high-severity memory-exhaustion advisory in `zod` 3, which `@iqidis/blackboard-mcp` requires, with no fix available when this was written (30 December 2026). The web app does not include it. In the CLI, `--blackboard` starts that server locally and feeds it only your own run; leave the flag off to avoid starting it.

## Similar projects

Checking quotes and figures against sources with fixed rules is not new. See [Footnote](https://github.com/adwitiyashukla/footnote), [Verbatimeter](https://pypi.org/project/verbatimeter/), [citefact](https://pypi.org/project/citefact/) and [Source Checker](https://apify.com/plainsieve/source-checker). We have not compared their accuracy with TieOut's. TieOut's focus is a free browser workflow where your PDF and DOCX files stay on your device, with page-level evidence, a list of what was not examined, and Indian number units.

## Development

```bash
npm run typecheck
npm test                     # unit, document, CLI and Blackboard tests
npx playwright install chromium
npm run test:e2e             # browser tests
```

Read [architecture](docs/ARCHITECTURE.md), [technical decisions](docs/DECISIONS.md), [deployment](docs/DEPLOYMENT.md), the [demo script](docs/DEMO.md) and [go-to-market plan](docs/GO-TO-MARKET.md). See [CONTRIBUTING](CONTRIBUTING.md) to help.

Built for IRYS Presents Prove & Build, Challenge 02. The code and documentation were written with an AI assistant (Claude).

## Licence

[MIT](LICENSE)
