# GroupIP

Surge 策略组面板，按 IPPure 风险分从低到高显示入口和落地 IP、位置、运营商和落地 IP 属性。未评分的组排在最后。面板不会修改策略选择。

## 在 iPhone 上安装

**[一键安装 GroupIP 到 Surge](surge:///install-module?url=https%3A%2F%2Fraw.githubusercontent.com%2Fturing1988%2FGroupIP%2Fmain%2FGroupIP.sgmodule)**

GitHub 网页会过滤自定义协议链接。在 iPhone 上，复制下方完整链接，粘贴到 Safari 地址栏并前往，在 Surge 中确认安装。

```text
surge:///install-module?url=https%3A%2F%2Fraw.githubusercontent.com%2Fturing1988%2FGroupIP%2Fmain%2FGroupIP.sgmodule
```

**手动安装**

也可以在 Surge 的模块列表中通过 URL 添加以下地址。

```text
https://raw.githubusercontent.com/turing1988/GroupIP/main/GroupIP.sgmodule
```

如果曾安装本地版，请先禁用旧模块。安装后启用 GroupIP，进入策略页刷新。

脚本从本仓库 main 分支加载，更新间隔设为 24 小时。进入策略页时，距离上次刷新满 15 分钟会自动检测，也可手动刷新。

![面板模拟数据](preview.png)

## 读懂结果

- 🟢 低于 20　🟡 20 至不足 40　🟠 40 至不足 70　🔴 70 至 100　⚪ 未评分。纯净度按风险分分档，风险分越低越好。只有非住宅标记时显示“非住宅（机房等）”，无法据此确认机房归属。
- 入口优先使用可匹配的代理连接地址。[配] 表示配置地址，[候选] 表示首个 DNS 候选。部分订阅节点可能无法取得入口。
- 落地是该策略组访问 IPPure 时的实际出口，动态组访问其他服务时可能使用不同节点。每组分入口和落地两段，位置仅显示中文城市名，查不到时显示“城市未知”。策略组和节点名称中的国旗仅在面板中隐藏。
- 位置和运营商由 IP 数据库估算。模拟测试已通过，尚未进行 Surge iOS 真机验证。

## 隐私

脚本本地读取策略、代理配置、最近请求和 DNS 缓存。检测访问 my.ippure.com，直连会暴露直连公网 IP。默认将缺少城市的公网 IP 提交给 ipwho.is 查询中文城市。如需关闭补查，请下载两个文件，把模块脚本路径改为 GroupIP.js 并将脚本中的 onlineCities 改为 false，放入同一配置目录使用。
