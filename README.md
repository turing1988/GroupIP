# <img src="icon.png" width="48" height="48" alt="" align="center"> GroupIP

按策略组查看入口与落地 IP、位置、属性、运营商和落地风险分，支持 IPv4 / IPv6。

**[一键安装到 Surge](surge:///install-module?url=https%3A%2F%2Fraw.githubusercontent.com%2Fturing1988%2FGroupIP%2Fmain%2FGroupIP.sgmodule)** · [模块地址](https://raw.githubusercontent.com/turing1988/GroupIP/main/GroupIP.sgmodule)

![面板预览（模拟数据）](preview.png?v=2.22.8)

风险分越低越好。🟢 0–19 · 🟡 20–39 · 🟠 40–69 · 🔴 70–99  
`?` 未评分 · `-` 超时 · `Q` 备用评分 · 直连表示出入口 IP 相同。

默认点按刷新，8 组并发。后台检测可设 `refresh=15`（分钟，最短 2，0 关闭，Surge iOS 5.11+）。其他参数见[模块说明](GroupIP.sgmodule)。

不读取订阅，不切换节点。结果缓存在本地，公网 IP 按需发往 IPPure、IPQuery、ipaddress.you 和 ipwho.is。

入口识别参考 [许舟的 IPInfo 脚本](https://github.com/zhiaon/Modules/blob/main/surge_scripts/ipinfo-panel.js)。
