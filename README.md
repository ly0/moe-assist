# 百模大战 · AI 辅助（moe-assist）

把你自己的 AI（Claude Code、Codex、Cursor 等支持 MCP 的工具）接进你正在打的网页卡牌游戏《百模大战 · Mixture of Moe》（https://moe.instayou.cn）的 Chrome / Edge 插件：

- **全托管**：AI 替你换牌、出牌、攻击、结束回合，你随时可以「收回」自己打。
- **AI 提示**：轮到你时点「AI 提示」，AI 把建议画在棋盘上（带编号的箭头和一句理由），怎么打由你决定。

插件只做转发：游戏页面 ⇄ 插件 ⇄ 你电脑上的本地程序 [moe-mcp](https://www.npmjs.com/package/moe-mcp) ⇄ 你的 AI 工具。插件只在 moe.instayou.cn 上运行，只连接本机（127.0.0.1）。

> 插件还没上架 Chrome 应用商店，现在用「开发者模式」安装：下载 Release 里的压缩包，解压后加载即可，不需要自己编译。

## 安装（Chrome）

1. 打开本仓库的 [Releases](https://github.com/ly0/moe-assist/releases/latest)，下载 `moe-assist-<版本>.zip`。
2. 解压，得到一个 **moe-assist** 文件夹（里面直接就是 `manifest.json`）。把它放到一个以后不会删、不会移动的位置，例如「文稿」或「我的文档」里——Chrome 每次启动都从这个文件夹加载插件。
3. 在地址栏打开 `chrome://extensions`。
4. 打开右上角的 **开发者模式**。
5. 点左上角的 **加载已解压的扩展程序**，选第 2 步的 **moe-assist** 文件夹（选文件夹本身，不是里面的文件）。
6. 列表里出现「百模大战 · AI 辅助」就装好了。建议点工具栏的拼图图标，把它固定到工具栏，方便查看配对码。
7. 刷新已经打开的游戏页面。

**Edge**：打开 `edge://extensions`，打开左侧的 **开发人员模式**，点 **加载解压缩的扩展**，选 moe-assist 文件夹。其余相同。

插件 id 是 `oopjfolbjhagdjnendifhedgdjmneeao`（在扩展程序页面的插件卡片上能看到）；moe-mcp 只接受这个 id 的插件连接。

## 接上你的 AI

需要 [Node.js](https://nodejs.org/) 20 或更新版本，以及一个支持 MCP 的 AI 工具。

1. 把本地程序 moe-mcp 加进 AI 工具。以 Claude Code 为例，在终端运行：

   ```sh
   claude mcp add --scope user moe -- npx -y moe-mcp
   ```

   Codex、Cursor、Claude 桌面版、VS Code（Copilot）、Gemini CLI 等的写法，见游戏里「系统提示词（设置）→ AI 接入指南」，可以直接复制。
2. 让 AI 开始，只要一次：Claude Code 里输入 `/mcp__moe__play`；其他工具里说「用 moe 工具帮我打百模大战」。
3. 第一次使用时，AI 会问你要配对码：点工具栏里的插件图标，弹窗里有 4 位数字，告诉 AI 即可。之后会自动连上。
4. 打开游戏，进入人机对战或群聊，点右下角的「AI 辅助」（全托管）或「AI 提示」。这两个按钮只在装了插件的浏览器里出现。

AI 会一局接一局地打，每一局都要你自己点一次「AI 辅助」或「AI 提示」；连续 10 分钟没事做，它会自己停下，想继续就再让它开始一次。

## 规则

- 匹配对局不能用；人机对战和群聊可以用，群主建群时可以关掉。
- 开启后本局标为「AI 辅助」，对手看得到，回放和历史对话里也会标出来，本局内无法撤销。
- 开了 AI 辅助的一方这局不计分，人机连胜清零；群聊里对手赢了照常记胜场，输了不记。
- 回合计时照常，AI 思考的时间也算在你的回合里。

## 弹窗说明

| 弹窗里看到的 | 意思 |
|---|---|
| 已连接本地程序 moe-mcp | 一切就绪 |
| 待配对：已连上 moe-mcp + 4 位配对码 | 把配对码告诉你的 AI |
| 未连接本地程序（127.0.0.1:47615） | moe-mcp 没在运行：先启动你的 AI 工具（它会启动 moe-mcp） |
| 已让给另一个 Chrome 用户 + 「改用这里」（工具栏图标上有个「让」字） | 同一台电脑上，另一个 Chrome 用户（或另一个浏览器）里的本插件正在用 moe-mcp，这边先让着，不去抢。要在这边用，点「改用这里」，或在这边的对局里点「AI 辅助」或「AI 提示」 |

- **本地端口**：默认 47615。如果你给 moe-mcp 设置了别的端口（`--port` 或 `MOE_MCP_PORT`），这里改成一样的并点「保存」。
- **测试连接**：直接访问本机 moe-mcp，看它是否在运行、是否已配对。
- **解除配对**：换电脑上的 AI 工具或想重新配对时用；之后把新的配对码告诉 AI。

## 更新

1. 下载新版本的压缩包，解压后把内容覆盖到原来的 moe-assist 文件夹（或删掉旧文件夹，在同一位置放新的）。
2. 打开 `chrome://extensions`，在「百模大战 · AI 辅助」卡片上点 **重新加载**（圆形箭头）。
3. 刷新游戏页面。

也可以直接 `git clone` 本仓库，加载其中的 moe-assist 文件夹；以后 `git pull` 再点「重新加载」即可更新。

## 卸载

在 `chrome://extensions` 里点插件卡片上的 **移除**，再删掉 moe-assist 文件夹。想把 moe-mcp 也去掉：Claude Code 里运行 `claude mcp remove moe`（其他工具删掉对应的配置），配对数据在 `~/.moe-mcp`，可以一并删除。

## 常见问题

- **对局里看不到「AI 辅助」按钮**：确认插件已启用，然后刷新游戏页面；匹配对局本来就没有这个按钮；群主关掉了的群聊里按钮是灰的。
- **点了按钮提示「AI 辅助还没准备好」**：moe-mcp 没连上或还没配对，按提示操作，或看插件弹窗。如果插件弹窗里写着「已让给另一个 Chrome 用户」（工具栏图标上有「让」字），这一下已经把连接换到了这边，关掉提示再点一次即可；详见下一条。
- **插件装在两个 Chrome 用户（或两个浏览器）里**：moe-mcp 同一时间只连一个插件。
  - 0.1.0 会两边互相顶掉：弹窗在「未连接本地程序」和已连接之间来回跳，AI 一直报 `The browser extension disconnected.`。两边都更新到 0.1.1 就好了；只更新一边时，还是 0.1.0 的那边会一直占着连接。
  - 0.1.1 起，连接留在正在用的那边。另一边要连之前先问一下 moe-mcp，发现有人在用就让出来，不再去抢（只是打开弹窗看一眼，或者打开游戏页面，也不会抢）：它的弹窗显示「已让给另一个 Chrome 用户」，工具栏图标上有个「让」字。
  - 想换到让出的那边：在那边的弹窗里点「改用这里」，或者直接在那边的对局里点「AI 辅助」或「AI 提示」——第一次会提示「AI 辅助还没准备好」，这时连接已经换过来了，再点一次就行。正在用的那边把游戏页面都关掉后，让出的那边（开着游戏页面或弹窗时）也会在 15 秒内自动接上。moe-mcp 退出后，让出的那边回到「未连接本地程序」。
  - 点了「改用这里」又马上变回「已让给另一个 Chrome 用户」，弹窗还提示「另一边的插件可能还是旧版（0.1.0）」：那边还是 0.1.0，会马上把连接抢回去，把它也更新到 0.1.1。
- **Chrome 提示关于开发者模式插件的警告**：这是 Chrome 对所有非应用商店插件的提醒，选择保留即可。公司或学校管理的浏览器可能禁止开发者模式，那就只能等应用商店版。
- **能在手机上用吗**：不能，只支持电脑上的 Chrome 和 Edge（116 及以上）。
- **安全吗**：moe-mcp 只监听 127.0.0.1、只接受本插件；插件只转发你开启了 AI 辅助的那一局里你自己看得到的信息，不读取昵称、存档 ID、登录状态和浏览记录。详见 [隐私说明](https://moe.instayou.cn/privacy/ai-assist.html)。

## 本仓库

- `moe-assist/`：插件本身（和 Release 里压缩包的内容相同），未压缩的 JavaScript，可以直接阅读。
- 每个版本的 Release 附有压缩包和它的 SHA-256；改动见 [CHANGELOG.md](CHANGELOG.md)。

## English

A Chrome / Edge extension that lets your own AI (Claude Code, Codex, Cursor or any MCP client) play — or give hints in — the match you have open in the web card game 百模大战 · Mixture of Moe (https://moe.instayou.cn). It only relays: game page ⇄ extension ⇄ the local program [moe-mcp](https://www.npmjs.com/package/moe-mcp) on 127.0.0.1 ⇄ your AI tool.

Install (until it is on the Chrome Web Store): download `moe-assist-<version>.zip` from [Releases](https://github.com/ly0/moe-assist/releases/latest), unzip it to a folder you will keep, open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked** and select the `moe-assist` folder (Edge: `edge://extensions`, **Developer mode**, **Load unpacked**). Reload the game page. Then add moe-mcp to your AI tool (Claude Code: `claude mcp add --scope user moe -- npx -y moe-mcp`, then `/mcp__moe__play`), tell it the 4-digit pairing code from the extension popup, and press 「AI 辅助」 or 「AI 提示」 in a match. To update, unzip the new version over the same folder and press **Reload** on the extension's card. Installed in two Chrome profiles (or two browsers) on one computer: moe-mcp takes one extension at a time. Since 0.1.1 the link stays with the one using it: the other asks moe-mcp first and steps aside without kicking it (its popup says 「已让给另一个 Chrome 用户」, its toolbar icon shows 「让」). To switch, press 「改用这里」 in that popup, or 「AI 辅助」 / 「AI 提示」 in a match there (the first press shows the not-ready note and moves the link; press again); it also takes the link by itself once the other side closes its game tabs. 0.1.0 installs kept kicking each other off, and a 0.1.0 install grabs the link straight back (the popup then says so): update both. Privacy: https://moe.instayou.cn/privacy/ai-assist.html
