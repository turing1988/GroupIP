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

## 入口识别

参考许舟的 [网络IP信息模块](https://github.com/zhiaon/Modules/blob/main/ipinfo.sgmodule) 和 [配套脚本](https://github.com/zhiaon/Modules/blob/main/surge_scripts/ipinfo-panel.js)。每个策略组单独发起带唯一标记的探测。脚本先查询活动连接，再检查最近请求，只用匹配记录中的 remoteAddress 作为入口。直连显示“直连”，缺少有效记录显示“未取得”。远端地址由 Surge 提供，无法保证在所有代理链路上都代表第一跳。

GroupIP 不读取代理配置、不下载订阅、不查询 DNS 缓存或公共 DNS。旧版 subscription 和 dns 参数不再生效。更新时请同时刷新脚本和模块。Surge 自身的订阅更新设置保持不变。

## 读懂结果

- 🟢 低于 20　🟡 20 至不足 40　🟠 40 至不足 70　🔴 70 至 100　⚪ 未评分。纯净度按风险分分档，风险分越低越好。只有非住宅标记时显示“非住宅”，无法据此确认机房归属。
- 落地是该策略组访问 IPPure 时的实际出口，动态组访问其他服务时可能使用不同节点。首行显示颜色、风险分（0–100）、组名和节点名。长名称保留首尾，标签按两个汉字宽度左对齐，ISP 右侧补半个字宽，使用普通字体，标签和值之间用英文半角冒号加一个空格分隔，实际宽度随系统字体略有差异。入口和落地仅显示 ISP 运营商名称，缺失时显示“未获取”。组间留一行。入口和落地均按 IP、位置、属性、ISP 排列。入口独立查询，即使与落地 IP 相同也不复制落地属性。入口查询不会改变首行的落地风险分。入口和落地之间空一行，位置仅显示中文城市名，查不到时显示“城市未知”。策略组和节点名称中的国旗仅在面板中隐藏。
- 位置和运营商由 IP 数据库估算。模拟测试已通过，尚未进行 Surge iOS 真机验证。

## 入口属性

默认开启 `entry=1`。脚本只查询面板选中的公网入口地址，先请求 [Cotoax](https://ip.cotoax.com/docs)，未取得有效类型或超出请求额度时尝试 [ipaddress.you](https://ipaddress.you/api)。两者都可能获知查询的入口 IP 和发起请求的公网 IP。设置 `entry=0` 可关闭这两项查询。

- 按数据库标签显示住宅、住宅代理、机房、移动网络、VPN、代理或 Tor。住宅标签属于数据库估计，不能证明是家庭独享宽带。入口不推断原生或广播。
- 同一轮相同入口仅检测一次，成功结果按 IP 本地缓存 6 小时，最多保留 256 条。缓存不包含节点名、密码或订阅链接。
- 非公网地址不发送。若查询未确认、限流或来不及检测，面板显示对应状态，下次刷新再试。

## 隐私

脚本在本地读取策略组、活动连接和最近请求。检测访问 my.ippure.com，直连会暴露直连公网 IP。默认将缺少城市或 ISP 的公网 IP 提交给 [ipwho.is](https://ipwhois.io/documentation)，一次查询城市和运营商，成功结果在本地缓存 6 小时。更新模块后默认启用 isp=1。设为 isp=0 可关闭仅为补查运营商发起的请求，已有城市查询仍会利用返回的运营商信息。如需关闭补查，请下载两个文件，把模块脚本路径改为 GroupIP.js 并将脚本中的 onlineCities 改为 false，放入同一配置目录使用。
