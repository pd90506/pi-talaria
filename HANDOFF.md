# pi-talaria 项目笔记（交接给 Hermes Agent）

写于 2026-12-21。主人：Deng2（GitHub `pd90506`）。从这一天起，Hermes Agent 接手本仓库的全部开发和 NUC 上的部署。这份笔记是之前 Claude 线程积累下来的约定、决定和现状；仓库里的 `AGENTS.md`、`FORK.md`、`docs/` 是更细的权威来源，两者冲突时以代码和这些文件为准，并顺手修正这份笔记。

## 1. 这是什么

- **pi-talaria** 是主人自用的"主动式个人 agent"：一个跑在 NUC 上、通过 Tailscale 访问的 Web 应用（也可装成桌面/PWA）。
- 它是 [TannerMidd/pi-pocket](https://github.com/TannerMidd/pi-pocket) 的 fork（fork 点 `8892071f`，上游 0.30.1），底层是 Earendil 的 **Pi / Pi Durable**（`@earendil-works/pi-durable` 等 7 个 npm 包，当前 1.8.0）。
- 包名、命令、环境变量仍然叫 `pi-pocket` / `PI_POCKET_*`（故意不改名，减少冲突）；新设置才用 `PI_TALARIA_*`。
- 产品方向：**尽量做得和 Claude Projects / Claude Code 桌面版一样**（三层：PiP 个人助理 → Project（每个项目一个常驻 coordinator）→ Thread（干活的会话））。不要自创交互，除非 Claude 的做法依赖它的云端。

## 2. 代码地图（从这里开始读）

| 读什么                                                               | 为什么                                                         |
| -------------------------------------------------------------------- | -------------------------------------------------------------- |
| `AGENTS.md`                                                          | 改代码的硬规则（安全编辑、数据版本、代码风格、fork 规则）      |
| `FORK.md`                                                            | 与上游的每一处差异，每个 PR 都要更新它                         |
| `docs/map.md`、`docs/architecture.md`、`docs/index.md`               | 文件在哪、依赖什么                                             |
| `docs/extensions/policies/core-or-extension.md`                      | 规则 C1–C17：改 core 还是写 extension                          |
| `docs/self-editing.md`                                               | release slot、回滚、dev instance、数据版本                     |
| `src/server/extensions/talaria-projects.ts`（+ `talaria-projects/`） | Projects 功能主体（coordinator、`project_thread`、状态、交接） |
| `src/server/talaria-memory.ts`                                       | 两级记忆（`memory_files`、`search_history`）                   |
| `src/server/linked-sessions.ts`、`host.ts`                           | thread/coordinator 之间的消息、报告批处理（热点文件）          |
| `src/server/extensions/mcp.ts`、`plugins.ts`                         | MCP 连接器、Plugins 页                                         |
| `src/server/compaction.ts`                                           | 自动压缩点                                                     |
| `src/server/data-version.ts`、`releases.ts`、`release-manager.ts`    | 数据版本与发布槽                                               |
| `web/`                                                               | 前端（preact + htm，无构建步骤）                               |

## 3. 必须遵守的规则（主人定的）

1. **Pi 包保持可升级**：7 个 `@earendil-works/*` 包锁同一个精确版本，一起升级；绝不 patch、不改 `node_modules`、不从 `dist/`/`src/` 路径 import。Pi Durable 不够用就在上面包一层或写 extension。升级步骤在 `FORK.md`。
2. **上游 pi-pocket 只做参考**：不再 merge 上游；看它的新功能/修复，值得的才用我们自己的代码移植。`upstream` remote 只能 fetch，永远不要 push。
3. **先决定 core 还是 extension**（C1–C17）；能用 drop-in / extension 就别动 core；core 必须改时改得最小，core 部分和 extension 分开提交（C17）；PR 描述写明遵循哪条规则（如 "Extension, C6"）。
4. **文档跟代码走**：改代码的 PR 同时更新相关 `docs/` 页和 `FORK.md` 条目。
5. **存储数据两步走**（expand → contract），会被旧版误读的改动要提升 `DATA_VERSION`；PR 里写明。当前 `DATA_VERSION = READABLE_FROM = 2`。
6. **代码风格**：Prettier（4 空格、100 列）+ ESLint 布局规则；服务端是 Node 类型剥离跑的纯 TS（不能用 enum、参数属性、namespace，import 带 `.ts`）。改完跑 `npm run format`、`npm run check`、`npm run lint`、`npm test`。`web/` 改完 `node --check web/<file>.js`。
7. **完整测试和长构建在 NUC 上跑**（主人 2026-12-07 的选择）。只重跑失败的测试，修好后再全量。
8. **UI 风格**：像 Claude Code 桌面版，无菜单栏；面板之间**无间隙、无卡片**，用浅色细分割线（2026-12-08 决定，`web/theme.js` 里 `data-tiling "off"`），不要恢复卡片式布局。
9. **UI 测试**（截图、录屏、点击）**绝不在主人真实的 Mac/PC 桌面上做**：Mac 用已有的 tart 虚拟机，PC 用已有的虚拟机；复用，不要新建 VM。在 NUC 上可以用 Playwright 无头浏览器对 dev instance 或 `node test/serve.ts` 的临时副本截图。
10. **不要碰 "Talaria Desktop"**（另一个无关的应用），也不要动 NUC 上已停用的旧 `talaria-agent-server`（DSH fork，2026-11-23 已停止并 disable，文件保留）。
11. 主人用中文交流，请用中文回复。

## 4. 开发流程

- 每个改动一个分支、一个 PR，提给 `pd90506/pi-talaria` 的 `main`，squash merge。
- 主人此前授权：已审查过的 PR 可以自己 merge，**每次 merge 到 main 后都要更新 NUC**，不用再问（见第 5 节）。拿不准的产品方向（改变目标、交互大改）先问主人。
- 不可逆或对外的操作（删数据、对生产数据库手动改动、对外发消息）先问。

## 5. NUC 部署（生产环境）

- 访问地址：`https://panda-nuc.tail701888.ts.net/`（`tailscale serve` 443 → unix socket）。Tailnet 内主人的设备免 token 以 owner 登录（`PI_TALARIA_TAILSCALE_LOGIN`，PR #1）。
- systemd **用户**服务 `pi-talaria`；socket `~/.pi-talaria-run/pocket.sock`；数据目录 `~/.pi-talaria`；独立的 Pi 配置目录 `PI_CODING_AGENT_DIR=~/.pi-talaria/agent`；projects 在 `~/pip/projects/<id>/`，个人记忆在 `~/pip/home/memory/`。
- checkout：`/home/panda-nuc/repo/pi-talaria`（跟 `main`）。
- **重要：服务跑的是 release slot（`~/.pi-talaria/releases`），不是 checkout。** 只 pull + restart 什么都不会变。正确的部署步骤：

    ```bash
    cd /home/panda-nuc/repo/pi-talaria
    git pull --ff-only origin main
    npm ci
    # 如果这次的 PR 提升了 DATA_VERSION：先备份数据库（CLI 安装不会自动备份）
    #   复制到 ~/.pi-talaria/releases/snapshots/before-<名字>-<时间>.sqlite（用 sqlite 的 VACUUM INTO 或 .backup，别直接 cp 正在写的库）
    node bin/pi-pocket.js release install --switch --data ~/.pi-talaria
    node bin/pi-pocket.js versions --data ~/.pi-talaria   # 确认当前 slot = 新 commit
    ```

    `release install --switch` 会自己重启服务器。**不要再额外 `systemctl --user restart pi-talaria`**（会强杀正在运行的 agent 工具调用），除非改了 launcher 代码或服务没在运行。

- 出问题：`node bin/pi-pocket.js rollback --data ~/.pi-talaria` 回到上一个 slot（`preflight` 会拒绝回到读不了当前数据的版本）。
- 注意：Hermes 自己也部署在 NUC 上。部署 pi-talaria 不要影响 Hermes 自己的进程/端口。tailnet 上已被占用的端口：8443（→8082）、8317、8446、8888、9119；dev instance 用 10443–10445。
- NUC 的 Node 是 24.20.0，会提示升级到 ≥ 24.22.1（还没升）。NUC 上有 `uv` 0.12.12（`~/.local/bin`），给 Zotero MCP 用。
- 主人的 Mac 也装了这个 app，希望保持更新（Mac 网络到 github 很慢，约 50 KB/s，可从 NUC 通过局域网 rsync）。Windows 也有一份 checkout。

## 6. 已完成的主要功能（截至 2026-12-21，main = `d610b33`，PR #103）

- Tailscale owner 登录（#1）；多人协作、主题系统、扩展商店、自更新、Lancet Guard、session tags 等上游功能**已删除**（单用户）。
- Projects：每个项目一个只读 coordinator（不能 bash/write/edit），thread 干活；`<cited author="user">` 引用主人原话（app 校验）；thread 状态与报告批处理；PiP → 项目交接（`<pip-handoff>`）；决策卡片、进度清单、thread 标题规则（#60）；thread 的 git worktree（#39）；thread 状态跟随其 PR（#40）；每项目模型（#41）；Threads 侧栏面板、项目自己的侧栏（Threads / Context / Artifacts）。
- 两级记忆（个人 + 项目，`MEMORY.md` 索引 + 主题文件）和历史全文搜索（#7）。
- 自开发：release slot、试运行自动回滚、DB 快照、`--sandbox`、dev instance、数据版本（#25–#30）；Versions → Develop（#38）。
- Plugins 页 + 内建 MCP（OAuth 登录、Notion、本地 stdio 服务器、Zotero 只填 API key）（#67、#83、#96、#99）；coordinator 不加载 MCP/skills，只有 threads 加载（#69）。
- 共享浏览器（保存登录、上传文件、提交前确认）（#84）；长工具输出溢出到 `tool-results/*.md`（#87）；coordinator 实时听到主人与 thread 的对话（#88）。
- Pi 1.8.0（#91）；移植上游修复（#92、#94）；自动压缩点 = min(窗口 80%, 400k)（#98）。
- 测试套件在 main 上全绿（#89、#90）。

## 7. 进行中 / 待办

- **PR #104**「Keep project message tags paired in linked sessions」（2026-12-15，分支 `pocket/session-3e2170`，可合并）：修复 `<project-message>`/`<cited>` 结束标签被 `defang` 破坏。待审查、合并、部署。
- **PR #97**（draft）「Sidebar: fold Projects and Sessions; one continuous sidebar」：需要和 main 对齐后请主人看效果。
- 与 Claude Projects 的差距（2026-11-29 清单，1–3 已做）：(4) 在 Mac/Windows 设备上干活（最大一项）、(5) 项目共享文件 + 产出 Library、(6) MCP 连接器体验、(7) thread 读 coordinator 聊天、(8) thread 自己 resolve / 设提醒、(9) 回复节奏提示（距主人上次发言多久、本地时间）。是否继续做由主人定。
- 可能以后从上游移植（主人未决定）：launcher 挂起退出看门狗、保留工具信息的压缩、team bar、跨设备已读、语音助手、Gondolin 沙箱。
- Zotero 连接器还没端到端验证过。
- NUC 升级 Node 到 ≥ 24.22.1。

## 8. 设计文档（claude.ai artifact，主人可以打开）

- 迁移计划：https://claude.ai/artifact/KxfA8euY8F4bDJjTz6i9mV
- 三层设计（PiP / project / thread、交接）：https://claude.ai/artifact/1zrWQ77paekeAH7kCazuBf
- 自开发设计：https://claude.ai/artifact/D8vy4YiBeV6tdxToiPLKEc

这些链接 Hermes 可能打不开；需要时请主人导出。
