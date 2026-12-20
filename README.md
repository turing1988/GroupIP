# <img src="icon.png" width="48" height="48" alt="" align="center"> GroupIP

Surge 面板按策略组顺序显示当前节点的入口与落地 IP、位置、属性、运营商和风险分。支持 IPv4 / IPv6。

**[一键安装到 Surge](surge:///install-module?url=https%3A%2F%2Fraw.githubusercontent.com%2Fturing1988%2FGroupIP%2Fmain%2FGroupIP.sgmodule)** · [模块地址](https://raw.githubusercontent.com/turing1988/GroupIP/main/GroupIP.sgmodule)

![GroupIP v2.22.4 面板预览（模拟数据）](preview.png?v=2.22.4)

## 盾牌配色

上排为浅色模式，下排为深色模式（模拟效果）。

![五种风险等级的盾牌图标，浅色模式在上，深色模式在下（模拟效果）](shield-colors.png)

风险分越低越好。盾牌颜色跟随最高风险分，无评分时为灰色。

🟢 0–19　🟡 20–39　🟠 40–69　🔴 70–99（显示上限）

`?` 未评分 · `-` 超时 · `Q` 备用评分。“直连”仅表示入口与落地 IP 相同。

## 设置与隐私

- 默认手动刷新。设 `refresh=15` 每 15 分钟后台检测（Surge iOS 5.11+），`0` 关闭，最短 2 分钟。
- `wake=false` 默认不唤醒。锁屏可能漏跑，设 `true` 可请求唤醒。建议使用 15、30 或 60 分钟以减少耗电。
- `parallel=8` 并发 1–16 组。入口属性 `entry`、运营商 `isp`、IPv6 优先查询 `v6` 设 `0` 关闭。

不访问订阅或切换节点。结果缓存在本机，公网 IP 按需提交至 IPPure、IPQuery、ipaddress.you 和 ipwho.is。

入口识别参考 [许舟的 IPInfo 脚本](https://github.com/zhiaon/Modules/blob/main/surge_scripts/ipinfo-panel.js)。
