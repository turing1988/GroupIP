# <img src="icon.png" width="48" height="48" alt="" align="center"> GroupIP

Surge 策略组面板，按配置顺序显示当前节点的入口与落地 IP、位置、属性、运营商和风险分。支持 IPv4 / IPv6。

**[一键安装到 Surge](surge:///install-module?url=https%3A%2F%2Fraw.githubusercontent.com%2Fturing1988%2FGroupIP%2Fmain%2FGroupIP.sgmodule)** · [模块地址](https://raw.githubusercontent.com/turing1988/GroupIP/main/GroupIP.sgmodule)

![GroupIP v2.22.0 面板预览（模拟数据）](preview.png?v=2.22.0)

风险分越低越好。显示时舍去小数，最高显示 99。🟢 0–19　🟡 20–39　🟠 40–69　🔴 70–99

`⚪ ?` 评分未知，`⚪ -` 落地超时，`·Q` 使用 IPQuery 备用评分。“直连”仅表示入口与落地 IP 相同。

**后台刷新**　默认关闭（`refresh=0`）。设为 `15` 即每 15 分钟通过 Cron 检测，面板读取最新缓存。点按刷新可立即检测。支持整数分钟，最短 2 分钟。

**iOS 唤醒**　`wake=false` 时锁屏休眠可能漏跑。设为 `true` 可请求系统唤醒。建议选 10、15、20、30 或 60 分钟。2、5 分钟及其他自定义间隔可能触发耗电提醒。非预设间隔每分钟检查一次，到期才发起网络检测。需 Surge iOS 5.11+ 支持条件行。

**并发**　`parallel` 默认 8 组（1–16）。入口属性 `entry`、运营商补查 `isp`、IPv6 优先查询 `v6` 默认开启，设为 `0` 关闭。

**隐私**　本地保留最近一次面板结果。不访问订阅地址，不切换节点。检测通过 IPPure 获取出口，按需向 IPQuery、ipaddress.you 和 ipwho.is 提交公网 IP。

入口识别参考 [许舟的 IPInfo 脚本](https://github.com/zhiaon/Modules/blob/main/surge_scripts/ipinfo-panel.js)。
