# <img src="icon.png" width="48" height="48" alt="" align="center"> GroupIP

按策略组查看入口与落地 IP、位置、运营商、网络属性和风险分。支持 IPv4 / IPv6。

**[一键安装到 Surge](surge:///install-module?url=https%3A%2F%2Fraw.githubusercontent.com%2Fturing1988%2FGroupIP%2Fmain%2FGroupIP.sgmodule)** · [模块地址](https://raw.githubusercontent.com/turing1988/GroupIP/main/GroupIP.sgmodule)

![GroupIP v2.22.5 面板预览（模拟数据）](preview.png?v=2.22.5)

## 盾牌配色

风险分越低越好。盾牌跟随最高风险分，灰色表示全部未评分。

![盾牌配色模拟图，上排浅色、下排深色](shield-colors.png)

`?` 未评分 · `-` 超时 · `Q` 备用评分。“直连”仅表示入口与落地 IP 相同。

## 设置

- `refresh=0` 默认手动。设为 `15` 每 15 分钟检测，最短 2 分钟（Surge iOS 5.11+）。锁屏可能漏跑，`wake=true` 可请求唤醒。
- `parallel=8` 并发 1–16 组。`entry` 入口属性、`isp` 运营商、`v6` IPv6 优先查询，设 `0` 关闭。

不请求订阅地址，不切换节点。结果本地缓存，公网 IP 按需提交至 IPPure、IPQuery、ipaddress.you 和 ipwho.is。

入口识别参考 [许舟的 IPInfo 脚本](https://github.com/zhiaon/Modules/blob/main/surge_scripts/ipinfo-panel.js)。
