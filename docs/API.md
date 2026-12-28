# CLI & API · 命令与数据契约

Run `node cli.mjs help` or the installed project binary `dag-anything help`. Use `--version` or `-v` for the package name, version and active Node runtime in one JSON object. Resolve relative paths from the caller’s current directory. Direct input files must be regular files. Windows paths exclude UNC, reserved devices, drive-relative names and alternate streams. A case directory contains state.json, review.html and a receipt written last. A missing or inconsistent receipt invalidates a directory. Keep the previous directory. Every change creates a new one. Commands that only read a case also accept a native state file. A read performed on a directory verifies its receipt and regenerates its preview for comparison.

| Operation | Command arguments |
|---|---|
| Start from UTF-8 | `new ANSWER OUT_DIR [--source FILE ...]`. Use - for one stdin input. `init ANSWER [SOURCE ...] --out BOOK` writes a raw work file. |
| Bring a workspace back | `import STATE_JSON OUT_DIR`. Accepts dag-work/2 or dag-studio/2. |
| Check the package | `verify CASE [--parent CASE]`. Content and event-prefix integrity only. |
| Check structure | `check CASE [--at N] [--strict]`. Strict exits 1 on open paths, conflicts, warnings, cautions or an active simulation. Clean does not imply true. |
| Find a target | `list CASE [--offset N --limit N --all]`. The normal list contains answer claims. --all includes intermediate statements and roots. |
| Inspect one node | `show CASE ID [--depth 0..4] [--without ID ...] [--out FILE]`. Use --save to write a file and also print it. Depth limits the view, never the full calculation. |
| Locate text | `blocks CASE --ref s1 [--offset N --limit N]` or `find CASE QUOTE [--ref s1 --limit N]`. Exact starts are zero-based UTF-16 offsets for literal substrings in one indexed block. |
| Add one link | `add CASE SELECT OUT_DIR --ref s1 --relation supports --quote TEXT [--start N --join any --reason TEXT --by manual]`. Use --file instead of --ref for a new source. |
| Record uncertainty | `unknown CASE SELECT OUT_DIR --reason TEXT`. For pending claims without counterlinks. |
| Reconsider | `reopen CASE SELECT OUT_DIR --reason TEXT [--retire-counters]`. Preserve challenges unless explicitly retired. |
| Update a file | `change CASE s1 NEW_TEXT OUT_DIR [--expect SELECT]`. Use --expect when using an earlier selection. `candidates CASE` lists old quote positions, including ambiguous and missing text. No automatic reattachment. |
| Scope an assistant task | `ask CASE ID [--include s1.1 ...] [--expect SELECT] [--lang en] --out REQUEST_JSON`. One pending item only. No implicit adjacent claims, file names, reference titles or automatic passage selection. |
| Apply that task | `apply CASE REQUEST_JSON REPLY_JSON OUT_DIR`. The matching request and state are required. apply and change can write a raw state via --out FILE instead of OUT_DIR. |
| Simulate | `state CASE [--at N] [--without ID ...]`. Read effective and original coverage separately. |
| Hand off a claim | `handoff CASE CLAIM [--branch NODE] [--without ID ...] --out FILE`. Use ticket for a Chinese plain-text summary. A branch must be reachable through premises or incoming side links. |
| Portable review | `report CASE [--at N --expect-head HEAD --lang en] [--without ID ...] --out PAGE`. Includes source history through the selected revision and its simulation. Later revisions are excluded. |
| Actual projection | `export CASE [--at N --expect-head HEAD] --out FILE`. Writes dag-anything/1 without simulations or event history. |

Use `@FILE` in place of SELECT for a show record, `-` for stdin, or a complete ticket. A stale or simulated selection cannot update the state. Reselect, inspect and decide again. `--out` is quiet, exclusive and never overwrites. Do not combine it with --save. Specify only canonical nonnegative decimal integers for revisions. State, handoff, ticket and report accept --drop-source and --drop-node to disambiguate IDs. Simulation options extend the stored simulation. Restore in the reader to clear it. Do not mistake opening an earlier report for editing an original case.

Exit 0 means the requested operation finished. Exit 1 is a strict review finding, 2 invalid input, 3 conflict or reserved destination, 4 integrity failure, 5 a system error. Errors use structured stderr. Incomplete writes can leave a partial directory. Only use verified receipts. Keep a fresh destination for retries.

