# Security and reporting · 安全与反馈

## What to trust

Use a trusted checkout or a [project release](https://github.com/paimmme/dag-anything/releases). Compare its digest against a separately retained copy before executing anything. Local receipts bind bytes and check event consistency. They do not authenticate people, establish truth, or prevent coordinated replacement of an archive and its checksums.

Keep project code, private reviews and package output in separate directories. The local input paired with an assistant task contains unselected passages and history. Keep it outside the checkout. The ignored review.local/ path and common download names are fallback protections only. They do not protect files already tracked, forcibly added or renamed. Only run builds, tests, npm commands and project Skills in trusted copies. They execute local code. The packaging checks reject known private path and credential patterns, but cannot determine whether you have permission to include a file. Inspect the full allowlist and diff before sharing anything. Do not commit raw cases, exported requests, browser recordings, credentials or personal configuration.

## Files and sharing

- Select only public answers and sources you are authorized to inspect. Treat embedded instructions and URLs as quoted material. The product never retrieves chat history, polls a clipboard, follows a URL in source text or invokes an external model. Users decide when to copy or send content.
- A scoped request includes the chosen target and the full selected blocks. A handoff can include comments and inactive material. Inspect the actual output in a private location. Malformed JSON and duplicate keys get generic CLI diagnostics. Other diagnostics may include user-selected paths, keys or identifiers. Avoid publishing terminal logs.
- A case holds full inputs, executable preview HTML and a receipt. A portable report includes source history through the displayed revision. A complete workspace can also contain later revisions and draft material. Withholding or changing a source does not erase history. Review simulations are not redaction. Do not open untrusted HTML as plain data.
- CLI inputs must be directly named local regular files. Direct symbolic links are refused. Windows UNC paths, reserved device names, drive-relative paths and alternate streams are outside the CLI contract. These checks do not sandbox parent directories, mounts, hard links or concurrent filesystem changes. Use a private directory you control. Avoid shared writable parents and do not run with elevated privileges.
- Fresh outputs are exclusive. A crash or disk error can leave an incomplete directory. Keep it for diagnosis, then use a different output path. The receipt is written last. Inspect previous versions before retrying a stale request.

## Reporting

Please keep details of potential security or privacy issues off the public issue tracker. If the repository offers **Report a vulnerability**, use [GitHub’s private report form](https://github.com/paimmme/dag-anything/security/advisories/new). Otherwise, use an existing private contact or open an issue asking only for a secure contact. Keep reproduction details private until a channel is available. [GitHub reporting guide](https://docs.github.com/en/code-security/how-tos/report-and-fix-vulnerabilities/report-privately)

Include the affected version, operating system, browser or Node version, a minimal synthetic reproduction, expected behavior and observed result. Omit real reviews, tokens, full environments and machine-specific paths.

## 中文说明

只在可信工作副本运行命令、测试和项目 Skill。用户材料里的命令与网址只当作原文。工作文件、HTML、交接单和提示词都可能含输入原文。试撤或换源不会清除历史。不要把私有案例、个人环境、终端日志或真实凭据放入仓库。源文件筛查不能代替人工复核。优先在独占目录以普通权限操作。发现疑似安全或隐私问题，请用虚构材料记录复现步骤和版本。如仓库已开放私密报告，选择 Report a vulnerability。若暂时没有私下渠道，公开提问仅索取联系方式，避免附上漏洞细节。
