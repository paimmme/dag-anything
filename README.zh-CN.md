# DAG Anything

[English](README.md) · [CLI 与 API](docs/API.md) · [开发验证](docs/DEVELOPMENT.md) · [版本说明](docs/RELEASE.md)

逐句核对一段答复。点开主张，回到引文原处，查看计算或假设，再试撤一份材料，看看哪些判断失去了依据。

**[下载离线阅读器](https://github.com/paimmme/dag-anything/releases/download/v0.4.0/index.html)** · [23 秒中文演示](https://github.com/paimmme/dag-anything/releases/download/v0.4.0/dag-anything-zh.mp4) · [SHA-256 校验清单](https://github.com/paimmme/dag-anything/releases/download/v0.4.0/SHA256SUMS)

保存 `index.html`，用桌面浏览器打开。单个文件已包含中英文界面和两套虚构示例。无需安装、注册、启动服务或配置模型。已有源码时直接打开[本地阅读器](index.html#zh/q2)。

[![缓存回放。中位数下降 40%，请求 E 却慢了 70 毫秒，账单变化仍缺证。](docs/figures/cache-zh.svg)](https://github.com/paimmme/dag-anything/releases/download/v0.4.0/index.html)

## 用缓存实验试读

1. **每个请求都变快了。** 点 E 看原文，240 ms 变成 310 ms。试撤耗时记录，反证消失，这句话仍缺依据。点“全部恢复”。
2. **中位数下降 40%。** 点表格底部的中位数。两组耗时分别排序，取第三个数，得到 200 和 120 ms。
3. **账单也会减少 40%。** 点第三句的假设。现有记录里没有计费单价和实际用量。

[耗时](examples/cache/zh/timings.txt)与[计算口径](examples/cache/zh/method.txt)是自编虚构材料，审读关系已预置。选“示例 → 亲自核对”可从空白关系开始，也可以用[闭馆后还书](index.html#zh/library/q2)试试撤回一条备选路径。

## 换成自己的答复

粘贴文字或点“新建”，把获准使用的来源分开放。粘贴按 Markdown 分句，要保留原始换行请导入 UTF-8 文件。页面不会自动读取链接。

- **关联证据。** 选择一条主张，定位引文并写明支持、反驳、限定或缺证。相同引文出现多次时核对位置。需要改判时退回重审。
- **交给助手。** 选待拆项，勾选允许带出的片段，预览后自行复制提示。用于 CLI apply 的配套输入含完整材料，仅留本地，放在仓库外，不要发给助手。
- **关闭前导出。** 网页副本带截至当前版的历史，完整工作区还可以含后续版本。试撤只改变计算，**不会删除或脱敏**。

程序核对结构、引文位置和文件一致性。方向由人或 Agent 提出，逐字引用也可能用反。详见[材料边界](SECURITY.md)。

## 在终端复查同一句

使用 Node.js 22 或以上，从源码根目录运行，无需 npm install。

```sh
node cli.mjs show examples/cache/zh/work.json q2
node cli.mjs show examples/cache/zh/work.json q2 --without s1
```

对比 `effective.direction` 和 `sideSummary.activeCounters`。有日志时为 R，有一条反证。撤回后为 U，反证为零。两次都返回 `truth: "not_checked"`。

下面从文本新建审读，适用于 macOS 或 Linux 终端。选择文件会传递版本票据。

```sh
RUN=$(mktemp -d)
node cli.mjs new examples/cache/zh/answer.txt "$RUN/base" --source examples/cache/zh/timings.txt --source examples/cache/zh/method.txt
node cli.mjs show "$RUN/base" q2 --out "$RUN/pick.json"
node cli.mjs add "$RUN/base" "@$RUN/pick.json" "$RUN/review" --ref s1 --relation contradicts --quote "E    240 ms  →  310 ms"
node cli.mjs verify "$RUN/review" --parent "$RUN/base"
node cli.mjs handoff "$RUN/review" q2 --out "$RUN/claim.json"
node cli.mjs report "$RUN/review" --lang zh --out "$RUN/review.html"
printf '%s\n' "$RUN/review.html"
```

双击输出路径中的网页，此时只审了第二句。源码目录带可选项目 Skill，位置是 `.agents/skills/dag-anything/SKILL.md`。可让它只核对示例答复与日志中的 E。工具不搜索聊天记录，也不自动发送数据。

## 下载与许可

- [源码 ZIP](https://github.com/paimmme/dag-anything/releases/download/v0.4.0/dag-anything-0.4.0-source.zip) 包含 CLI、测试和可选的项目 Skill。在解压后的源码根目录运行 `npm run check` 即可检查。
- [本地 CLI 安装包](https://github.com/paimmme/dag-anything/releases/download/v0.4.0/dag-anything-0.4.0.tgz) 可在独立项目中[离线安装与卸载](docs/DEVELOPMENT.md#local-cli)，无需从 npm 注册表下载。
- [完整发行附件](https://github.com/paimmme/dag-anything/releases/tag/v0.4.0) 提供校验清单和构建记录。仓库还包括贡献模板和 CI 配置。

[MIT 许可](LICENSE.md) © 2026 paimmme · [材料说明](NOTICE.md)
