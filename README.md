# GroupIP

Surge 策略组面板，按策略组配置顺序显示入口和落地 IP、位置（国家·城市）、属性及运营商名称（网络）。

## 在 iPhone 上安装

**[一键安装 GroupIP 到 Surge](surge:///install-module?url=https%3A%2F%2Fraw.githubusercontent.com%2Fturing1988%2FGroupIP%2Fmain%2FGroupIP.sgmodule)**

若按钮无响应，复制下面的链接到 Safari 地址栏打开。

```text
surge:///install-module?url=https%3A%2F%2Fraw.githubusercontent.com%2Fturing1988%2FGroupIP%2Fmain%2FGroupIP.sgmodule
```

也可在 Surge 中通过 [模块地址](https://raw.githubusercontent.com/turing1988/GroupIP/main/GroupIP.sgmodule) 安装。升级时请同时更新模块和脚本。

## 面板

按本地 `[Proxy Group]` 组名顺序显示，未列出的组按 Surge 返回顺序追加。支持 IPv4 和 IPv6。

首行显示风险分和“策略组·节点名”。评分优先使用 IPPure。IPv6 缺分时用 IPQuery 风险分并标注 ·Q。两者评分标准不同，分数越低表示风险越低。

🟢 0–19　🟡 20–39　🟠 40–69　🔴 70–100　⚪ 未评分

入口参考 [许舟的 IPInfo 脚本](https://github.com/zhiaon/Modules/blob/main/surge_scripts/ipinfo-panel.js)，只读取本轮活动连接和最近请求的远端地址。未匹配时显示“未取得”。落地是该组访问 IPPure 时的出口。入口与落地 IP 相同时只显示落地信息，标为“直连”。这个标签仅表示地址相同，不能证明流量绕过了代理。

![面板预览（模拟数据）](preview.png)

## 设置与隐私

GroupIP 不请求订阅地址，不查 DNS 缓存，不切换节点。直连检测会向 IPPure 暴露公网 IP。

- `v6=1` 优先向 [IPQuery](https://ipquery.io/developers/api/) 查询公网 IPv6 的属性、运营商、城市和备用风险分。入口和落地共用同一地址时只查一次。
- `entry=1` 查询入口属性。缺失时用 ipaddress.you 补查入口和启用 IPv6 查询的落地属性。
- `isp=1` 允许补查运营商。缺少城市或运营商时使用 ipwho.is。

三项默认开启，设为 `0` 关闭对应功能。单次外部请求超时 8 秒。归属信息最多缓存 6 小时，备用风险分缓存 15 分钟。
