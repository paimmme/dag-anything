# 0.4.0 · Review an answer offline

[Download the reader](https://github.com/paimmme/dag-anything/releases/download/v0.4.0/index.html) · [All assets](https://github.com/paimmme/dag-anything/releases/tag/v0.4.0) · [MIT License](../LICENSE.md)

Open `index.html` in a desktop browser. In the fictional cache replay, select request E to see why a 40% drop in median latency leaves one request slower. Withdraw the timing log and restore it. Try your own text with **New**.

- Follow a claim to its exact source, inspect a calculation, and record a challenge, an assumption or a gap.
- Keep revisions in a local workspace. Reconfirm passages after a source change. Export a reader through the displayed revision or a complete workspace for later edits.
- Use the CLI and JavaScript API on the same data. A scoped assistant request contains the selected claim and approved passages. The matching CLI input contains full materials and stays local.

The software checks structure and quotation locations. People still assess meaning and truth. Withholding is a simulation. Reports may retain the original text. Read [data handling](../SECURITY.md) before sharing.

## Opening earlier reviews

Native `dag-work/2` and `dag-studio/2` data remain readable. A case directory binds its stored preview to the build that made it. Verify an earlier case with its original CLI, keep the original directory and import the trusted state into a new directory with `node cli.mjs import old/state.json new-case`. Recheck the selected evidence and regenerate pending requests. Keep the original application for unfinished tasks from older projections.

For a historical report, pass the handoff’s `index` and `head` to `--at` and `--expect-head`. A displayed revision number starts at one. A replay index starts at zero. Restore any simulation separately from the matching workspace or withdrawal flags.

## Rebuild and verify

Use Node.js 22+, npm, Python 3.10+ and Git in a clean, trusted checkout. Choose two new destinations outside the checkout. On Windows, use `python` if it selects the required Python version.

```sh
python3 -IB tools/review_tree.py
python3 -IB tools/review_tree.py --tree HEAD
node tools/check.mjs --tracked
python3 -IB tools/release.py ../build-a
python3 -IB tools/release.py ../build-b
git diff --no-index --exit-code --quiet ../build-a ../build-b
git diff --exit-code HEAD --
```

The first three commands inspect a Git checkout. With the standalone source ZIP, run `node tools/check.mjs` instead. The Git tree also includes CI, templates and the tree checker. GitHub’s automatic source archives represent that tree. The named source ZIP below is a separate build.

| Generated file | Contents |
| --- | --- |
| `index.html` | The standalone reader, byte-identical to the copy in both archives |
| `dag-anything-0.4.0-source.zip` | Sources, examples, tests, build tools and optional project Skill |
| `dag-anything-0.4.0.tgz` | Local CLI and API package, with `private: true` to prevent registry publication |
| `dag-anything-0.4.0.lock.json` | Source ZIP members, byte lengths and SHA-256 digests |
| `dag-anything-0.4.0.receipt.json` | Tool versions, test inventory, archive and reader digests, install and removal results |
| `SHA256SUMS` | SHA-256 for the other five generated files |

The builder tests the extracted ZIP, regenerates the examples, diagrams and HTML, and stages only the approved package files. It checks an offline npm pack, normalizes the tarball metadata, then installs, exercises and removes the exact resulting package in a temporary project. Running `npm pack` directly in a working tree can pick up extra local README files. Use the isolated builder. Compare the file list as well as the digests. Discard incomplete results if a build exits unsuccessfully and retry with a fresh destination.

For the same bytes, use the same source and toolchain. Other runtimes can change the receipt and checksums. Compression differences can also change the TGZ. Investigate unexplained differences before distributing anything. Check known local output names, renamed files and reachable history separately. Never rely on a checksum stored next to an archive to identify its author.

The two MP4 walkthroughs are reviewed editorial attachments. They are independent of the build and listed separately with their digests in the release notes. No recordings, secrets, registry credentials or network access are needed to build the six files above.

## 中文说明

保存并打开单页即可逐句审读。点开缓存示例的请求 E，查看反证，试撤并恢复日志。程序核对结构和引文位置，判断仍需复核。试撤不会脱敏，配套输入和完整工作区请留在本地。

旧目录的预览与生成它的版本绑定。先用原 CLI 验证，保留原件，再将可信的 `state.json` 导入新目录，重新核对材料范围。回放时用交接单的 index 和 head。构建生成单页、源码 ZIP、本地 TGZ、清单、回执和 SHA256SUMS。两个演示视频另行核对。使用 [本地安装与卸载指南](DEVELOPMENT.md#local-cli)，无需访问 npm 注册表。