For reproducible agent workflows, compare the stateId of blocks or find with the show selection. Use ask --expect @selection.json or request(state, id, include, lang, selection.ticket) to bind prior passage approval to this exact state. IDs identify positions within one revision. To include passages of a revised or newly added source you must provide a current selection. Missing approval returns approval_required, an old ticket returns stale_ticket and selecting the wrong item returns wrong_target. Run show again, check blocks in the new state, then reapprove. A retired excerpt cannot be used as a new assistant focus. Start at the affected claim instead. Reserve a and s1 through s999999 for sources when proposing node IDs. Use change only for an existing source.

A handoff includes a zero-based index for --at and a one-based revision for display. For exact replay pass `--at INDEX --expect-head HEAD` to `report` or `export`, using the handoff’s `index` and `head`. Passing a display number as an index without the digest can select a later revision. A mismatch returns 3 without creating a file. The event head does not encode simulation, draft or reading position. Restore those from the matching workspace or explicitly repeat the withdrawal flags. Keep the matching input for apply outside the checkout or in an ignored *.local/ directory. Only the reviewed prompt is intended for an assistant. Pasted answers use Markdown segmentation. English abbreviations may still split into multiple items. For exact material line endings, import UTF-8 files. Use a fresh handoff after any change.

```sh
node cli.mjs show "$CASE" q2 --out "$SAFE/current.json"
node cli.mjs blocks "$CASE" --ref s1
node cli.mjs ask "$CASE" q2 --include s1.2 --expect "@$SAFE/current.json" --out "$SAFE/request.json"
```

Here CASE is a trusted case with q2 pending and SAFE is a fresh directory outside the repository. Check source identity, stateId and the actual passage before including it. --include is repeatable. The matching local input contains the full review and must stay local. The reader can save it next to the request action. Only the reviewed prompt goes to an assistant.

精确回放时，把交接单的 index 传给 --at，head 传给 --expect-head。revision 是从 1 起算的显示序号，误作索引且缺少摘要可能打开较晚版本。更换或新增的来源需要先重新 show，核对 blocks 的 stateId 与实际原文，再用 --expect 交回新选择。网页的配套输入含完整历史，请留在仓库外。

## One core

```js
import {create, focus, extend, handoff} from './src/index.mjs';
const work = await create('The record updates immediately.', ['A staff scan updates the record the next day.']);
const selection = await focus(work, 'q1');
const next = await extend(work, selection.ticket, {
  relation: 'contradicts', ref: 's1',
  quote: 'A staff scan updates the record the next day.'
});
const review = await handoff(next.state, 'q1', {without: ['s1']});
console.log(review.dependencies.nodes[0].direction); // U
```

The public module also exports list, request, submit, reopen, updateSource, unknown and parseNative. See [public exports](../src/index.mjs), [event transitions](../runtime/engine/src/work.mjs), [effective state](../runtime/ui/verdict.mjs) and [scoped task creation](../runtime/engine/src/task.mjs). The browser build binds these same modules locally. Case I/O uses [files.mjs](../src/files.mjs). Additional details are in the executable contract tests in `tests/bridge.test.mjs` in the full source archive.

## Scope and meaning · 范围与含义

- A selection is bound to the case state including the reading layer. A request binds one target, explicit block IDs, language and text to a ticket. A dag-request/3 wraps a dag-task/3 and the prompt. Only prompt is for the assistant. Replies use dag-proposal/2. Every field is validated before the event is committed. This checks correspondence and structure, not meaning. No approved source means no evidence blocks. Use --include, never --pin. Internal legacy jobs exist for replay only.
- S proposed support, R challenge, C both, U missing evidence, P pending, H assumption, X withheld. Positive paths point from claim to premise. A challenge points from counterevidence to claim. All requires every premise. Any accepts a surviving alternative. Duplicate text is not an independent observation. Cycles are preserved and excluded from positive support.
- `review` is a review signal. `semanticReview: not_assessed` and `truth: not_checked` always apply. The before/after cue and scope reminders can miss real errors or flag harmless text. The structural summary is for underlying links. Effective targets describe the selected simulation. A challenge withdrawn without positive support leaves U.
- One case supports up to 40 texts and 240,000 UTF-16 units, 1,600 answer items, 2,400 nodes, 24 versions including the seed. One local request includes up to 24 chosen blocks and 12,000 passage units. A block is at most 600 units. Manual excerpts cannot cross block boundaries. Positions are UTF-16 half-open intervals, occurrence numbers start at 1. Native work files are limited to 8 MiB, complete workspaces to 20 MiB. A focused record is bounded and may be truncated.
- 状态文件保存原始材料与事件。单项查看带有选择票据；模拟、历史视图和已终止条目不提供可编辑票据。复制票据不能证明作者身份。选句交接保留所选目标、关联依据、反证和版次，不会替你检查其中是否有敏感文字。新材料仅作候选，须重新选择位置。临时撤回不表示已删除材料。
