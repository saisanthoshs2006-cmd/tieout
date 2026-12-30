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
| **Found** | The exact wording, or the figure near related wording, is in a source |
| **Check** | Something close exists: a changed quote, an omission, a rounded figure, a different unit or a different subject |
| **Not found** | Nothing matching is in the files you supplied |

- Reads PDF (with page numbers), DOCX, Markdown and text.
- Treats `₹30 lakh crore`, `Rs 30,00,000 crore` and `INR 30 trillion` as the same amount.
- Calls out changes to words such as *not*, *only*, *may* and *never*.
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

- Only quotes of 4 or more words and figures written in digits are checked. A false sentence with neither is not examined.
- Figure matching compares shared words, so it can miss a swapped subject or ask you to check a correct paraphrase.
- English-oriented. Scanned PDFs need OCR first. PDF passages are whole pages, and tables may extract out of order.
- Very large source sets can freeze the page for several seconds.
- Calculated figures (sums, ratios) show as Not found.

## Known dependency warning

`npm audit` reports a high-severity memory-exhaustion advisory in `zod` 3, which `@iqidis/blackboard-mcp` requires, with no fix available when this was written (30 December 2026). The web app does not include it. In the CLI, `--blackboard` starts that server locally and feeds it only your own run; leave the flag off to avoid starting it.

## Similar projects

Claim and number checking is not new. See [factfence](https://github.com/techdevfun/factfence), [hallucination-detector](https://github.com/jinu-kim-ai/hallucination-detector) and [anti-hallucination](https://github.com/Jegoba90/anti-hallucination). TieOut's focus is a private browser workflow for your own PDF and DOCX files, altered-quote detection and Indian number units.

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
