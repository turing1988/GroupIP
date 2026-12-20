# <img src="icon.png" width="48" height="48" alt="" align="center"> GroupIP

按策略组显示入口与落地 IP、位置、属性、运营商及风险分。支持 IPv4 / IPv6。

**[一键安装到 Surge](surge:///install-module?url=https%3A%2F%2Fraw.githubusercontent.com%2Fturing1988%2FGroupIP%2Fmain%2FGroupIP.sgmodule)** · [模块地址](https://raw.githubusercontent.com/turing1988/GroupIP/main/GroupIP.sgmodule)

![GroupIP v2.22.6 面板预览（模拟数据）](preview.png?v=2.22.6)

## 盾牌配色

分数越低越好，盾牌显示最高风险等级。

![盾牌配色（上浅下深）](shield-colors.png)

`?` 未评分 · `-` 超时 · `Q` 备用评分 · “直连”仅表示出入口 IP 相同。

<details>
<summary>可选设置 · 默认手动刷新，8 组并发</summary>

- `refresh=0` 关闭定时检测。设为分钟数，最短 2 分钟（Surge iOS 5.11+）。`wake=true` 请求锁屏唤醒。
- `parallel` 控制并发数（1–16）。`entry` 入口属性、`isp` 运营商补查、`v6` IPv6 优先查询均可设为 `0` 关闭。

</details>

不访问订阅，不切换节点。结果本地缓存，公网 IP 按需提交至 IPPure、IPQuery、ipaddress.you 和 ipwho.is。

入口识别参考 [许舟的 IPInfo 脚本](https://github.com/zhiaon/Modules/blob/main/surge_scripts/ipinfo-panel.js)。
