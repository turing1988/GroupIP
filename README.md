# <img src="icon.png" width="48" height="48" alt="" align="center"> GroupIP

Surge 面板，按策略组配置顺序显示当前节点的入口与落地 IP、国家·城市、网络属性、运营商和落地风险分。支持 IPv4 和 IPv6。

**[一键安装到 Surge](surge:///install-module?url=https%3A%2F%2Fraw.githubusercontent.com%2Fturing1988%2FGroupIP%2Fmain%2FGroupIP.sgmodule)** · [模块地址](https://raw.githubusercontent.com/turing1988/GroupIP/main/GroupIP.sgmodule)

若一键安装无响应，请在 Surge 中通过模块地址安装。

**面板预览 · v2.20.1**（模拟数据）

![GroupIP v2.20.1 面板预览](preview.png?v=2.20.1)

首行按策略组统计，只显示非零项。评分使用半角数字，分数越低风险越低。

🟢 0–19　🟡 20–39　🟠 40–69　🔴 70–100

`⚪ ?` 表示已取得落地 IP 但评分未知，`⚪ -` 表示落地超时，两项分开统计。默认使用 IPPure 评分，节点名后的 `·Q` 表示采用 IPQuery 的 IPv6 备用评分。

未取得入口 IP 时只显示落地信息。“直连”仅表示入口与落地 IP 相同，无法据此判断是否经过代理。

## 设置与隐私

入口属性 `entry`、运营商补查 `isp`、IPv6 优先查询 `v6` 默认开启，设为 `0` 可分别关闭。

模块不访问订阅地址，不切换节点。检测时会访问 IPPure，并按需向 IPQuery、ipaddress.you 和 ipwho.is 提交公网 IP。

入口识别参考 [许舟的 IPInfo 脚本](https://github.com/zhiaon/Modules/blob/main/surge_scripts/ipinfo-panel.js)。
