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

## 外部订阅入口识别

从旧版升级时请在 Surge 更新模块和脚本。若只更新脚本，旧模块没有传入新版参数，订阅补查和公共 DNS 补查均不会启动。

1. 参考许舟的 [网络IP信息模块](https://github.com/zhiaon/Modules/blob/main/ipinfo.sgmodule) 和 [配套脚本](https://github.com/zhiaon/Modules/blob/main/surge_scripts/ipinfo-panel.js)，探测时读取活动连接，完成后再查最近请求，按本轮唯一标记匹配 URL 或 url。优先使用代理专用地址字段。没有专用字段时，使用匹配请求的 remoteAddress 估计入口，排除直连、常见虚拟地址及与已知地址冲突的结果。无法独立验证时，远端地址可能是探测服务地址。使用 [Surge 外部节点列表](https://manual.nssurge.com/tools/http-api.html) 匹配组名和节点名，兼容手选嵌套、节点前缀和 include-other-group。外部节点列表需要 Surge iOS 6.0 或 Mac 6.11 及以上，旧版会尝试配置匹配。
2. 模块参数 `subscription=1` 默认开启。取不到地址时，按需重新请求当前配置里对应的 HTTPS policy-path，支持 Surge 节点列表和含 [Proxy] 的配置。每轮相同地址最多请求一次，不跟随跳转，不保存订阅内容。额外下载可能计入服务商的访问频率，URL 可能出现在 Surge 请求记录中。设为 0 可关闭。
3. 节点使用域名时优先查询 Surge DNS 缓存。若显示“域名无可用缓存”，可将模块参数 `dns` 从 0 改为 1，允许将节点域名发给 Google DNS 查询 A 和 AAAA 记录。解析结果仅作候选，可能与实际连接不同。
4. 自动组没有返回实际节点时不猜测。若订阅被隐藏、仅存本地、需要跳转或存在无法区分的同名节点，入口仍可能缺失。可查看脚本日志里的 [GroupIP 2.11] 汇总，不要公开订阅链接或请求详情。

## 读懂结果

- 🟢 低于 20　🟡 20 至不足 40　🟠 40 至不足 70　🔴 70 至 100　⚪ 未评分。纯净度按风险分分档，风险分越低越好。只有非住宅标记时显示“非住宅”，无法据此确认机房归属。
- 入口优先使用可匹配的代理连接地址。[推] 表示由本轮请求远端地址推断，[配] 表示配置地址，[候选] 表示首个 DNS 候选。部分订阅节点可能无法取得入口。
- 落地是该策略组访问 IPPure 时的实际出口，动态组访问其他服务时可能使用不同节点。首行显示颜色、风险分（0–100）、组名和节点名。长名称保留首尾，标签按两个汉字宽度左对齐，使用普通字体，标签和值之间用英文半角冒号加一个空格分隔，实际宽度随系统字体略有差异。入口和落地仅显示 ISP 运营商名称，缺失时显示“未获取”。组间留一行。入口和落地均按 IP、位置、属性、ISP 排列。入口独立查询，即使与落地 IP 相同也不复制落地属性。入口查询不会改变首行的落地风险分。入口和落地之间空一行，位置仅显示中文城市名，查不到时显示“城市未知”。策略组和节点名称中的国旗仅在面板中隐藏。
- 位置和运营商由 IP 数据库估算。模拟测试已通过，尚未进行 Surge iOS 真机验证。

## 入口属性

默认开启 `entry=1`。脚本只查询面板选中的公网入口地址，先请求 [Cotoax](https://ip.cotoax.com/docs)，未取得有效类型或超出请求额度时尝试 [ipaddress.you](https://ipaddress.you/api)。两者都可能获知查询的入口 IP 和发起请求的公网 IP。设置 `entry=0` 可关闭这两项查询。

- 按数据库标签显示住宅、住宅代理、机房、移动网络、VPN、代理或 Tor。住宅标签属于数据库估计，不能证明是家庭独享宽带。入口不推断原生或广播。
- 同一轮相同入口仅检测一次，成功结果按 IP 本地缓存 6 小时，最多保留 256 条。缓存不包含节点名、密码或订阅链接。
- 非公网地址不发送。若查询未确认、限流或来不及检测，面板显示对应状态，下次刷新再试。标有 [候选] 的属性仅代表该 DNS 候选地址。

## 隐私

脚本本地读取策略、代理配置、最近请求和 DNS 缓存。检测访问 my.ippure.com，直连会暴露直连公网 IP。默认将缺少城市或 ISP 的公网 IP 提交给 [ipwho.is](https://ipwhois.io/documentation)，一次查询城市和运营商，成功结果在本地缓存 6 小时。更新模块后默认启用 isp=1。设为 isp=0 可关闭仅为补查运营商发起的请求，已有城市查询仍会利用返回的运营商信息。如需关闭补查，请下载两个文件，把模块脚本路径改为 GroupIP.js 并将脚本中的 onlineCities 改为 false，放入同一配置目录使用。
