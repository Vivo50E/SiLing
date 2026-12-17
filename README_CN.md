<div align="center">

# 司令 · SiLing

**随时掌握每个编程 Agent 的进度、任务优先级与恢复入口。**

[![CI](https://github.com/Vivo50E/SiLing/actions/workflows/ci.yml/badge.svg)](https://github.com/Vivo50E/SiLing/actions/workflows/ci.yml)
![Python 3.10+](https://img.shields.io/badge/Python-3.10%2B-3776AB?logo=python&logoColor=white)
![macOS and Linux](https://img.shields.io/badge/macOS%20%7C%20Linux-local--first-24292f)
[![MIT License](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)

[English](README.md) | **中文**

</div>

**司令（SiLing）**是一个独立项目，最初 fork 自
[YAMY1234 的 Agent Orchestrator](https://github.com/YAMY1234/agent-orchestrator-public)。
本仓库现已脱离 GitHub fork 网络并独立维护，保留原有 Git 历史和原项目署名。
原项目提供了本地优先、基于 tmux 的多 Agent Dashboard；
SiLing 在此基础上增加会话控制、改进终端交互，并提供更可配置的工作台。
感谢原作者和贡献者提供的项目基础。[MIT License](LICENSE) 同时保留原项目与
SiLing 的版权声明。

终端资源优化：文件上下文只在输出变化后检查，隐藏面板最多每 30 秒检查一次；
内容不变时不再重写状态文件。关闭面板会释放文件观察器和未完成请求，不停止 Agent。
延后扫描中新出现的文本若无法可靠确定所属主机，需要显式确认文件上下文。

## SiLing 增加了什么

以下是 [Vivo50E/SiLing](https://github.com/Vivo50E/SiLing) 维护的新增功能和改进，
与继承自上游的核心能力分开列出：

- **休眠会话：** 更多 → 休眠会话，停止 Agent 并释放终端界面，同时保留面板位置；点击恢复可在原位置继续已保存的对话。当前工作会被中断；普通 Terminal/SSH 恢复时新开 shell，不恢复原 shell 进程或 SSH 连接。
- **更多会话入口**：增加用于手动执行命令的 Terminal-only 会话、导入已有原生
  Agent 对话、可配置的默认 Working dir，以及点击空 pane 直接创建会话。
- **单独重启 Agent**：支持使用已保存的原生对话标识重启会话，先检查工作目录和
  CLI。它与“重连显示”不同，可用于重新加载更新后的 MCP 配置。
  Stop 和 Terminate 会保留已保存的对话 ID，多个 Agent 共用工作目录时也不会重新猜测身份。
- **终端交互改进**：可靠的多行输入、Codex 历史滚动和返回实时输入，以及
  Terminal／Codex pane 内跨屏选中文字并复制。Cursor 整屏与局部重绘使用
  [同步输出](docs/cursor-redraw.md)，并延续到浏览器绘制；分开发送的清空和重绘也保持同步。
  容器或字体变化后重新校正终端尺寸，避免放大后停留在窄列。macOS 默认终端字体
  显式指定中文和 Emoji 回退，减少系统字体查找开销；保留自定义终端字体。
- **链接与文件预览**：可选择在 Dashboard 内打开网页，点击终端本地路径进入
  Files 预览；配置文件主机后，也可预览 SSH 终端中的远程文件只读副本。改善换行
  链接识别（包括带长查询参数的 URL），Markdown 预览跟随应用主题。
- **可配置的工作台**：分组设置、深色／浅色／系统主题、面板透明度、界面密度和
  字号、减少动画、统一图标与不同 Agent 的身份徽标。Dashboard 操作界面可在设置中
  切换中英文；Agent 输出、用户内容和后端原始错误保持原样。
- **独立应用与受控更新**：PWA 安装、`siling` CLI，以及先在隔离环境测试指定
  commit、再明确批准应用的更新流程。推送到本仓库的 `main` 不等于部署。
- **按项目分组 pane**：命名与标识色、单个或批量归组、不重启终端的分组筛选；
  连接同一 Dashboard 的设备共享分组信息。

多 Agent 布局、任务优先级与状态、文件／目录／URL 关联、会话保存与恢复、
Mission Control、远程节点和实验性工作区同步等核心能力继承自 Agent Orchestrator，
并非 SiLing 从零新增。

**当前边界**：UI 改造按阶段推进，手机已默认使用会话列表和单会话只读快照；
已支持显式多行回复与独立草稿。手机真机验收与服务端全局设置编辑器仍待完成，详见 [UI/UX 当前规格与基线](docs/uiux-improvement-spec.md)。

## Dashboard 概览

![SiLing 通过清晰的 3x2 布局管理六个实时 coding-agent sessions](docs/assets/dashboard-hero.webp)

<p align="center"><sub>在较小屏幕上，3x2 布局仍能让每个 session 清晰可读，同时保留 task 名称、优先级颜色、busy/idle 状态、关联文件和操作按钮。</sub></p>

![SiLing 缩放到十二个实时 coding-agent sessions 的总览](docs/assets/dashboard-overview.webp)

<p align="center"><sub>在更大的屏幕上切换到 4x3，一次查看十二个实时 panes；sidebar 仍然管理全部十六个 sessions。本地路径已统一处理为公开演示内容。</sub></p>

![在多任务 Dashboard 上放大任意一个实时 SiLing session](docs/assets/focus-mode.webp)

<p align="center"><sub>随时放大任意 session，查看完整 TTY 输出和操作；处理完后回到多任务总览，底层工作不会中断。</sub></p>

Codex 和 Claude Code 在单个 terminal 里很强大。真正困难的是同时跑五个、十个
terminal 之后：tab 名称开始失去意义，重要任务埋在窗口里，idle 的 agent 看起来
和 busy 的一样，而一旦关闭窗口，之后可能连这个 session 在哪里都想不起来。

SiLing 把这些 terminal sessions 变成一个可持续恢复、可视化的 task
board。每个 agent 都有自己的名称、优先级、实时状态、workspace、关联文件和
恢复入口。

## Terminal tabs 无法提供的掌控感

| 只使用 terminal | SiLing |
| --- | --- |
| 每个 tab 看起来都差不多 | 为 task 设置容易记住的自定义标签 |
| 紧急任务和普通任务混在一起 | 使用 `P0`、`P1`、`P2` 排序和分组 |
| 无法快速判断“它还在工作吗？” | 直接查看 busy、idle 时长、watching、blocked 和 done |
| 输出在 terminal，task 文件却散落在别处 | 将项目文件夹、单个文件和参考 URL 绑定到 session |
| 关闭 terminal 后失去自己的记忆索引 | 捕获原生 resume metadata，并搜索已结束 sessions |
| 重启后原来的工作区布局消失 | 保存 active sessions，并把支持恢复的任务放回原 pane |

## 所有 coding agents 的统一入口

<p align="center">
  <img src="docs/assets/new-session.webp" width="520" alt="从同一个窗口启动 Cursor Agent、Grok Build、Claude Code 或 OpenAI Codex CLI">
</p>

从同一个窗口启动 Cursor Agent、Grok Build、Pi、Claude Code、OpenAI Codex CLI 或纯登录 Shell。
为 task 设置容易记住的标签、选择 workspace，然后直接放进后台 tmux session。
终端光标使用竖条，未聚焦时隐藏；识别到 Codex 状态栏上的停放光标时也隐藏它。

Terminal Session 不会自动确认任何提示，适合手动执行命令。之后 Dashboard 就是
找回这项工作的稳定入口，不再依赖 terminal tab 的标题。

同一个流程既可以创建新 task，也可以恢复已经停止的 session。需要时打开 iTerm；
不需要额外窗口时，则让它留在后台并通过浏览器 TTY 交互。

## 为真实复杂工作准备的指挥中心

从一个专注 pane 到高密度 `4x4`、`5x3` 布局都可以自由选择。上方总览同时展示
十二个 panes，sidebar 管理全部十六个 sessions；需要阅读或介入时，可以切换到
更小的布局，让每个 agent 获得更多空间。

- 使用完整交互式 TTY，或更轻量的纯文本流。
- 不用切换 terminal，就能直接向任意 agent 发送输入。
- 每个 pane 都能放大、重连、停止、关闭或打开关联文件。
- 在不同 slot 之间拖动 task，不会重启底层 session。
- 将 Codex、Claude Code、Cursor Agent、Grok Build 和 Pi 放在同一个视图中管理。

**Pane 更多 → 代理模式** 可为单个 Claude/Codex/Cursor 会话选择「本地执行」、
Devin 或 cmux Cloud。本地 Agent 负责沟通、拆解和验收，代码修改及耗时测试委派到远程。
Devin 使用会话主机上安装的 `delegate-to-devin` skill；cmux Cloud 使用
[官方 CLI](https://cmux.com/docs/cloud/cli)，需先在会话主机安装并登录。
保存后无需重启：后端等待 Agent 空闲、输入框为空且状态稳定后发送规则。
忙碌、有草稿、复制模式或无法识别输入框时继续等待；关闭设置窗口不影响队列。
连续切换只发送尚未发出的最新选择。标题和设置中区分待发送、已发送、结果不确定，
已发送不代表 Agent 已确认或遵守。发送结果不确定时不自动重试，请检查终端，
或重启以重新加载保存的模式。停止的会话会在恢复时加载。
同一对话重启／恢复时，已发送且未变更的模式不重复注入；新对话、fork
和待发送／结果不确定的变更仍加载启动提示词。
重启、恢复、快照恢复和 fork 继承选择，切换为普通 Terminal 时取消。
改回「本地执行」会明确取消旧代理指令。这是传给 Agent 的普通消息或启动提示词，
不是强制沙箱或自动任务调度器，不保证模型绝不偏离。工具检查只确认本机工具存在，
登录和仓库权限由 Agent 在委派时检查；Agent 需报告远程进度，失败时先报告而非静默本地执行。
仅保存设置不会创建付费任务。命令行也可用 `siling run --proxy-mode devin claude`，
另支持 `local`、`cmux-cloud`；不修改项目或全局 Agent 配置。

浏览器只是控制面；即使关闭页面，后台 tmux sessions 仍会继续运行。

## 按项目分组 pane

在工具栏下方点击 **管理分组（Manage groups）**，可新建、改名、换色或删除分组，
并勾选多个运行中的会话批量归组。也可在 pane 的 **更多 → 项目分组** 中单独设置。
每个会话最多属于一个分组；组名和标识色独立于优先级，不会覆盖 P0/P1/P2。

分组管理器左侧是带颜色标记的分组列表，右侧编辑名称与颜色，手机上改为纵向排列。
可选 12 个可见色块、打开系统取色器，或输入任意六位 HEX 色值（如 `#12abef`）。
开启 **双色** 后，可用第二个取色器或 HEX 输入框选择另一种颜色；色点、分组标签、
pane 标识与 All 视图的分组外框使用一致的两色渐变。关闭双色即恢复单色，原有分组无需迁移。
名称和颜色即时预览，点击 **保存修改** 才会应用。展开 **批量归组** 后可全选、清空
并查看已选数量。原有命名颜色继续兼容；自定义色额外保留最接近的旧版颜色，旧版服务
仍可读取分组，但用旧版服务编辑该分组会重置自定义色，并可能清除双色配置。
更新后请刷新旧 Dashboard 标签页。

左右拖动自定义分组标签可调整顺序，顺序保存在 Dashboard 并在设备间同步。
**全部**和**未分组**固定在前面；聚焦标签后可用 Alt+左右方向键移动，Esc 取消拖动。
排序标签不会直接移动面板，需要点击 **按分组整理** 才会重新排列面板。

点击 **全部／未分组／组名**，筛选当前打开的 pane 和运行中的会话列表。
点击分组栏的 **按分组整理**，按分组标签顺序排列已打开的面板；同组内按名称自然排序（2 在 10 前，忽略大小写），同名保留相对顺序，
未分组放最后，空位排在末尾。位置保存在当前浏览器。
在 **设置 → 外观 → 进入分组时自动调整布局** 开启后，桌面网格会适配当前分组已打开的
面板数量；回到「全部」恢复手动布局。开关默认关闭，仅保存在当前浏览器，手机继续单列显示。
筛选不改变已保存的格子位置，不重启 Agent、不重新加载终端 iframe，
也不清空输入草稿。分组中尚未打开的会话，可从筛选后的列表打开。
显式定位到筛选之外的会话时会返回「全部」。**新建会话 → 项目分组** 可在创建时指定归属，
也支持远程节点。从某个命名分组中打开新建窗口，会预选该分组；其他情况下默认未分组。
不按工作目录自动归组。

新建窗口右上角的 **?** 收起了模式与启动方式说明，悬停、键盘聚焦或点击可查看；
Esc 或点击说明外部可收起。

**模型**下拉框读取所选节点上 Cursor、Claude 或 Codex CLI 的模型目录，不发送提示词，
也不启动推理任务。查询结果缓存 5 分钟，可点击 **刷新模型** 重新查询。
目录取决于 CLI 的账户与模型服务，不保证所有列出的模型都能使用。
使用其他模型服务或查询失败时，可选择 **自定义模型…** 手填；Terminal 不查询模型。

分组保存在 `outputs/.pane-groups.json`，通过文件锁和原子写入保护并发修改。
连接同一 Dashboard 的电脑、手机在正常会话轮询时同步变更（约 5 秒）；当前筛选和
pane 布局仍各自保存在浏览器。Agent 恢复或重启时，按同一节点上的原生对话标识
保留归组；纯 Terminal 使用自身 run ID。删除分组只解除关联，不停止或删除会话。
请随 `outputs/` 备份此文件；它独立于 active-session snapshot，不在不同 Dashboard
服务之间同步。每组独立布局和嵌套分组暂不包含在第一版中。

## 一眼看懂优先级和实时状态

<p align="center">
  <img src="docs/assets/priority-status.webp" width="360" alt="P0、P1、P2、blocked、watching 和 done task 分组">
</p>

Sidebar 的目标是在你阅读 terminal 输出之前，先回答“我现在应该看哪里”：

- **P0 — 红色：** 紧急任务，或者正在阻塞关键决策的任务。
- **P1 — 黄色：** 重要且需要持续关注的工作。
- **P2 — 蓝色：** 可以稳定放在后台推进的常规工作。
- **Watching — 绿色：** 正在推进，目前不需要人工介入。
- **Blocked — 紫色：** 等待输入、权限或外部依赖。
- **Done — 弱化/绿色：** 已完成，但仍然保持清晰可识别。

自定义标签会把难记的 session ID 变成 “Auth migration” 或 “Release
automation” 这样的任务名称。Idle badge 会显示 pane 已经安静了多久；busy
检测要求输出持续变化，因此一行偶然的 terminal 噪声不会让 task 看起来一直在
工作。

Pane 边框表示执行状态：绿色为进行中（含后台工作），蓝紫色为本轮或任务完成，
红色为明确报告的错误，黄色为等待输入、批准、中断或阻塞/超时待关注。选中 pane
或读过通知后仍保留状态颜色。未知或离线状态保持中性；优先级标签和 group 配色
继续表达各自的含义。

## 原生生命周期信号与真正有用的通知

Terminal 是否还在输出是重要信号，但它不一定能区分 agent 正在思考，还是已经把
控制权交还给用户。SiLing 可以安装 Claude Code 的原生生命周期 hook，
让 waiting、permission、failure 和 completion 状态统一进入 sidebar 与 Mission
Control timeline：

```bash
siling install-agent-hooks
```

默认 hook 只观察状态，不会批准任何权限。通知会打开对应 session 的完整 TTY
视图；当你查看该 session 时，通知会被确认；同一 session 的新通知会替换旧通知，
不会不断堆积。

自动处理权限是另一个独立的显式选项，只适用于可信的单用户环境。
`--claude-permission-policy siling` 只影响由 SiLing 启动的 Claude
sessions，但它仍然意味着工具请求可以不经人工确认，因此启用前应明确评估风险。

## Terminal 关掉，工作仍然找得回来

Terminal agent 最常见的问题并不是进程崩溃，而是人已经忘了哪个 tab、哪个
目录、哪个 resume command 对应哪个 task。

SiLing 会保留多层恢复信息：

1. 记录 task 标签、agent 类型、workspace、logs 和本地 metadata。
2. 当 agent CLI 暴露原生 session ID 时，自动捕获对应的 Codex、Claude Code
   或 Cursor resume command。
3. **Save active** 保存当前 pane 布局和可以恢复的 active sessions。
4. 机器重启或 Dashboard 重启后，**Restore saved** 会在后台 tmux 中重新创建
   支持恢复的 session，并把它们放回保存时的 slot。
5. 已结束 sessions 仍然可以搜索，并可从创建 session 的流程中恢复。

<p align="center">
  <img src="docs/assets/resume-session.webp" width="488" alt="搜索已经结束的 coding-agent session，并在后台恢复">
</p>

<p align="center"><sub>可以按 task 名称、agent、workspace、model 或原生 resume ID 搜索，然后在后台或 iTerm 中把 session 恢复回来。</sub></p>

由于不同 agent CLI 暴露的 metadata 不完全一致，恢复能力是 best-effort；但
Dashboard 会明确展示这些状态，而不是让它们消失在 terminal scrollback 里。

点击终端里的本地绝对路径或 `file://` 链接，即可在 SiLing Files 中预览，并自动关联
到该终端所属会话，无需 agent 先执行 `link-file`。Codex 显示的“标签（路径）”也支持
点击标签或被缩进拆成多行的路径。明确指定的单个普通文件可以位于 workspace 外，
只要它存在于会话所在主机且可读。文件关联到当前会话，不会因此开放父目录或相邻文件。
文件夹浏览（包括目录符号链接）仍限制在允许目录内；额外目录通过 `ORCH_LINKED_FOLDER_ROOTS` 配置。
裸路径需要具备目录层级或文件后缀，因此 `/help`、`/approve` 等斜杠命令保持普通文本。
根目录下没有后缀的名字（如 `/README`、`/tmp`）请使用显式 `file://` 或 OSC 超链接。

在 Codex、Claude Code、Cursor Agent、Grok Build 和 Pi pane 内直接输入时，**Shift+Enter** 换行，
普通 Enter 保持原有提交行为。SiLing 在 ttyd 丢失 Shift 修饰键前转换按键，不修改
全局 tmux 设置；纯 Terminal 和未知／自定义 Agent 保留原生按键行为。
底部输入框也支持 Shift+Enter 或 Option/Alt+Enter 换行。

Terminal、Codex 和 Cursor pane 可直接拖选文本，按住鼠标时滚动滚轮即可跨屏扩展选区。
松开鼠标后按 ⌘C（macOS）或 Ctrl+Shift+C 复制完整选区；输入时回到实时末尾。
已结束的 Terminal pane 可点击 **重新打开终端**，在原 pane 中使用原名称、工作目录、主题和关联文件启动新的 shell。旧日志保留；SSH 连接和原进程不会自动恢复。

终端选区在拖动过程中实时排除前导空格的高亮，不移动拖选起点。多行选区去掉非空行共有的前导空格，
保留代码相对缩进和空行；存在无缩进行、Tab 缩进、矩形选区或无法准确对应的软换行时保持原样。
选区已失效时，复制会保留现有剪贴板内容并短暂提示重新选择文字，不会反复弹出错误窗口。
Option+拖选保留 xterm 当前屏幕内的选择方式。复制依赖 tmux 的 `copy-pipe-no-clear -CP`
支持，CI 验证版本为 tmux 3.7c（发行版自带的旧版本可能没有这些参数）。
Ctrl+拖选可向终端程序
传递鼠标操作。其他 Agent pane 保留原有鼠标行为，macOS 可用 Option+拖选选择文本。
新建或恢复的 Codex session 使用 inline 模式保留终端滚动历史；已有 alternate-screen
session 需要恢复后才使用新启动参数，未存入终端缓冲区的内容无法通过滚动补回。
Terminal、Codex 和 Cursor pane 在浏览 tmux 历史时，开始打字或粘贴会先返回实时终端，再传递输入；
滚动和文本选择仍保留历史视图，方向键等 Escape 序列仍用于历史导航。
通过滚轮进入历史后，向下滚回最新一屏也会自动退出历史模式；自定义 tmux 滚轮绑定保持不变。

纯文本日志内容未变化时保留原有文本和选区，避免大日志反复排版拖慢其他面板输入；向上滚动阅读时暂停显示更新，回到底部后再显示最新内容。

打开另一个会话时，满格布局会自动扩容；达到 16 格上限后提示先腾出位置，不再静默替换已有面板。所有未归档会话都保留在列表中，包括已结束和导入的会话；搜索只筛选列表。归档后会话移入归档列表，不停止运行中的 Agent。列表和计数按原生对话去重，优先显示正在运行的记录，否则显示最新记录；历史日志保留，具有独立对话 ID 的 fork 分开显示。

已结束的 pane 会保留历史日志并标注“只读”。有原生恢复信息时，可直接点击 **恢复会话**，在原 pane 位置继续；失败时保留日志并可重试。

左侧会话条目的 **…** 可直接打开已打开 pane 的同一个更多菜单；未放入布局的会话显示会话操作和明确的「打开面板」按钮，点菜单本身不改变布局。

Claude 恢复前会检查对应对话记录。只有预分配 ID、没有记录时，点击 **恢复 / Resume** 会先询问是否新开对话；确认后保留原 pane 位置、名称、分组、目录和旧会话记录。重启前无法确认对话存在时，不会停止正在运行的 Agent。

Claude / Codex 的 Restart / Resume 会采用主对话中更新的模型记录，不再被初次启动模型覆盖。旧历史、子任务和工具内容不会覆盖较新的 Dashboard 模型设置；没有更新的模型记录时保留已保存设置。

打开顶部 **更多 → 重启所有 Agent**（在“恢复所有会话”旁），确认列表后逐个重启所有分组中运行的 Claude、Codex、Cursor、Grok Build 和 Pi（包括后台会话）。这会中断当前工作，使用已安装的 CLI 恢复各自保存的对话和模型，不下载 CLI 更新。跳过 Terminal/SSH、已停止、已归档、离线及没有保存对话的会话，保留 pane 位置和草稿。“停止后续重启”会等待当前请求结束后停止队列；逐项显示失败，不自动重试。

在顶部 **更多 → 恢复所有会话** 查看所有分组中已停止、可恢复的 Agent，确认后逐个恢复，保留已有 pane 位置，其余会话在后台运行。跳过运行中、已归档、离线和 Terminal/SSH 会话；对话记录缺失时报告原因，不会自动新建。可停止后续恢复，失败或超时不会自动重试。

在 **设置 → 外观 → 在 All 视图显示分组彩色外框** 开启后，相邻同组 pane 共用分组色外框，跨行沿实际外轮廓绘制；分散区域分别描边，可用“按分组整理”集中排列。仅 All 显示，放大或进入单独分组时隐藏；不会改变 pane 尺寸、位置、终端连接和运行状态边框。默认关闭，仅保存在当前浏览器。

pane 标题栏不再显示状态圆点。在 **设置 → 外观 → 显示 pane 编号** 关闭开关，即可隐藏标题前的位置编号。编号默认显示，设置保存在当前浏览器，立即生效，也适用于放大的 pane；隐藏后仍可拖动标题调整排列。

每个 pane 标题底部增加分组色细条，未分组使用中性色。前台或后台工作时显示从左向右流动的亮光，空闲、等待输入或离线时静止；保留渐变/双色斜切样式，遵循系统“减少动态效果”，动画不改变终端尺寸。

分组双色支持 **渐变**（默认）和 **双色斜切**：后者以清晰斜线分隔两块纯色。在 **管理分组 → 双色 → 双色样式** 选择并保存，预览、分组栏、pane 分组标识及 All 彩色外框都会使用所选样式。已有分组继续保持渐变。

定时检查更新时，Git 候选版本查询在后台线程执行，不再阻塞终端连接主循环，避免仓库检查较慢时同时拖住所有 pane 和心跳。
页面启动时，更新和工作区同步检查在后台执行；检查卡住或失败也不影响已保存和恢复的 pane 加载。上一轮检查结束前不重复发起定时请求；手动检查和更新批准流程保持原样。

终端显示连接增加空闲 WebSocket 心跳，并保留异常断线状态；上游连接异常后由 ttyd 自动重连，无需回车。真正结束的会话仍保持关闭。

浏览器原生历史中的点击和选字不再向实时终端发送鼠标事件，也不再因此跳回最新；输入文字仍恢复跟随输出。tmux 会话查询暂时失败时保留上次会话状态和终端连接。缓存 pane 在布局或窗口尺寸变化后复用原终端，避免仅为调整尺寸而重连、丢失浏览器历史和草稿；隐藏 pane 仍受 15 个、30 分钟缓存上限约束。终端连接断开日志记录会话、时间和连接方向，空闲连接在浏览器断开后及时释放。

PR/MR 和 Jira 图标旁显示去重后的数量（含 0）。初次统计已关联链接、此前发现的 PR/MR 和输出，最多同时发起两个请求；打开或刷新列表后更新数量，PR 分支查询只在列表中执行。`…` 表示加载，`?` 表示初次统计失败。已发现的 PR/MR 关联会保存，输出滚动、分支切换和 Dashboard 重启不会清空。PR 发现会分批扫描日志，每次最多 4 MiB；还有历史未扫描时，列表会提示继续刷新。分支查询覆盖 origin 和 upstream，包含已关闭及已合并的记录；每个会话最多保留 1000 个相关 PR/MR。PR/MR 按钮在有 open（含草稿）记录时显示绿色，只有全部明确为 merged 时显示紫色；其余组合及空列表保持默认色。打开列表也会按每条 PR/MR 链接查询状态，覆盖输出、手动关联、历史分支和其他仓库。结果缓存一分钟；**刷新** 可跳过缓存。每次最多查询 24 条、并发 4 条，单次详情查询总预算 12 秒；未查完会提示继续刷新。失败时保留上次状态并显示具体原因，悬浮详情可查看最近成功查询时间。自建主机需先在 gh/glab 中配置（或设置 GH_HOST/GITLAB_HOST）；不查询明文 HTTP 和未配置的主机。Terminal 会话同样支持按 URL 查状态，不依赖其启动分支。颜色以最近已知状态为准。数字是最近统计的快照，不是 Jira 或仓库的全量总数；定期 Jira 检查需启用下述主题搜索开关。

在 **设置 → 浏览与文件 → 启用 Jira tickets** 打开总开关，再到 **管理分组** 选择分组，勾选“在此分组显示 Jira tickets”并保存。该组 pane 的 Files/PR 旁会出现 ticket 图标，展示已关联及最近输出中的 Jira `/browse/PROJECT-123` 链接，也可手动添加。初次显示时统计，打开或刷新时重新识别；未连接 MCP 时只收集链接。链接沿用网页打开设置。总开关仅当前浏览器保存，分组开关跨客户端共享，关闭总开关不会清空分组选择。

**设置 → 浏览与文件 → Jira MCP 连接** 可复用已有可信 MCP 服务。执行 Dashboard 更新验证前，先用部署环境的 Python 安装更新后的 `requirements.txt`，补齐 MCP 客户端 SDK。展开连接区会默认读取 **本地 Codex / Claude Code**：`~/.codex/config.toml`（或 `$CODEX_HOME/config.toml`）与 `~/.claude.json`。选择服务并 **测试并连接**，无需手填路径；同名服务按来源区分。仅自动发现用户级配置，不自动合并项目文件、插件或管理策略；项目配置可通过 **自定义配置文件** 手动选择，支持 JSON `mcpServers` 和 Codex TOML `mcp_servers`。

服务 `env` 中已配置 `JIRA_URL` 时可省略站点地址，否则填写 Jira 站点，可带 `/jira` 等上下文路径。SiLing 只保存配置引用，不将凭据复制到设置或浏览器；`${ENV_VAR}` 和 `${ENV_VAR:-default}` 从 Dashboard 进程环境解析。支持 Codex 的 `http_headers`、`env_http_headers`、`bearer_token_env_var` 和本地 `env_vars`；尊重禁用的服务及 Jira 工具，不执行动态认证 helper，也不静默忽略它们。远程执行器环境变量不从本机代替读取。

支持标准 stdio、Streamable HTTP 和 SSE；服务需提供固定的 `jira_get_issue` 工具，支持 mcp-atlassian 的 `issue_key` + 字符串字段，以及 MaaS-Jira 的 `issue_id` + 字段数组；schema 未声明 `fields` 时可省略。“测试并连接”使用已配置的凭据或认证桥接程序；也可使用下述独立浏览器登录。此功能不读取原生 CLI 的私有 OAuth 缓存，原生登录态不会共享。HTTP 401/403 会明确提示尚需认证，发现配置不等于已经登录。暂不支持仅提供 Rovo 工具名的服务。

连接错误会区分缺少/无效的 Jira 网页地址、OAuth 认证、网络及协议握手问题。MCP 网关地址不能代替 Jira 站点地址。Dashboard 的一条连接供所有 pane 共用，与 Codex、Claude、Cursor、Terminal 或自定义 agent 无关。启用分组后，自动查验输出、任务信息、当前本地 Git 分支和已发现 PR/MR 标题中的 ticket 编号；本地当前目录从活跃 pane 获取，SSH 或环境不明确时不退回启动目录。

无论是否已有明确的当前 ticket 编号，都会用任务名称中的关键词调用只读 `jira_search`（需支持 `jql`、`fields`，以及 `limit` 或 MaaS-Jira 的 `top_k`）。保留 `OI`、`AI`、`UI` 等两字符领域词，过滤常见短虚词。搜索采用当前可见的 pane 名称；当前名称没有可用关键词时，不会回退到过时的任务名，而会提示“已跳过搜索”，与搜索后零结果区分。最多发送 5 个任务名关键词、读取 8 个 ticket 的标题和状态，只有标题匹配所有关键词才关联；这是关键词匹配，不是 AI 语义搜索，不发送完整对话或 prompt。通用名称及疑似含凭据的名称会跳过。任务名变化会触发重新统计，搜索缓存 5 分钟，点击刷新可绕过缓存。不支持搜索时会单独提示，ticket 编号查询仍可用。

Stdio 服务默认在配置文件所在目录启动，也可在服务配置中指定 `cwd`。

**Jira 项目 key** 限定后续任务名、AI 主题搜索及自动识别的裸编号范围。`SSH-2.0` 这类协议/版本字符串不会被当成 ticket 编号。明确的 Jira URL 和手动添加的链接仍可跨项目，刷新状态后也会保留 URL 来源。读取列表时会清理旧缓存中超出配置项目的裸编号关联，即使 MCP 暂时不可用也会执行。MaaS-Jira 文本搜索必须指定。可填写如 `DEMO` 的项目 key，或者直接在站点地址粘贴项目页面链接：支持 `/jira/software/c/projects/DEMO`、`/projects/DEMO` 等路径，自动提取项目并规范化为站点/上下文根地址；显式填写的项目若与链接冲突则拒绝。修改后点击“测试并连接”；同一服务已有的 Dashboard OAuth 登录会复用。按明确编号查询无需项目。缺少 MaaS 项目时单独提示，不调用 AI 规划主题。搜索结果会在本地再核对项目，范围变化会使搜索缓存失效，但保留历史链接。适配器仅调用固定只读工具，请求标题/状态、支持时指定第 1 页，最多 8 条结果；支持 MaaS 的 `success/data` 包装，失败响应不能生成关联。未知必填参数、有歧义的编号 schema 和其他工具名仍不支持。

**Jira MCP 连接 → 使用浏览器登录** 可在 macOS 给 Dashboard 单独授权。选择 **MaaS-Jira**，站点地址填写 Jira 根站点（如 `https://your-team.atlassian.net`，不要填项目页面），直接在运行 Dashboard 的 Mac 上点击登录。系统浏览器打开服务的授权页，请在四分钟内完成。关闭设置不取消登录，可点“取消登录”停止。手机、远程客户端和代理请求不能触发服务器 Mac 的本机回调登录。HTTP MCP 需支持资源/授权元数据、PKCE S256 和动态客户端注册，授权、注册和 token 地址须与声明的 issuer 同源。带自定义请求头、stdio 和旧 SSE 配置仍用“测试并连接”，不走此 OAuth 流程。公司策略可能拒绝注册或要求允许本机回调地址；Rovo 还需另做工具名适配。连接启用前会验证固定的 Jira 只读工具。客户端密钥、access token 和 refresh token 只保存在 macOS Keychain 的 SiLing 专用条目中；项目配置只保存不透明的条目引用，钥匙串失败时不退回明文文件。后台自动刷新过期/被拒绝的 token 并保存轮换后的 refresh token，不会自行打开浏览器；刷新失败时请到设置重新登录。断开会停止识别并删除此连接的本地钥匙串条目，不撤销服务端授权，也不改原生 CLI 凭据。替换登录后会在钥匙串可用时清理旧条目；失败或取消登录会清理临时条目，但服务端可能保留已注册客户端。

**Jira MCP 连接 → 按任务主题主动搜索 Jira** 增加可选的 AI 主题关联，适用于所有已启用分组及所有 agent。若 AI 返回空主题且也没有可用的名称关键词，会单独提示主题不足，十分钟后可重试。本次升级会使旧主题缓存失效一次，以重新考虑短缩写。使用 Dashboard 用户的本机 Claude CLI 登录及其配置的模型，即使 pane 本身运行 Codex 也可用。仅发送最多 300 字符的任务名和最多 2,000 字符的已保存 `initial_prompt` 元数据；没有初始描述时只用名称，不读取原生对话、终端输出或项目文件。疑似含凭据的信息会跳过，但此检查不能保证识别所有密钥。模型不能调用工具，最多提出 3 组、每组 2–3 个主题词，可将中文主题转为英文领域词。系统生成一次只读 Jira 查询，最多读取 8 条标题和状态；标题须匹配整组词才关联，并显示匹配词。这是候选关联，不保证任务身份一致。无需编号或打开列表，已有编号也不阻止主题搜索。Dashboard 打开时，可见的活跃 pane 每 10 分钟检查一次；结束的会话不反复检查；模型忙时 30 秒后重试。改名触发新检查。主题计划按任务信息缓存并跨重启保留，点击刷新也不重复付费分析；模型失败后冷却 10 分钟。全局最多同时分析一个任务，每次最多 $0.10、25 秒。此开关默认关闭，仅当前浏览器保存；关闭后停止后续主题发现，已有链接及编号查询保留。需要已认证且支持 `jira_search` 的 MCP，以及单独登录的本机 Claude CLI；导入 MCP 配置仍不会继承原生 OAuth 登录。

已关联 ticket 显示标题和状态，重启或断开后保留。每次最多查 8 个编号，另加一次有界任务名称搜索，Dashboard 最多并发 2 个 worker，worker 总时限 32 秒，额外清理最多 5 秒；成功或单条未找到结果缓存一分钟。后续输出在打开列表或 **刷新** 时识别，普通关键词查询不后台轮询；**刷新** 跳过缓存并优先处理此前未查询的编号。MCP 配置变更需重新连接。远程会话使用其所属节点的 Jira 配置；断开后停止后续查询，丢弃尚未返回的查询结果。

每个 pane 的 Files 旁新增拉取请求图标，点击查看相关 GitHub PR / GitLab MR：汇总已关联链接、最近输出及当前 Git 分支；平台返回时显示标题和状态。分支查询使用会话主机现有的 `gh` / `glab` 登录（GitHub/GitLab 命名的主机），仅打开或刷新时查询。Terminal/SSH pane 根据链接和输出识别，不用可能过时的启动目录推断仓库。可在弹窗内添加链接并随会话保存，打开方式遵循网页设置。

在 **更多 → 会话管理 → 更改工作目录** 中保存下次重启或恢复使用的目录；agent 可选择保存后确认重启。仅保存不会改变当前进程或输入草稿。Terminal 或 SSH 当前 shell 的目录仍使用 `cd` 修改；设置中的路径由会话所在主机校验。

新建会话的 **Working dir** 和 pane 的 **更改工作目录** 均提供 **选择文件夹…**。
直接在 Dashboard 所在 Mac 上访问时，会打开原生文件夹选择窗口；选中只填入路径，
取消保留原值，仍需点击创建或保存才会应用。远程节点、其他设备和非 macOS 主机保留
手动输入。后台服务若无法显示窗口，可直接输入路径；选择窗口最长等待 3 分钟。
无转发标头的 SSH 隧道无法与本机连接区分，窗口会出现在 Dashboard 主机上，而非访问设备。

## 产物与显式工作流

**Files** 可将关联项标为“参考资料”或“交付物”，并显示验证状态、来源会话和主机。
预览按会话内的产物 ID 解析；SSH 预览明确标为快照，URL 关联不代表网址已验证可达。
旧的关联记录保持兼容。登记交付物可以执行：

```bash
siling link-file /absolute/report.md --purpose deliverable --description "验证证据"
```

命令会输出产物 ID；也可以在 Files 中修改角色。

打开 **Workspace → 工作流**，展开“新建工作流”，编辑明确的
`implement → test → review → approval` 依赖图，先校验，再启动。
每个 Agent 需要事先准备独立工作目录或 worktree；前一步须明确报告结果并登记可访问的
交付物，后一步才会启动。测试和审查节点通过明确的 patch/报告消费上游成果，
不会自动复制代码。审批只记录决定，不会合并或部署。

工作流面板提供批准、取消节点、重试节点、核对执行状态和继续就绪节点。
取消会正常停止该节点自己的子会话；重试前须结束旧子会话。
重启后读取列表不会重放命令；需要时点击“核对执行状态”或“继续就绪节点”。
单个图最多 16 个节点、并发 1–4 个，全局最多 4 个启动中/运行中节点，保留最多 100 条记录。
首版执行本地显式图，不自动规划 DAG，也不自动递归委派。
详见 [使用指南](docs/workflows.md) 和 [JSON 示例](examples/workflow.json)。
CLI 同样支持 `siling workflow validate/start/list/report/approve/cancel/retry/reconcile/advance`。

左下角分别显示“存活、已结束、总计”会话记录数和最近刷新时间；该数字不是打开的 pane 数或正在工作的 Agent 数。

会话状态提示会分别显示执行状态、连接状态、观测来源和时间，以及逻辑会话和每次执行的 ID。
恢复会保留前后执行关系；远程断线显示“执行未知”，不沿用旧 working 状态。
重连显示只恢复界面，恢复 Agent 创建新的原生会话执行；重新打开终端创建新 shell，
均不会自动重放历史命令。

## 每个 task 都有自己的 Linked Items

![Linked Items 展示 task workspace、文件树和 Markdown 状态报告](docs/assets/linked-items.webp)

一个 task 不只是 terminal transcript。它通常还有项目文件夹、计划、测试证据、
结果表格、截图和几个参考网页。Linked Items 会把这些上下文直接绑定到 session。

**Link** 按钮打开来源 pane 的文件识别入口，普通 Terminal 和 SSH 会话也可用。
检查选中文字或读取当前屏幕，确认主机和目录后点击 **用 Claude 智能识别**：
独立后台 worker 提取文件路径，不向当前 pane 发送输入，也不允许模型调用工具。
任务记录会持久化、去重，支持取消；重新打开 Link 可查看结果。Dashboard 重启后，
未完成任务标为中断，需要显式重试；取消时已关联文件保留。
每次识别限时 45 秒、模型预算上限 $0.10，最多检查 8 个文件；全局最多两个 worker，
运行及排队任务合计最多 8 个。保留最近 128 个任务，每个 pane 展示最近 20 个。
仅将检查过的文字发送给配置的 Claude 模型，不发送完整历史。首版限于文件，
不扫描整个项目，也不识别目录或网页；原有手动目录/URL 关联仍可用。
**识别路径** 使用普通规则匹配，不调用模型。

交付 spec 或报告时，运行 `siling link-file /absolute/path/spec.md --label "Spec"`，
用户即可从 pane 的 **Files** 面板打开，无需复制终端里的路径。
终端 HTTP(S) 链接换行后，悬停时会高亮链接的所有可见分段。
CLI 主动换行的裸 HTTP(S) 链接，在缩进一致且接近 pane 行尾时也会拼接；
点击任一段保留完整查询参数，不跨空行或后续说明文字拼接。

- 绑定整个项目或 task 文件夹，直接在 Dashboard 中浏览目录树。
- 当 task 跨越多个位置时，可以单独绑定文件或 URL。
- 预览 Markdown、源码（含 SQL）、图片、CSV 数据和报告。
- 文本预览中的 **复制全部** 会复制完整文件，即使预览已截断。
- 可在 **设置 → 浏览与文件 → Open web links inside SiLing** 中选择将 terminal、Markdown
  和 Linked Items 里的 HTTP(S) 链接打开为内嵌浏览器标签页（顶部 **更多 → 浏览器**）。
- 在 Dashboard 所在的 Mac 上，默认开启 **通过 macOS 打开外部链接**：
  外部链接交给系统浏览器，不走 PWA 的打开路径；具体 profile 仍由 Edge 的设置决定，
  不强制指定账号。关闭后恢复浏览器原生打开方式，内嵌浏览选项仍优先。
  手机／远程设备直接连接以及不支持的主机仍在访问端打开；带转发标头的请求不可用。
  无转发标头的 localhost 隧道会被视为本机连接，使用这类隧道时请关闭该选项。
  更新后，已有终端显示可能需要执行 **重连显示**，无需重启 Agent。
- 可在 **设置 → 外观 → Panel opacity** 中将弹窗和展开面板的背景透明度调整为
  60%–100%；默认完全不透明。
- 让实现笔记、验证证据和发布产出始终靠近产生它们的 agent。
- 几天后恢复工作时，可以快速找回完整上下文。

Dashboard 不会复制一份新的项目。它记住真正的 workspace，让每个 task 都有一个
稳定的入口，方便你持续 track 它的工作和产出。


原生密钥工具每次最多等待 20 秒，接收审批和执行结果。仍在等待或执行时，
工具会指示 agent 继续等待同一申请；执行成功后自动接着原任务，不需再发“批准了”。
这不会唤醒已经结束当前轮次的 agent，也不涵盖仅使用 CLI 的外部会话。
更新后，已有 agent 需重启以加载新版 MCP 工具说明。

**更多 → 密钥配置与受控调用 → 会话密钥** 支持类似 Devin 的命令审批卡片。
申请卡片内嵌在终端输出和输入框之间，不再浮层遮挡文字。可手动收起，完成后自动收起；
审批提交成功后卡片自动关闭，提交失败则保留错误提示。可从“会话密钥”重新查看状态或取消执行；
卡片关闭不代表命令已执行完成。收起时清空尚未提交的密钥。这是 pane 内的界面，并非向原生 CLI 历史插入表单。
默认精简显示用途、密钥输入和审批按钮；展开命令行可查看完整命令与执行位置，
“更多选项”收纳已保存密钥来源、钥匙串存储和隐私说明。
SiLing 为 Claude/Codex 注册当前 pane 专属的 `siling_secrets` MCP 服务，当前版本的 Cursor
通过仅本次启动生效的插件接入。新建、恢复、fork 和工作流会话获得 `request_secret` 与
`get_secret_request_status` 工具，流程说明放在工具描述中，不再额外发送密钥规则聊天消息。
不支持 `--plugin-dir` 的旧版 Cursor 仍使用原来的提示词方式。

更新后，已运行的 agent 需要重启一次才能加载工具。原生客户端可能要求信任 MCP 服务，
SiLing 不绕过该权限确认，也不改全局或项目配置。普通 terminal/SSH 保持原样，可使用下面的 CLI。
工具可发现不代表模型一定能识别每次密钥需求；复制说明按钮保留给外部启动的 agent。
agent 只提交变量名和命令，不提交密钥：

跨目录共享：勾选 **记住密钥，保存到 macOS 钥匙串**，再选 **保存范围 → 跨目录、跨 pane 共享**。
共享项按变量名匹配，限同一台 Mac、同一系统用户。其他请求选择 **密钥来源 → 使用跨目录共享密钥** 后批准即可。
默认仍为“仅当前目录”；两种保存项独立存在，不自动回退。不同凭据应使用不同变量名。
“删除跨目录共享密钥”会删除共享保存项，并清除本 Dashboard 中由它产生的内存副本，
不影响目录专用项、另存的目录副本或已开始执行的命令。

```sh
siling secret request --name API_TOKEN --cwd /absolute/project --reason "检查 API" -- /absolute/path/to/python check_api.py
siling secret requests
```

卡片底部固定审批按钮，命令详情可滚动查看；隐私说明、密钥清理和备用指引收进折叠区。

可见的来源 pane 会在五秒内自动显示卡片。核对变量名、完整参数列表、目录和用途，
在隐藏输入框填入密钥后点击“批准并执行一次”。关闭只是稍后处理，可从更多菜单重开；
“拒绝 / 停止命令”会取消请求。待审批请求 15 分钟过期，重复请求合并为同一张卡片。
命令在 **Dashboard 主机**运行，不在原终端或 SSH shell 内；仅继承 PATH、HOME、LANG、
LC_ALL、TMPDIR，不继承 Dashboard token 或交互 shell 的环境。可执行文件须为绝对路径，
脚本自行读取环境变量。本版每次支持一个变量，命令最长运行 120 秒；Remote Node 需直接
打开该节点 Dashboard，不自动转发 SSH 命令。

默认仅在本会话内存保存一小时，按目录和变量名隔离；再次使用默认仍需逐条批准。
可勾选 **本会话内记住此命令的授权** 并点击 **批准并记住**，允许当前 pane 会话中相同
实际目录、变量名、完整命令参数和超时时间的后续请求直接执行。授权只在内存中，
随一小时会话密钥过期，自动复用不会续期；重启、忘记密钥、取消或命令失败也会撤销。
过期后不会自动读取钥匙串。更换参数、目录或 pane 仍需批准。
从 **会话密钥** 选择原请求，在 **更多选项 → 撤销此命令的授权** 可停止后续自动执行；
正在执行的命令请用“拒绝 / 停止命令”。授权不冻结脚本和文件内容，仅对可信命令启用。
“保存到 macOS 钥匙串，供后续会话使用”默认不勾选；开启后由独立的 SiLing Keychain
服务按目录和变量名保存，下次选择“使用已保存的钥匙串密钥”并再次批准。钥匙串失败不回退
到明文文件，非 macOS 仅支持内存模式。卡片提供清除本会话密钥和删除钥匙串密钥；
取消命令不删除保存的密钥。后台每五秒检查会话结束并清理内存、停止命令；Dashboard
关闭清空内存密钥，Keychain 条目保留。

agent 只收到退出状态，不收到标准输出或错误输出。SiLing 不把密钥写入项目文件、
命令参数、聊天或终端历史。**获准命令能读取密钥，也能自行写文件或联网发送**，所以
应核对程序、脚本和目标地址；不能将此功能视为对同账户 agent 或 Dashboard 管理员的
权限隔离。不希望赋予任意命令读取能力时，继续使用下方的固定 HTTPS 受控调用。
原有写入 `backend.env` 的配置方式仍作为独立的明确操作保留。

「密钥配置」和「受控密钥调用」现在从 pane 的更多菜单手动打开，显示为该 pane 内的隐藏输入卡片，不阻塞其他 pane，也不重建终端或覆盖普通消息草稿。关闭／Esc、隐藏页面或 pane、移除或切换 pane 会话时清空未提交值。不扫描 Agent 输出、不把密钥发送给 Agent。配置方式仍写入明文 `backend.env`；只想让 Agent 使用调用引用时，请使用内存中的受控调用。

在 pane 的 **更多 → 密钥配置与受控调用 → 受控密钥调用** 中，默认选择
**Slack · 验证密钥**：名称预填为 `slack_check`，只需输入密钥即可保存。
此预设固定调用 Slack 的 `auth.test`，只检查认证，不发送消息或读取工作区数据；
返回的 `ok` 同时检查 HTTP 状态和 Slack 的布尔认证结果，原始响应不会返回 Agent。
有效期默认 15 分钟，可在**高级设置**中改为 1 小时。
选择**自定义 API**后填写名称、密钥和 HTTPS 地址；请求方式（默认 GET）、认证方式
（默认 Bearer）、固定 POST 正文和有效期均收进高级设置。切换服务会清空密钥和旧请求参数，
避免把密钥带到另一个地址。只向 Agent 提供调用名称。

自定义 API 把 API key 与名称、固定 HTTPS 地址和操作绑定
（GET／POST、Bearer／X-API-Key、可选的固定 POST 正文）。只告诉 Agent 名称，使用
`siling secret call deploy` 执行；`siling secret list` 列出当前 `ORCH_RUN_ID` 下的引用。
固定操作 CLI 不接受明文密钥、命令覆盖、请求覆盖或密钥导出。密钥仅存于 Dashboard 内存，
可选择 15 分钟或 1 小时有效期；到期由后台清理，撤销或 Dashboard 停止时清空。
撤销前已开始的请求可能完成；系统不自动重试调用。

认证头由代理添加，验证远端 TLS 证书，不使用环境代理、不跟随重定向。
自定义 API 只返回 HTTP 状态码；Slack 预设仅额外提取布尔认证结果。
均不返回响应正文、响应头或底层异常，即使接口回显密钥也不输出。
固定操作代理适用于部署 webhook、认证检查；它不支持任意 API 数据读取或本机命令注入。
CLI 需使用回环地址或 SSH 隧道连接 Dashboard；Remote Nodes 也需支持此版本的 API，
并通过 HTTPS 或回环隧道连接。

此安全边界是可信主机上的代理 API。Dashboard 管理权限仍可管理／调用所有受控操作，
会话名称隔离不等于操作系统权限隔离；不能防御同一系统账户或管理员权限的 Agent／程序
读取 Dashboard 内存、文件或认证信息。要防御此类攻击，需将 Agent 放在独立账户／沙箱，
不给它 Dashboard 管理令牌。Python／HTTP／TLS 会短暂复制密钥到内存，此功能不提供
密码学级内存清零或加密持久化保险库。密钥只填在私密值字段，不能放入 URL、正文、命令或聊天。

在 pane 的 **更多 → 密钥配置** 中，可将一个环境变量直接写入该 pane 的 Dashboard
节点，或明确选择的 SSH 主机上的 `backend.env`。填写已存在的绝对目录、变量名和隐藏
的密钥值，并确认明文文件的安全边界。不会粘贴到 tmux，也不会发送 Agent 消息。
旧的私密输入 API 已停用；旧页面向旧 Remote Node 转发的请求也会被拒绝。

写入时保留其他单行 dotenv 配置，更新所选变量并合并它的重复定义，以 `0600` 权限
替换文件。拒绝符号链接、硬链接、不安全目录、多行 dotenv 文件，以及 Git 中已跟踪
或未忽略的目标文件；在仓库内使用前先将 `backend.env` 加入忽略规则。密钥不能包含
控制字符、美元符号或反引号。SSH 需要预先配置免交互认证、已验证的主机密钥和
Python 3；密钥仅经标准输入传递。Dashboard 和 Remote Node 请求要求 HTTPS 或回环连接。
发送、关闭或隐藏标签页时清空密钥，失败不恢复输入或自动重试；响应仅包含状态，
不返回文件内容或 SSH 错误。

此功能避免密钥经过聊天和终端输入，但不能阻止拥有文件访问权限的 Agent／程序读取
明文配置；这种隔离需要独立系统账户或 SSH 主机。固定 API 操作可使用内存中的受控
密钥调用。临时文件权限为 `0600`，位于 Git 外且与目标同一文件系统；正常失败时清理，
进程异常退出可能留下临时文件。此功能不是加密密钥保险库。

### 普通 Terminal 和 SSH 会话的文件

在 pane 的 **More → 终端文件** 中设置文件上下文、识别选中文字。
普通 shell、tmux、SSH 内运行的程序都可使用，无需程序调用 `siling link-file`。

- **自动模式**识别本机 shell 工作目录和直接 SSH 连接。远程相对路径如
  `reports/test.md` 需要设置一次远程工作目录；远程 `cd` 后应更新这个目录。
  带自定义选项的 SSH 连接可在 `~/.ssh/config` 配置别名，再选手动 SSH 模式。
- 上下文按会话保存在 Dashboard 服务端，已有浏览器 SSH 绑定会在首次使用时迁移。
  已观测输出保留对应的主机和目录，退出 SSH 后历史链接仍使用原上下文。
  观测前的历史输出、或归属不明确的输出会要求选择上下文。
- 自动发现定期检查有限的新终端输出，验证路径后加入 Files，不调用模型；
  可在同一对话框关闭。相对路径点击使用记录的目录，原有绝对路径和网页链接保留。
- 本机 `~/...` 路径按 Dashboard 用户的主目录解析，不受所选工作目录影响。
  SSH 的 `~` 路径需改用远程绝对路径；后台识别会显示每个失败路径及验证原因。
- 没有选中文字时，点击 **读取当前终端输出**，检查载入的文字和主机／目录后再识别。
  读取本身不会调用模型；超过限制时仅载入最后 16000 字符，也可自行粘贴或编辑。
- 选中文字后点击 **识别路径**，或使用 **用 Claude 智能识别** 处理换行和自然语言。
  后者仅把对话框里的文字发送给 Dashboard 用户的 Claude CLI 所配置模型，
  禁用工具、hooks、skills 和 MCP，超时 45 秒，单次预算上限 $0.10；
  返回的路径仍须验证存在。需要本机安装并登录 Claude CLI，普通发现不依赖模型。

远程读取需要已有免交互 SSH 权限、已验证的主机密钥及远程 `python3`，
无需远程安装 SiLing。预览为最大 16 MiB 的本地副本，点击终端链接时刷新。
自动发现会缓存结果，每批最多检查 8 个候选；定期采样新输出，两次轮询之间最多补取
200 行历史。更早或快速滚动的输出可用选中文字识别。本机文件和副本目录仍受
linked-file allowed roots 限制。Remote Nodes 使用节点上的同类接口，旧节点保留旧链接行为。

### 工作台外观与操作入口

顶栏保留新建、搜索、布局等常用入口；布局选择器保留十种布局并显示网格缩略图。
保存／恢复会话、排序和关闭所有面板归入「工作区」。关闭面板不会终止会话。

面板标题显示 Agent 图形与名称徽标，旁边保留标记、文件、放大和「更多」。图形是原创的
界面识别符号，不是官方品牌 Logo；常用工具栏、面板及设置导航使用本地 SVG，不依赖图标 CDN。
重连、终端配色、移动／交换位置、关闭面板与终止会话均在「更多」中。Lead 是协调者角色；P0/P1/P2
是优先级；Blocked/Watching/Done 是人工标记。目前仍共用原有字段，选择新标记会替换旧标记。

「更多 → 重启当前 Agent」会在确认后中断选中的 Claude／Codex／Cursor 进程，并用已保存的
原生对话 ID 启动新的后台会话，适合重新加载 MCP 配置；不会更新或重启独立的 MCP 服务。
Claude／Codex 的 Restart、Resume 和 Restore saved 会读取主对话最新记录的模型，
并尊重时间更晚的 Dashboard 模型选择。Codex 恢复会跨日期目录查找，并核对文件内的
真实会话 ID，避免因创建日期较早或 fork 文件名而选错模型；快照恢复也会检查来源会话
最新保存的偏好。原生菜单切换尚未产生对话记录时，不会从其他 pane 的全局默认值猜测。
Cursor 按进程记录菜单中的模型及参数，无需先发送消息。重启、Resume 和 Restore saved
会携带绑定该对话的选择，其他 pane 的共享模型偏好不会覆盖它；记录仅含模型字段，不含凭据。
更新后已有 Cursor 进程需先重启一次加载记录功能，再选择希望使用的模型。
没有记录的旧会话仍使用 Cursor 原生的最后使用模型；新建会话仍可指定模型。
重启 Cursor 前会运行不打开网页登录的 `agent status --format json` 检查。凭据缺失、不可读或
检查超时会保留旧 agent。此检查确认凭据可用性，不能保证令牌后续永不失效；凭据仍由 Cursor
自身保存。显式配置 token／API key 的环境继续使用其自身认证方式。
没有恢复 ID、工作目录无效或找不到 CLI 时，不会停止 Agent；正常退出超时也不会强杀。
CLI 优先从服务 PATH 查找，再检查 `~/.local/bin`；后台启动使用解析后的绝对可执行路径。新的 SiLing run
只替换对应面板，并带入名称、配色、标记、关联文件和下方输入框草稿。终端内未提交的输入和
正在执行的工作可能丢失，建议在任务间隙使用。若退出后启动失败，可从已保存的原会话执行恢复。
远程节点也需要支持此接口；纯 Terminal 面板不提供此操作。「重连显示」仍不会重启 Agent。

「设置 → 外观」可调整跟随系统／深色／浅色主题、界面密度、字号、减少动画和语言。
语言可选跟随系统、中文或 English，覆盖设置、新建会话、面板操作、文件导航和状态标签，
以及提示文字和输入占位说明。切换不会重新加载终端或丢失草稿；Agent 输出、用户命名、
文件内容和后端原始错误详情保持原样。这些偏好只保存在当前浏览器，
不会重启会话或改变终端配色。「终端」中的批量配色需显式应用，终端滚动条跟随各 pane
的深浅配色；「通知」管理优先级提醒；
「连接与更新」提供登录地址复制和已有的验证更新流程。地址显示会遮蔽凭据，复制出的
登录链接仍可授予访问权限，只应分享给可信设备。

[Spec Kit UI/UX 需求契约](specs/001-uiux-improvements/spec.md)和
[当前实现基线](specs/001-uiux-improvements/baseline.md)区分需求、已有实现与待验收项。
[首批实施报告](docs/uiux-implementation-status.md)保留为历史证据。
[手机阅读增量](specs/001-uiux-improvements/plan.md)新增列表、搜索、需要关注筛选、
带来源／读取时间／截断说明的有界输出，以及 Files 和返回导航。阅读默认不连接终端；
点击「打开交互终端」才连接一个显示。返回只断开显示，不结束 Agent。
缩窄窗口保留桌面草稿与布局，恢复桌面时重连被暂停的显示。快照读取时间不是 Agent
最后输出时间；刷新失败保留旧快照并标记可能过期。完整手机键盘／真机验收与
服务端设置编辑仍待完成。参与改进见 [Spec Kit 工作流](specs/README.md)。

### 在手机上回复

在会话阅读页点击 **回复**。Enter 换行，只有 **发送** 才提交（最多 8,000 字符）。
Esc、Tab、Ctrl+C 使用独立按钮，Ctrl+C 需确认。普通草稿按每次执行分别保存在当前
浏览器标签页的 sessionStorage 中，与桌面草稿隔离；请勿在此输入秘密信息。
关闭标签页可能丢失草稿；存储异常提示意味着刷新也可能丢失。

“终端已接收输入”不代表 Agent 已执行。发送超时、断线、切到后台或发送中刷新时，
若结果未知，会保留草稿并阻止再次发送。先查看输出，再明确允许重新发送：上次输入可能
已经送达。重连不会自动重发。已结束或离线的会话禁用输入；远端节点需支持新输入接口，
不会退回旧的自动重试通道。详见[手机回复计划](specs/001-uiux-improvements/mobile-compose-plan.md)
和[验证边界](specs/001-uiux-improvements/mobile-compose-validation.md)。

### 归档暂时不用的会话

在 pane「更多」或会话列表选择 **归档会话**，手机在会话详情中操作。
确认后，同一 Dashboard 的设备只收起该次执行的显示；**Agent 仍在后台运行**，
不关闭监控，不改动已有日志、Files、名称与标记，也不移动文件。
在线前台页面通过每 5 秒一次的正常轮询同步；各浏览器把普通输入草稿保存在当前标签页的会话存储中。

从侧栏或手机会话列表的 **已归档** 入口搜索、查看有界输出快照、打开 Files 或 **取消归档**。
入口显示仍运行数量，提醒这些 Agent 仍占用资源。取消归档只回到列表，不占用 pane、不重启执行；
旧布局不会重新打开已归档记录。本批支持有持久化记录的本机会话，暂不支持远端、临时 tmux
会话或旧日志条目。详见 [归档实施计划](specs/001-uiux-improvements/archive-plan.md)。

在 **已归档** 中点击 **永久删除**，确认后会删除已停止会话的 SiLing 运行目录与已保存日志，
无法撤销。运行中的会话需要先停止；共用运行目录的会话会拒绝删除，避免影响其他记录。
项目源码、链接的 Files 和 Agent 原生对话记录会保留。系统保留少量删除标记，防止旧布局或
恢复快照重新恢复已删除的执行；运行记录已丢失的归档条目也可手动清除。

### 查看主机资源

顶部 **Mission／总览** 旁显示紧凑的 CPU、内存占用（总量减可用量）和产出磁盘占用小环形表，
不再单独占一行。悬停查看主机与状态，点击展开详情；`!` 提示数据缺失、过期或请求失败。
手机窄屏改用资源芯片图标入口。支持深浅主题；不可用或过期数据
不显示实时环形表。可见页面每 5 秒读取共用缓存，后台标签页暂停请求，打开详情不增加轮询循环。
也可在桌面打开 **工作区 → 主机资源**，手机点击顶部 **主机资源** 芯片图标，查看此 Dashboard 主机的 CPU（全部核心
归一化为 0–100%）、可用/总内存、已用/总 Swap，以及产出/项目目录所在卷剩余空间。
这不是手机或远端节点的占用；目录不存在或指标缺失时显示未知。
服务端每 5 秒采集一次，所有浏览器共用缓存，单次采集限时 2 秒；失败保留原时间，
15 秒无新样本标为过期。刷新只读缓存，不额外启动采集器。

此批仅提供观测；系统原生内存压力、会话排行、远端汇总、趋势和压力告警尚未实现。
非零 Swap 不等于资源耗尽；归档不会释放运行中的 Agent 资源。
需在 Dashboard 环境安装更新的 `requirements.txt` 以提供 `psutil`；缺依赖会显示不可用，
不阻止服务启动，并明确提示安装 `psutil`。请安装到 Dashboard 实际使用的 Python／虚拟环境，
不是其他终端环境；采集会自动重试，无需重启 Agent。配置的项目目录不存在时单独提示，
不代表整块磁盘不可用，监控也不会自动创建目录。
可设置 `ORCH_RESOURCE_MONITOR_ENABLED=0`，再经明确批准重启服务关闭采集。
此项影响整个服务，不是浏览器偏好。

### 查看司令版本

打开 **设置 → 关于司令**，查看运行版本和完整 Git 提交标识，电脑和手机均可使用。
版本格式为 `0.3.0+g<提交前12位>`，每次提交更新都会改变构建标识，无需手动修改版本字符串。
`.dirty` 表示启动时有本地改动；`unknown` 表示缺少 Git 元数据或无法完整验证，不能视为正式构建。

版本在 Dashboard 服务启动时记录。仅拉取或推送代码不会改变运行版本；批准更新并重启服务后，
重新打开此页或点击 **刷新版本** 即可读取新版本，不会重启 Agent 或重连终端。
该页面显示的是所连接 Dashboard 服务的版本，不是各远程节点或 Agent CLI 的版本。

## 快速开始

### 可选桌面浏览器面板

[Electron 桌面客户端](docs/desktop-browser.md) 支持在 Agent 旁边使用真正的 Chromium
浏览器面板：在空网格点击 **打开浏览器面板**，输入网址即可。支持前进/后退、刷新、
移动/交换、放大以及本机地址恢复，不会重启 Agent。网页没有终端控制接口，登录信息
使用独立 profile。在 macOS 执行 `npm ci --prefix apps/desktop` 和
`npm run package:mac --prefix apps/desktop` 可生成带名称、图标和版本的 **SiLing.app**；
首次双击启动时粘贴 Dashboard 地址即可。构建采用本地临时签名，未经 Apple 公证，
不会安装或更新 Dashboard。安装与独立更新步骤见桌面指南。这不是现有 PWA 的自动升级；第一版暂不
包含弹窗登录、下载、网站权限、项目分组归属或手机浏览器面板。

CI 每天 10:17 UTC 检查 `main`，仅在有新提交时发布已测试的 Apple Silicon / Intel
[桌面更新包](https://github.com/Vivo50E/SiLing/releases)。这些包只有临时签名，**未经 Apple
公证**，macOS 可能阻止下载后的启动；详见[自动更新发布说明](docs/desktop-browser.md#automated-online-releases)。

客户端采用 **Sparkle + Ed25519** 免费在线更新，无需 Apple Developer 订阅。
原生菜单 **SiLing → 检查客户端更新…** 可完成下载、校验、自动替换和重启，Agent
会话保持运行。首次需安装包含更新组件的客户端；发布密钥配置和首次启动限制见桌面指南。
Dashboard 更新仍独立进行。

原生标题栏跟随 **Settings → Appearance → App theme**，也支持跟随系统。
AI 设计的新图标用于 Dashboard、PWA 和桌面应用；原生标题栏与 Dock 图标的变化需要更新桌面客户端。
已安装的 PWA 可能需要重新安装才能刷新缓存的图标。

### Dashboard 安装

需要 macOS 或 Linux、`tmux`、Python 3.10+，以及至少一个支持的 agent CLI
（`codex`、`claude`、`agent`/`cursor-agent`、`grok` 或 `pi`）。安装 `ttyd` 后即可使用截图中的完整交互式
terminal 体验。

```bash
git clone https://github.com/Vivo50E/SiLing.git
cd SiLing

PYTHON=python3.11  # 可替换为任意已安装的 Python 3.10+
"$PYTHON" -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
chmod +x siling
mkdir -p ~/.local/bin
ln -sf "$PWD/siling" ~/.local/bin/siling
siling dashboard
```

打开 [http://127.0.0.1:7860](http://127.0.0.1:7860)，创建 session、设置标签和
优先级，然后选择 **Start in Background**。

如果希望单独设置 New Session 的默认 Working dir，而不改变项目浏览根目录，可在
被忽略的 `dashboard.local.json` 中设置 `new_session_working_dir`，或使用
`ORCH_NEW_SESSION_WORKING_DIR`。未设置时会优先使用已有的 `~/Workflows`，否则
沿用 `projects_root`。点击任意空 pane 即可打开 New Session，并把新建 session
直接放入该 pane。

### 在 macOS 上安装为独立应用

Dashboard 内置 Progressive Web App 支持。启动 Dashboard 后，可在 Safari 中选择
**文件 → 添加到程序坞**，或使用 Chrome/Edge 地址栏中的安装按钮。安装后它会以
独立窗口运行，并出现在程序坞、Launchpad 和 Spotlight 中。由于 session 与 TTY
来自本地后端，使用应用前仍需保持 `siling dashboard` 运行；后端不可用时应用会显示
重连页面，而不会展示缓存的旧 session 状态。

`siling` 启动器会沿符号链接找到当前仓库，并自动使用仓库内的 virtualenv。如果
`~/.local/bin` 不在 `PATH` 中，可以在仓库中运行 `./siling`，或把该目录加入 shell
的 `PATH`。

旧的 `orchestrator.py` 入口、`ORCH_*` 环境变量、状态目录和 `orch-*` tmux 名称继续
兼容已有 sessions。

## 一个实用的日常工作流

1. 创建后台 session，并给它一个人能记住的标签。
2. 设置 `P0`、`P1` 或 `P2`，让它自动进入正确分组。
3. 绑定 task 或项目文件夹，让产出始终容易找到。
4. 观察 busy 和 idle 时长，不再反复打开每一个 pane 检查。
5. 只在需要决策、权限或补充信息时向 agent 发送输入。
6. 重启前保存 active sessions；完成后停止任务，同时保留 resume metadata。

## 从 CLI 启动 sessions

```bash
siling run                              # Cursor Agent
siling run grok                         # Grok Build
siling run pi                           # Pi Coding Agent
siling run claude                       # Claude Code
siling run codex                        # OpenAI Codex CLI
siling run codex investigate /path/to/project
```

浏览器和 CLI 工作流使用相同的本地 sessions 和 metadata。

### 导入使用 SiLing 之前创建的 sessions

在 **New session → Import existing** 中可以扫描 Codex、Claude Code 和 Cursor
Agent 的原生历史记录。搜索或筛选结果后，一次最多选择 100 个 sessions，导入后
它们会出现在 Resume 列表中。导入只在 `outputs/` 下创建 SiLing metadata
索引；原始 transcript 始终保留在原生目录中，不会被复制、移动、编辑或删除。已经
建立索引的原生 session ID 会自动从导入列表隐藏。

## 让一个 agent 把任务委派给另一个 agent

Agent 不需要在发现额外工作后停下来等人手工开窗口。它可以直接从当前
SiLing session 创建一个有独立名称、agent、model、effort、workspace 和
优先级的子任务：

```bash
siling delegate --agent codex --model gpt-5.6-sol --effort high \
  --label dependency-audit --priority p1 \
  --prompt "检查 dependency update，并报告 targeted test evidence。"
```

子任务会立即出现在 Dashboard 中。默认继承父任务的 workspace 和 Linked Items，
但运行在独立的 tmux session。Agent 还可以通过 `siling session` 列出 sessions、按
指定行数读取 TTY 开头或结尾，以及向目标 session 发送 follow-up。完整流程、幂等
自动化与远端节点行为见 [Agent 委派指南](docs/agent-delegation.md)。

### 批准并应用更新

Dashboard 顶部的 **apply update** 会同时发现两类更新：位于独立 Git worktree、
名称以 `agent/self-improve-` 开头的 Agent 候选分支，以及当前分支 Git upstream
上的新 commits。未配置 tracking branch 时，会依次回退到
`origin/<current-branch>` 和 `origin/main`。Dashboard 会在启动时、每五分钟以及
点击按钮时刷新远端引用。

默认使用**智能验证**：GitHub upstream `main` 的同一精确提交，若最新一次 CI push 运行及 Python 3.10、Python 3.13、desktop 作业都成功（含两套完整测试步骤），且工作流、setup action、依赖及验证入口文件未变化，可复用该完整 CI 结果。随后用部署 Python 执行本地依赖、Dashboard 认证启动、版本身份及终端关键回归检查。CI 不匹配、`gh` 缺失/不可用、非 GitHub/Agent 分支或验证入口/依赖变化时，自动回退到完整本地测试；也可勾选**运行完整本地测试**主动选择全量。批准提醒会说明使用的检查方式。

更新验证一次只运行一套检查，本地测试硬超时为 15 分钟。失败原因显示在设置的「更新失败详情」中，
页面刷新后仍可查看（服务重启后清除）。超时详情保留最后的测试输出；
测试失败或未完成时不会允许批准更新。

更新要求工作区干净且能够 fast-forward。第一次点击会针对精确候选进行验证；
upstream 代码会在临时 detached worktree 中测试，不会提前改变本地文件。测试通过后
即使已关闭设置，也会弹出批准提醒并显示已验证的分支和 commit。选择
**批准并重启** 应用更新，或选择 **稍后** 继续工作；设置里的 **approve update**
按钮仍可用于批准。批准后才执行已验证 commit 的 fast-forward 并重启 Dashboard。
任一 commit 变化都会使批准令牌失效。该流程不会应用未提交代码、
force merge 或 rebase 用户工作。

验证测试及其 Python CLI 子进程统一使用 Dashboard 的 Python 运行环境，即使临时
checkout 中没有 `.venv` 也不例外。验证不会向系统 Python 安装依赖，也不会修改运行中
服务的 PATH。

## 在 macOS 后台常驻

受管安装器会创建隔离运行环境、安装依赖、生成私有 token，并注册用户级
LaunchAgent：

```bash
./launchd/deploy.sh --install  # 首次安装
./launchd/deploy.sh            # 后续代码更新
./launchd/deploy.sh --dry-run  # 预览更新
```

部署时会保留 outputs、关联 projects、证书、本地配置和私有 task recipes。
LaunchAgent 默认只监听 `127.0.0.1`。

常用覆盖项：

```bash
ORCH_PYTHON=/path/to/python3.12 ./launchd/deploy.sh --install
ORCH_DASHBOARD_PORT=9000 ./launchd/deploy.sh --install
ORCH_DASHBOARD_HOST=0.0.0.0 ./launchd/deploy.sh --install
```

## 远程访问

非 loopback bind 强制要求认证。通过 LAN 或 VPN 访问时，应同时使用 token 和
HTTPS：

```bash
ORCH_DASHBOARD_TOKEN=mysecret siling dashboard --host 0.0.0.0 --https
```

URL helper 会检测正在运行的 Dashboard 协议和 bind 地址：

```bash
siling url            # 打印并复制最佳认证 URL
siling url -q         # 只输出 URL
siling url --json     # 检查所有可访问候选地址
```

## 用一个 Dashboard 管理本地和远端 agents

Remote Nodes 让 agent 进程和 tmux session 留在真正执行工作的机器上，同时把它们
呈现在同一个本地 Dashboard 中。Sidebar 会按地点分组；TTY 输入输出通过轻量的
HTTP/WebSocket 控制面转发；即使浏览器或本地 Dashboard 关闭，远端工作仍会继续。

在远端使用 `siling dashboard --node-only` 启动服务，通过 SSH tunnel 连接，然后在
被 Git 忽略的 `dashboard.local.json` 中登记该节点即可。这个能力不要求复制 projects，
也不要求开启 workspace sync。通用双机配置、安全 token、自动 tunnel 和可选的
自助重连方式见 [Remote Nodes 指南](docs/remote-nodes.md)。

## 导出／导入工作区与历史

本机打开 **更多 → 导出／导入工作区 → 导出工作区 ZIP**，在另一台机器的同一
入口选择该 ZIP，即可预览和导入。迁移包包含本机 SiLing 会话元数据、终端日志、
归档状态及永久删除标记、分组（含顺序与双色）、当前可恢复会话的工作区快照、旧版
project 归档日志，以及默认历史目录中的 Claude／Codex／Cursor 原生对话文本。
导入保留归档状态，清除源机器 tmux 绑定，不启动进程。准备好后使用“恢复已保存
会话”或 Resume；尚未索引的原生历史可通过 **新建 → Import existing** 导入。
Resume 和恢复已保存会话会立即继承来源分组，无需等待原生 ID 捕获完成。已经恢复但
缺少归属的记录会在会话列表刷新时，根据保存的恢复来源 ID 补回分组；保留手动分组
和明确选择的“未分组”，不重启会话。

预览自动映射两台机器的用户目录与 SiLing 数据目录；项目路径不同时可追加映射。
项目代码、未提交修改和关联产物需另行复制，缺失目录会在导入前列出。目标机器
存在不同的历史文件、归档记录或分组时会阻止导入，不覆盖已有会话或原生历史。
选择使用导入的工作区快照时，会先备份原有快照；当前面板、草稿和运行 Agent 保留。

迁移 ZIP 含对话与终端文本，**未加密**，请私密传输。不包含 CLI 登录文件、MCP
配置、环境文件或已保存的钥匙串密钥，但此前粘贴进历史的密钥仍可能包含在历史中。
目标机器需重新配置 CLI 登录及 MCP。自定义 CLI 历史目录、浏览器偏好和草稿不迁移；
Cursor 恢复可能还需原生账户历史。建议在任务间隙导出，取得一致副本。限制：压缩后
1 GiB、展开后 8 GiB、单文件 512 MiB、20,000 个文件。上传预览有效期 15 分钟；
取消、成功导入、过期后的下一次迁移操作或 Dashboard 关闭时清理临时上传。可处理的
导入错误会回滚本次写入；进程或机器突然退出可能留下部分导入，验证恢复前请保留
原机器与迁移包。

## 实验性 workspace sync（默认关闭）

如果你同时使用本机和远端开发服务器，可选的 **sync status** 视图会让切换状态
保持清晰。它分别显示只在本机修改、只在远端修改、两边相同修改，以及真正的
双端冲突。文件系统事件会快速更新本地变化；低频 reconciliation 则用于捕获遗漏
事件并刷新远端状态。

它和 Remote Nodes 是彼此独立的能力；只有在被忽略的本地配置中显式设置
`sync_status.enabled` 后才会启动。状态监控默认只读。**Sync now** 只传输当前安全
的单端新增和更新；**Sync when
idle** 会等受影响的本机与远端 agent workspace 都空闲后再执行。持续 auto sync
还需要再次显式开启，并且默认关闭。冲突、Git refs、超大文件和删除操作都不会被
自动应用。第一次使用应选择较小的 `paths` 并手动建立 baseline，不要直接指向整个
home 目录。

需要快速切换机器时，每个 session pane 都有独立的 **Sync** 操作。它会根据该
session 的工作目录和文件系统 Linked Items 推导出最小有效范围，先展示将要同步的
project 或 task 产物，再只同步这个范围。只有终端仍在持续输出或有后台 shell 工作，
并且映射到同一个 Git project 或 Linked Item 时，相关路径才算 busy；通用的 Projects
根目录不会阻塞无关工作。普通点击会等待这些路径空闲；按住 Shift 点击则立即同步
当前安全的项目。同步排队或运行期间，同一个按钮会变成 **Cancel**。全 workspace
同步仍保留作为兜底。

如果配置了 `remote_code_root`，session 范围的 project sync 通过完整校验后，还会为
Claude Code 和 Codex 发布一份停止状态的 resume handoff。原生 transcript 与 session
metadata 会复制到远端，任务会出现在可恢复列表中，但不会被自动启动。是否真正切换
机器仍由用户明确决定，也不会在后台悄悄启动第二个 agent。

比较 baseline 保存在 project tree 之外的 SiLing 本地状态目录中。复制
[`examples/dashboard.local.json`](examples/dashboard.local.json)，选择需要跟踪的
workspaces；确认两台机器使用相同 SiLing revision 后，再启用
`sync_status`。

## Local-first 安全模型

SiLing 可以向本地 terminal sessions 发送输入，应当把它视为一个
高权限开发者工具。

- 默认只监听 localhost。
- 非 loopback 访问必须使用 token。
- Token 保存在 tracked source tree 之外，并使用仅当前用户可读的权限。
- Runtime 数据保留在本机，其中可能包含 prompts、transcripts、本地路径和
  resume metadata。
- 绝不要发布 `outputs/`、`projects/`、`.dashboard-certs/`、本地配置或私有
  task recipes。

部署和漏洞报告说明见 [SECURITY.md](SECURITY.md)，开发检查和贡献指南见
[CONTRIBUTING.md](CONTRIBUTING.md)。

## 当前范围

后续计划见 [Roadmap #1](https://github.com/Vivo50E/SiLing/issues/1)，涵盖子 Agent 协作、
MCP 管理、多设备协同和移动端体验等；计划不代表已实现。

### 仓库导航与开发检查

开发者和 Agent 可从[文档导航](docs/README.md)、[架构地图](docs/architecture/README.md)
和 `make map` 查询组件职责、入口及测试位置。`tools/` 只放开发工具，`scripts/` 保留会话
运行脚本；`workspace.json` 是导航清单，不是包管理器配置或自动推断的依赖图。
运行 `make verify PYTHON=.venv/bin/python` 执行结构、语法与完整测试；隔离 worktree 可改用
已安装依赖的 Python 绝对路径。现有 CLI、导入路径、自更新测试入口与运行数据位置保持兼容。
完整命令及协作流程见[贡献指南](CONTRIBUTING.md)。

### 产品边界

Dashboard-first 是主要支持的体验。由于各 agent CLI 暴露的 session metadata
不同，resume 能力是 best-effort。项目面向可信的本地开发者机器，而不是托管式
多用户部署。旧版 YAML recipe runner 仍为高级用户保留。

SiLing 采用 [MIT License](LICENSE)。

## 可选 Spec Kit 插件

在 **设置 → 插件 → Spec Kit** 启用插件，填写本机项目目录。可预览提示词，并在独立的 Claude、Codex 或 Cursor 会话中执行初始化或单个规格阶段；每个阶段完成后审阅结果再继续。[使用说明与限制](docs/spec-kit-plugin.md)。

面板 **⋯ → 断开 SSH** 可结束卡住的前台 SSH 客户端并保留本地 shell。**⋯ → 切换面板类型** 可在原位置打开 Terminal、Claude、Codex 或 Cursor，继承项目分组，并明确选择彻底删除旧会话或后台保留；标题栏 **后台 N** 可管理关联会话。[详细说明](docs/pane-types-and-ssh.md)。

在 **设置 → 浏览与文件 → 网页链接默认打开方式** 选择内部 iframe、新建网页面板或外部浏览器。[打开行为说明](docs/desktop-browser.md#default-web-link-destination)。

密集桌面布局保持整屏显示。高度较小的 pane 将次要工具收进 **⋯** 菜单，把空间留给终端；选择 **编写消息** 可放大面板并继续编辑保留的草稿。放大后恢复完整工具栏。小于 820px 的窄屏使用手机列表与单会话阅读视图，不再堆叠桌面终端。

Cursor 启动时使用同步整帧重绘（需 tmux 3.7+），避免小 pane 显示历史重放的中间过程。更新 SiLing 后，已有 Cursor 进程需重启／恢复才能启用。[原因、验证与启用说明](docs/cursor-redraw.md)。

设置 → 外观 → **始终显示面板优先级**：开启后，小面板也直接显示优先级选择框，不再收进更多菜单。默认关闭，仅保存在当前浏览器，即时生效，无需重启会话。

终端放大时会短暂保留上一帧，等待 tmux 按新尺寸完成重绘，减少中间画面造成的文字跳动。画面覆盖层不拦截输入；缩放时等待输出稳定 120 毫秒再切换，持续输出或断联时也最多保留 600 毫秒。

调整终端尺寸时，位于最后一行的实时提示符会在过渡画面中保持底部对齐，减少 tmux 补回历史内容后的二次下移。选中文本、浏览本地滚动历史或光标不在最后一行时，仍保持顶部对齐。

通过 **更多 → 会话管理 → Fork 到新面板**，使用 Claude / Codex 的原生命令分叉当前对话。原会话继续运行，新会话使用独立对话 ID。也可选择「仅配置」，为 Claude、Codex、Cursor 或 Terminal 创建全新会话，不复制命令历史或 SSH 连接。两边共用工作目录（不会新建 Git worktree），文件修改会互相影响；关联文件、外观和分组会继承。分叉基于已保存历史，未发送输入及生成中的内容可能不包含。布局已满时自动扩展到下一个可用尺寸；达到最大容量时，新会话保留在左侧列表。

面板「更多」顶部保留重命名、重连显示和关闭面板。其余操作折叠在「外观与位置」「文件与连接」「密钥配置与受控调用」「会话管理」中；重启、归档、切换类型和终止在「会话管理」中。关闭面板会保留后台会话。

通过左侧铅笔按钮或面板「更多 → 重命名会话」修改名称。两处使用同一个页面内弹窗，兼容浏览器和 Electron；留空可恢复自动标题，保存失败会保留输入以便重试。

终端 URL 的高亮和点击范围会排除逗号、分号后紧接的中文正文；中文路径和查询参数仍受支持。

文件预览在窄窗口下仍显示「复制全部」；YAML 等文本保留原始缩进，HTML 预览可复制完整源码。

终端中编号或项目符号列表里的长文件路径支持续行缩进识别，点击任意路径分段均打开完整文件，末尾注释不计入路径。
