# DAG Anything

[简体中文](README.zh-CN.md) · [CLI and API](docs/API.md) · [Development](docs/DEVELOPMENT.md) · [Release notes](docs/RELEASE.md)

Check an answer one claim at a time. Follow a sentence to its exact source, inspect the calculation and see what changes when you withhold a source.

**[Download the offline reader](https://github.com/paimmme/dag-anything/releases/download/v0.4.0/index.html)** · [23-second demo](https://github.com/paimmme/dag-anything/releases/download/v0.4.0/dag-anything-en.mp4) · [SHA-256 checksums](https://github.com/paimmme/dag-anything/releases/download/v0.4.0/SHA256SUMS)

Save `index.html` and open it in a desktop browser. The file includes both languages and two fictional examples. No account, server, model key or installation is needed. If you have the source, open [the local copy](index.html#en/q2).

[![A synthetic cache replay. Median latency fell 40%, request E took 70 ms longer, and the bill is still unknown.](docs/figures/cache-en.svg)](https://github.com/paimmme/dag-anything/releases/download/v0.4.0/index.html)

## Try the cache example

1. **Every request got faster.** Open row E. It went from 240 to 310 ms. Withhold the timing log. The challenge disappears, leaving a gap. Restore the source.
2. **Median latency fell 40%.** Open the median row to check the calculation. Sorting five observations gives middle values of 200 and 120 ms.
3. **The bill will fall 40%.** Open the assumption under the third claim. The records provide neither rates nor billed usage.

These are fictional [timings](examples/cache/en/timings.txt) and a [method](examples/cache/en/method.txt) with prepared review links. Try **Examples → Review it yourself** for a blank review or [after-hours returns](index.html#en/library/q2) to test alternatives.

## Your own review

Paste an answer or choose **New**. Add authorized sources separately. For exact line endings, import UTF-8 files. A pasted answer uses Markdown segmentation. A URL does not fetch the page.

- Select a claim and choose **Link evidence**. Select a specific occurrence and record support, a challenge, a qualification or a gap. Use **Reopen** to revise the interpretation.
- For assistant help, use **Scoped request**. Only the selected item and authorized passages enter the prompt. Inspect it before copying. The matching input for CLI apply contains the complete local materials. Keep it outside Git and do not send it to the assistant.
- Export before leaving. HTML contains history through the displayed version. A full workspace can include later revisions. Withholding changes the simulation and **does not redact** the material.

Checks validate links, quoted text and file consistency. People or agents propose meaning. An exact quote can still point the wrong way. See [data handling](SECURITY.md).

## Check the same claim from a terminal

Use Node.js 22 or later in the extracted source directory. The CLI runs without installing dependencies.

```sh
node cli.mjs show examples/cache/en/work.json q2
node cli.mjs show examples/cache/en/work.json q2 --without s1
```

Compare `effective.direction` and `sideSummary.activeCounters`. R with one active challenge becomes U with none. Both views report `truth: "not_checked"`.

Build a new review from the text files in a POSIX shell. The selection file carries the ticket.

```sh
RUN=$(mktemp -d)
node cli.mjs new examples/cache/en/answer.txt "$RUN/base" --source examples/cache/en/timings.txt --source examples/cache/en/method.txt
node cli.mjs show "$RUN/base" q2 --out "$RUN/pick.json"
node cli.mjs add "$RUN/base" "@$RUN/pick.json" "$RUN/review" --ref s1 --relation contradicts --quote "E    240 ms  →  310 ms"
node cli.mjs verify "$RUN/review" --parent "$RUN/base"
node cli.mjs handoff "$RUN/review" q2 --out "$RUN/claim.json"
node cli.mjs report "$RUN/review" --lang en --out "$RUN/review.html"
printf '%s\n' "$RUN/review.html"
```

Only the second claim is reviewed here. The source tree includes an optional project Skill at `.agents/skills/dag-anything/SKILL.md`. Try asking it to review only request E in the two example files. Nothing searches your chats or automatically sends data.

## Downloads and license

- [Source ZIP](https://github.com/paimmme/dag-anything/releases/download/v0.4.0/dag-anything-0.4.0-source.zip) includes the CLI, tests and optional Skill. Run `npm run check` from the source root.
- [Local CLI package](https://github.com/paimmme/dag-anything/releases/download/v0.4.0/dag-anything-0.4.0.tgz) installs into a separate project. [Install and remove it offline](docs/DEVELOPMENT.md#local-cli). There is no npm registry step.
- [All release assets](https://github.com/paimmme/dag-anything/releases/tag/v0.4.0) include the file checksums and build information. The repository also contains contribution templates and CI.

[MIT License](LICENSE.md) © 2026 paimmme · [Materials](NOTICE.md)
