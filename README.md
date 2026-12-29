# Session direct delete / 会话直接删除

A small DeepSeek Harness plugin that adds **direct session deletion** to the left **Workspaces** sidebar. It deletes a session's local record and search index instead of archiving it.

给 DeepSeek Harness 左侧「工作区」会话列表增加**直接删除**能力的插件：删除本机会话记录与搜索索引，不走归档。

## Features / 功能

- Hover a session row to reveal a trash button beside **Archive** and **Pin**. / 鼠标悬停会话行，在「归档」「置顶」旁出现垃圾桶按钮。
- **Delete session** is also available in the session `…` actions menu (for touch and hoverless devices). / 会话 `…` 操作菜单里也有「删除会话」，方便触屏或无悬停设备。
- A confirmation dialog explains that deletion is local and permanent. / 点击后弹出确认框，说明这是本机永久删除。
- Running sessions are refused with a message to stop them first. / 正在运行的会话会被拒绝，并提示先停下来。
- No network requests, no telemetry, no credentials. / 不发起网络请求，不收集遥测，不读取凭据。

## How it deletes / 删除行为

Confirming first calls DSH's official `workspaceRegistry.deleteSession` API: it stops live work, removes the stored history of the session and its subagent/side-conversation descendants, and drops them from workspace accounts plus the archive and pin sets. If the session is still loaded in the current Host, its live Agent holds the write handle and the official API refuses; the plugin then falls back to removing the stored files and clearing workspace/archive/pin references for that session and its subagent/side descendants, and hides the removed ids from list/search for the rest of this Host process. Projection-cache entries for removed ids are cleaned in both paths. It does **not** remove the workspace folder or files the session created.

确认后先调用 DSH 官方的 `workspaceRegistry.deleteSession` 接口：停止仍在进行的工作，删除该会话及其子代理/侧会话的存储记录，并从工作区归属、归档集合和置顶集合中移除。如果该会话仍加载在当前 Host 里，存活的 Agent 占用写句柄会让官方接口拒绝；此时插件会回退为删除存储文件、清理该会话及其子代理/侧会话的工作区/归档/置顶引用，并在当前 Host 进程内把它们从列表和搜索中隐藏。两条路径都会清理被删会话 ID 的投影缓存。**不会**删除工作区文件夹或会话中创建的文件。

Deletion is permanent and cannot be undone. / 删除不可恢复。

## Install / 安装

From the DSH plugin market, search **Session direct delete** and install.

Or install the GitHub Release tarball directly:

```sh
dsh plugin --profile desktop add https://github.com/miaodz/m-session-delete/releases/latest/download/m-session-delete.tgz
```

Development install from source: `dsh plugin --profile desktop add github:miaodz/m-session-delete`.

在 DSH 插件市场搜索 **会话直接删除** 安装，或执行上面的 Release 压缩包安装命令（Web profile 把 `desktop` 换成 `web`）。

This release targets DeepSeek Harness `0.4.0-rc.1` and the `0.4.x` line (`engines.dsh: ^0.4.0-rc.1`). / 本版本面向 DeepSeek Harness `0.4.0-rc.1` 及 `0.4.x`。

## Usage / 使用

1. Hover a session row in **Workspaces**, or open its `…` menu. / 悬停「工作区」中的会话行，或打开它的 `…` 菜单。
2. Click the trash button or **Delete session**. / 点击垃圾桶按钮或「删除会话」。
3. Confirm in the dialog. / 在确认框里确认。

To stop the plugin without uninstalling it, disable it in **Plugins**. / 想停用但保留安装，可在「插件」页关闭它。

## Uninstall / 卸载

Use the plugin market or:

```sh
dsh plugin --profile desktop remove m-session-delete
```

The buttons and menu item disappear. Sessions already deleted stay deleted. / 按钮和菜单项会移除；已删除的会话不会恢复。

## Compatibility and scope / 兼容与范围

- DSH `0.4.0-rc.1` (tested on the Desktop profile). / 已在 Desktop profile 的 `0.4.0-rc.1` 上验证。
- Uses the official `sidebar.workspaces.session.row.action`, `sidebar.workspaces.session.menu.item`, and `shell.overlay` slots plus a local `connection.fetch` route. / 使用官方槽位与本地路由，不修改 DSH 安装包或其他插件源码。
- Does not require project/task plugins. / 不依赖「项目」等插件。
- Source: <https://github.com/miaodz/m-session-delete>. / 源码仓库：<https://github.com/miaodz/m-session-delete>。

## Development / 开发

Plain ESM, no build step. / 纯 ESM，无需构建。

- `index.js` — Host plugin: registers `POST /api/m-session-delete/delete`. / Host 端删除接口。
- `client.js` — Client plugin: sidebar row button, session-menu item, and dialog. / 侧栏按钮、菜单项与弹窗。
- `cordis.patch.yml` — Bundle patch inserting the plugin row. / 组合包 patch。
- `locale/*.json` — Plugin market metadata. / 市场元数据。

## License / 许可证

MIT
