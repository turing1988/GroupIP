# GroupIP

Surge 策略组面板，按策略组配置顺序显示入口和落地 IP、城市、属性及运营商名称（网络）。

## 在 iPhone 上安装

**[一键安装 GroupIP 到 Surge](surge:///install-module?url=https%3A%2F%2Fraw.githubusercontent.com%2Fturing1988%2FGroupIP%2Fmain%2FGroupIP.sgmodule)**

若按钮无响应，复制下面的链接到 Safari 地址栏打开。

```text
surge:///install-module?url=https%3A%2F%2Fraw.githubusercontent.com%2Fturing1988%2FGroupIP%2Fmain%2FGroupIP.sgmodule
```

也可在 Surge 中通过 [模块地址](https://raw.githubusercontent.com/turing1988/GroupIP/main/GroupIP.sgmodule) 安装。升级时请同时更新模块和脚本。

## 面板

按本地 `[Proxy Group]` 组名顺序显示，未列出的组按 Surge 返回顺序追加。支持 IPv4 和 IPv6。

首行是 IPPure 风险分，越低越好。🟢 0–19　🟡 20–39　🟠 40–69　🔴 70–100　⚪ 未评分

入口参考 [许舟的 IPInfo 脚本](https://github.com/zhiaon/Modules/blob/main/surge_scripts/ipinfo-panel.js)，只读取本轮活动连接和最近请求的远端地址。未匹配时显示“未取得”。落地是该组访问 IPPure 时的出口。

![面板预览（模拟数据）](preview.png)

## 设置与隐私

GroupIP 不请求订阅地址，不查 DNS 缓存，不切换节点。直连检测会向 IPPure 暴露公网 IP。

- `entry=1` 向 Cotoax 或 ipaddress.you 查询公网入口属性。
- `isp=1` 向 ipwho.is 补查公网 IP 的运营商。
- `v6=1` 公网 IPv6 落地属性缺失时也用入口属性服务补查。仍缺属性或运营商时，将对应 IPv6 提交给 [IPQuery](https://ipquery.io/developers/api/)，分别受 `entry` 和 `isp` 开关控制。

三项默认开启，设为 `0` 可分别关闭。缺少城市时仍会请求 ipwho.is。属性和归属信息仅供参考，成功结果在本地缓存 6 小时。
