# Developer checks and local artifacts

## Quick check

Start in a clean source checkout or the unpacked source ZIP, inside the directory containing package.json. The reader is self-contained. CLI and JavaScript API consumers need Node.js 22 or newer. A normal source checkout needs no npm install.

```sh
node cli.mjs --version
node cli.mjs show examples/en/work.json q2
node tools/check.mjs
node --test "tests/*.test.mjs"
```

The final two commands are also available as `npm run check`. Run `node tools/check.mjs --tracked` in a clean Git checkout to require the tracked inventory and executable bit to match, with no staged or unstaged changes to tracked paths. It is independent of the caller’s current directory. The check never refreshes outputs or hashes implicitly. When packaging a Git checkout, the release script enforces the tracked, index and tree checks again. A release ZIP does not contain Git metadata or the repository-only inventory.

## Local CLI

Download [the local package](https://github.com/paimmme/dag-anything/releases/download/v0.4.0/dag-anything-0.4.0.tgz) from the GitHub release. Check its SHA-256 against the [release checksums](https://github.com/paimmme/dag-anything/releases/download/v0.4.0/SHA256SUMS) before installing. Copy the TGZ into a fresh directory outside your source tree. The following initialization is for a new directory and fails if package.json already exists.

```sh
node -e "require('node:fs').writeFileSync('package.json',JSON.stringify({name:'dag-review-local',version:'1.0.0',private:true}),{flag:'wx'})"
npm install --prefix . --offline --ignore-scripts --no-audit --no-fund --save-dev --save-exact ./dag-anything-0.4.0.tgz
```

On macOS or Linux, run the installed bin link directly.

```sh
./node_modules/.bin/dag-anything --version
./node_modules/.bin/dag-anything show node_modules/dag-anything/examples/en/work.json q2
```

On Windows PowerShell, use the generated command shim. Use the same working directory and install flags as above. No execution policy change is required to select the .cmd files.

```powershell
& .\node_modules\.bin\dag-anything.cmd --version
& .\node_modules\.bin\dag-anything.cmd show .\node_modules\dag-anything\examples\zh\work.json q2
```

Use `npm.cmd` if PowerShell blocks the npm script shim. To remove the dependency, run the following in that consumer directory.

```sh
npm uninstall --prefix . --offline --ignore-scripts --no-audit --no-fund dag-anything
```

npm manages the consumer's package.json, lockfile, node_modules and local bin links. The downloaded tarball and any review cases remain yours. No global install, npm link, shell profile edit, automatic Skill registration or registry credentials are needed. The release smoke test also isolates npm's cache and user configuration. For the underlying options see [npm install](https://docs.npmjs.com/cli/v11/commands/npm-install/) and [npm uninstall](https://docs.npmjs.com/cli/v11/commands/npm-uninstall/).

## Dependencies and scope

| Activity | Requirements |
|---|---|
| Open index.html | A recent desktop browser with local JavaScript enabled. All example and rendering code is embedded. |
| Run the CLI or import the library | Node.js 22+, built-ins only. The only package exports are the main module and `dag-anything/files`. |
| Check a source tree | Node.js 22+. Git is required only for --tracked. The tests create temporary files, aliases and a real file symlink. Windows runners must be able to create these links. |
| Build local artifacts | Python 3.10+ standard library, Node.js 22+ and its npm CLI on PATH. The release tool checks an actual npm pack, install and uninstall. No npm package dependencies. |
| Optional browser exercise | A separately installed playwright-core and desktop Chrome. Set PLAYWRIGHT_CORE and CHROME_PATH as needed. Use a recent version that supports visible locator filters. |

`npm run browser` runs both optional headless exercises with offline contexts and a clipboard substitute. Use `node tests/experience.mjs OUT` for the bilingual interaction screenshots or `node tests/browser.mjs OUT2` for the library workflow. Use new output directories outside the project. The source ZIP also includes `node tools/capture.mjs OUT3` for two silent walkthroughs. This requires FFmpeg with libx264. It records offline browser frames with a drawn pointer and timed pauses. Keep captures out of Git. No third-party test libraries, browser binaries, credentials or CI actions are bundled.

## Changing a reviewed tree

Keep local review outputs out of all three inventories, even as documentation examples. The Node and Git checks reject known export basenames in subdirectories too. Only examples/{en,zh}/work.json and examples/cache/{en,zh}/work.json are exceptions, with exact case and independent regeneration checks. A filename rule cannot identify arbitrarily renamed or disguised data. Review added bytes, upstream rights and reachable history before distribution.

1. Read the affected engine, UI and CLI tests. Keep both routes on the same state implementation.
2. For deliberate changes to the fictional inputs, regenerate with `node examples/generate.mjs` and `node examples/cache/generate.mjs`, then `node tools/figure.mjs`. After changing UI, engine or samples, run `node build.mjs`. Review the resulting diffs. If index.html drifted unintentionally, investigate before writing anything.
3. Keep `tools/files.txt` sorted with one exact source path per line. It excludes SHA256SUMS itself. The Git checkout has a separate tools/repo-only.txt for contribution templates, CI and tree inspection. Do not combine the lists. Git-only checks run in a checkout, not from the smaller source ZIP. The separate `package.json` files list is the smaller installed product. Never include cases, credentials, a personal configuration or an unreviewed third-party file.
4. Use `node tools/check.mjs --refresh` only after reviewing changes. It validates the rules and replaces SHA256SUMS via a new file. The legacy `--manifest` creates a missing manifest only. Review the digest diff, run the regular check, then commit intentionally. On POSIX, preserve the executable bit with `chmod +x cli.mjs`. If the filesystem cannot represent that bit, set it in the index with `git update-index --chmod=+x cli.mjs`.
5. In a trusted checkout inspect the staged content with `python3 -IB tools/review_tree.py` and the immutable intended tree with `python3 -IB tools/review_tree.py --tree HEAD`. Review inventory changes independently. Check the committed revision with --tracked. From that checkout, run the [release procedure](RELEASE.md). Start with a clean, trusted tree.

## CI strategy

Pushes to `main`, pull requests and manual runs trigger the workflow. Tag pushes do not repeat the jobs. The workflow tests Node 22, 24 and 26 on Ubuntu and Windows, plus Node 24 on macOS. It uses Python 3.12. Its scope is source validation, testing the extracted ZIP and installed CLI, and a second build on the Ubuntu Node 24 job for byte comparison. It has no publish, upload, write-token, secret, or project-cache step. The checkout uses no persisted credentials. Setup actions may download tools when run by a host. Product smoke tests use offline npm flags. The workflow definition is not a hosted run result.

Follow [GitHub's action pinning guidance](https://docs.github.com/en/actions/reference/security/secure-use) when updating [checkout](https://github.com/actions/checkout/releases), [setup-node](https://github.com/actions/setup-node/releases) or [setup-python](https://github.com/actions/setup-python/releases). Review full commit IDs, runner compatibility, inputs and permission changes. Keep untrusted PR execution away from credentials and release privileges.

## 中文速查

源码解压后从项目根目录执行 `npm run check`，不用安装依赖。使用本地 TGZ 时在单独的消费项目中本地安装，卸载也指定同一目录。Windows 使用 .cmd 入口。开发检查只读，比对双语样例、页面、摘要和受控文件列表。显式更新摘要前先审查差异，提交后再核对 Git 索引。CI 矩阵是计划覆盖范围，平台是否通过要看实际运行记录。
