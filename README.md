# GroupIP

Surge 面板，按策略组配置顺序显示当前节点的入口与落地 IP、国家·城市、网络属性、运营商和落地风险分。支持 IPv4 和 IPv6。

**[一键安装到 Surge](surge:///install-module?url=https%3A%2F%2Fraw.githubusercontent.com%2Fturing1988%2FGroupIP%2Fmain%2FGroupIP.sgmodule)** · [模块地址](https://raw.githubusercontent.com/turing1988/GroupIP/main/GroupIP.sgmodule)

若一键安装无响应，请在 Surge 中通过模块地址安装。

**面板预览 · v2.19.2**（模拟数据）

![GroupIP v2.19.2 面板预览](preview.png?v=2.19.2)

首行按颜色统计纯净度，只显示数量大于 0 的档位。每个取得落地 IP 的策略组计一次，同一节点跨组分别计数。已取得 IP 但未评分的节点用 `⚪ ？` 标记，计入白色档。

风险分越低越好。默认使用 IPPure，`·Q` 表示 IPv6 备用评分来自 IPQuery，评分标准不同。

🟢 0–19　🟡 20–39　🟠 40–69　🔴 70–100　⚪ 未评分

未取得入口 IP 时只显示落地信息。落地超时显示 `⚪ -` 和 `落地: 超时`，不计入统计。“直连”仅表示入口与落地 IP 相同，无法据此判断是否经过代理。

## 设置与隐私

入口属性 `entry`、运营商补查 `isp`、IPv6 优先查询 `v6` 默认开启，设为 `0` 可分别关闭。

模块不访问订阅地址，不切换节点。检测时会访问 IPPure，并按需向 IPQuery、ipaddress.you 和 ipwho.is 提交公网 IP。

入口识别参考 [许舟的 IPInfo 脚本](https://github.com/zhiaon/Modules/blob/main/surge_scripts/ipinfo-panel.js)。
