# <img src="icon.png" width="48" height="48" alt="" align="center"> GroupIP

Surge 策略组面板，按配置顺序显示当前节点的入口与落地 IP、位置、属性、运营商和风险分。支持 IPv4 / IPv6。

**[一键安装到 Surge](surge:///install-module?url=https%3A%2F%2Fraw.githubusercontent.com%2Fturing1988%2FGroupIP%2Fmain%2FGroupIP.sgmodule)** · [模块地址](https://raw.githubusercontent.com/turing1988/GroupIP/main/GroupIP.sgmodule)

![GroupIP v2.21.0 面板预览（模拟数据）](preview.png?v=2.21.0)

风险分越低越好。🟢 0–19　🟡 20–39　🟠 40–69　🔴 70–100

`⚪ ?` 评分未知，`⚪ -` 落地超时，`·Q` 使用 IPQuery 备用评分。“直连”仅表示入口与落地 IP 相同。

**刷新**　`refresh=0` 默认手动。设为整数分钟（至少 2，如 `15`）后，iOS 在进入策略页时检查，间隔到期才检测，无后台定时任务。

**并发**　`parallel` 默认 8 组（1–16）。入口属性 `entry`、运营商补查 `isp`、IPv6 优先查询 `v6` 默认开启，设为 `0` 关闭。

**隐私**　本地保留最近一次面板结果。不访问订阅地址，不切换节点。检测通过 IPPure 获取出口，按需向 IPQuery、ipaddress.you 和 ipwho.is 提交公网 IP。

入口识别参考 [许舟的 IPInfo 脚本](https://github.com/zhiaon/Modules/blob/main/surge_scripts/ipinfo-panel.js)。
