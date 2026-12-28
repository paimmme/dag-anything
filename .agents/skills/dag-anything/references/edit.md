# Local review actions

Resolve the CLI from the Skill root. In the commands below `dag` denotes `node /path/to/DAG-Anything/cli.mjs`. Replace placeholders with the user's actual paths. Each change creates a new directory.

```sh
dag find original "exact quote" --ref s1
dag show original q2 --out selected.json
dag add original @selected.json reviewed --ref s1 --relation contradicts --quote "exact quote" --start 68 --by codex
dag verify reviewed --parent original
dag handoff reviewed q2 --out claim.json
dag show reviewed q2 --without s1
```

Use the observed UTF-16 start, not the example number. Repeated quotes require a deliberate location. A copied passage is not another independent observation. Select supports, contradicts or qualifies explicitly. When adding to existing support, --join all requires both and --join any makes each sufficient. For a missing basis use `unknown CASE @selected.json NEXT --reason TEXT` on a pending claim. A conflicting condition or reversed timing can invalidate a proposed link even when the quote is exact.

For a pending claim, save `show CASE q2 --out current.json`. Use `blocks CASE --ref s1` to inspect approved local material. Match its stateId to that selection. Block IDs may change meaning after any source edit. Only include passages the user authorized for this task. `ask CASE q2 --include s1.2 --expect @current.json --out request.json` produces a bounded request. Without --include it contains the target only. Pins are not permissions. Inspect the actual prompt. Never send it elsewhere without specific permission. Keep the request file, write the matching dag-proposal/2 reply and run `apply CASE request.json reply.json NEXT`. Report proposals as proposals. Use `show` again after a change and `reopen CASE @selected.json NEXT --reason TEXT` to correct an earlier interpretation. Add --retire-counters only to explicitly retire erroneous challenges.

For handoff replay use index with --at and compare head. Keep full-history files outside Git or under *.local/.

For changed material use `change CASE s1 NEW_TEXT NEXT --expect @selected.json` with a fresh editable selection. Previous quote matches are candidates only, listed by `candidates NEXT`. A stale ticket is a conflict. Do not retarget automatically. Recheck version, scope, and evidence. Simulated or historical selections cannot authorize edits. Keep all originals.
