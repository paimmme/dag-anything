# Contributing

Start with [the cache example](README.md) or [中文说明](README.zh-CN.md). Pick the second sentence, open its challenge, withhold the source and restore it. The useful distinction to preserve is between a proposed link, a missing basis and an active challenge.

Please use invented text. For a normal bug, include the smallest claim and source that show it, the active revision, your expected result, what happened and the browser or CLI version. A short before/after example is enough. Do not attach a real workspace, a saved HTML report, customer material or local paths. Follow [SECURITY.md](SECURITY.md) for possible security or data exposure issues.

## Make a change

Use Node.js 22 or later, Python 3.10 or later and Git. Run these commands from a clean checkout. The standard check compares generated files in memory without writing them.

```sh
node --version
npm run check
python3 tools/review_tree.py --tree HEAD
node tools/check.mjs --tracked
```

No runtime install or API key is required. For changes to reader interactions, see [the browser test guide](docs/DEVELOPMENT.md). For a change to a review command, add a small test that can distinguish the intended state from a misleading one. Try an inactive source or the wrong revision. Report both what you ran and what you did not check.

## Review the files that will ship

- Files for the release bundle are in `tools/files.txt`. Repository-only files are in `tools/repo-only.txt`. Keep each list sorted. New files need an explicit place and a reason.
- Edit sources first. When changing the fictional fixtures, regenerate with `node examples/generate.mjs` and `node examples/cache/generate.mjs`. Update both diagrams using `node tools/figure.mjs`. Rebuild the reader after changes to its inputs. Do not edit generated JSON or the HTML by hand.
- For changes to bundled files, propose checksums outside the repository and inspect the diff.

```sh
node build.mjs
scratch=$(mktemp -d)
python3 tools/review_tree.py --manifest-to "$scratch/SHA256SUMS"
diff -u SHA256SUMS "$scratch/SHA256SUMS"
```

A diff exit code of 1 means the manifests differ. If every change is expected, update the tracked manifest from the reviewed copy, run `npm run check`, and stage only the intended files. Run `python3 tools/review_tree.py` to check the staged snapshot. The staged check does not inspect your entire history or prove ownership.

Please identify third-party material, modifications and the applicable terms. If you cannot establish permission, describe the issue without attaching the material. Only submit changes you can contribute under the project’s [MIT License](LICENSE.md).

## 中文速查

先用虚构缓存案例试撤和恢复第二句的反证。提交问题时给出最小虚构例、版本、预期与实际结果。请勿上传真实工作区、HTML 报告、个人路径或认证信息。涉及安全或隐私时按 [SECURITY.md](SECURITY.md) 处理。

发布包与仓库文件分别列清单。修改生成输入后，在干净副本按上面的命令重建并核对摘要差异。仅在确认改动范围后更新清单。提案需列明已测、未测和外部材料来源。
