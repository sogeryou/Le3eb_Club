# Playlink 事项 45 · 390 × 844 实拍

Playwright Chromium，临时 JSON 数据目录和隔离测试账号。改前取自 `a93b77e`，改后取自本次分支。每种语言改前 16 张、改后 71 张，共 261 张。用表内链接查看原图。旧值图在隔离接口响应中注入 PUBG 的无效 Iron 段位，另有读取实际旧 JSON 的回归测试。表单展示每项首个可选值。新增游戏在改前没有对应页面。

| 语言 | 原全部 | 原选择 | 全部游戏 | 选择游戏 | 已添加可编辑 | 旧值提示 |
|---|---|---|---|---|---|---|
| en | [全部](before/en/all.jpg) | [选择](before/en/select.jpg) | [全部](after/en/all.jpg) | [选择](after/en/select.jpg) | [已添加](after/en/added.jpg) | [重选](after/en/legacy.jpg) |
| ar | [全部](before/ar/all.jpg) | [选择](before/ar/select.jpg) | [全部](after/ar/all.jpg) | [选择](after/ar/select.jpg) | [已添加](after/ar/added.jpg) | [重选](after/ar/legacy.jpg) |
| tr | [全部](before/tr/all.jpg) | [选择](before/tr/select.jpg) | [全部](after/tr/all.jpg) | [选择](after/tr/select.jpg) | [已添加](after/tr/added.jpg) | [重选](after/tr/legacy.jpg) |

## 封面对照

原七款逐文件与 `a93b77e` 比对，字节相同。目录与名片均使用下列路径，原七款临时 SVG 已移除。其余 25 款使用本次自制 SVG，按类别使用盾形、圆形、圆角方形和菱形。

| 原有游戏 | 基线与当前资源 | 旧名称或别名 |
|---|---|---|
| PUBG Mobile | [`/game-pubg.jpg`](../../../client/public/game-pubg.jpg) | — |
| EA Sports FC / FC Mobile | [`/game-fc.jpg`](../../../client/public/game-fc.jpg) | EA FC、EA Sports FC、FC Mobile、EA FC 24 / 25 / 26 |
| Free Fire | [`/game-freefire.jpg`](../../../client/public/game-freefire.jpg) | — |
| Valorant | [`/game-valorant.jpg`](../../../client/public/game-valorant.jpg) | Tactical Duo（只读） |
| League of Legends | [`/game-lol.svg`](../../../client/public/game-lol.svg) | League Pro（只读） |
| Call of Duty: Mobile | [`/game-codm.svg`](../../../client/public/game-codm.svg) | — |
| Roblox | [`/game-roblox.svg`](../../../client/public/game-roblox.svg) | — |

三语实拍重点展示 E、F 组的两张原封面 EA FC、Free Fire 与新增游戏。390px 下核对首页预览、全部游戏、选择游戏、编辑、管理、主页及弹窗，图片均成功解码并限制在容器内。申请和社区选择器另由 Playwright 检查全部 32 个图片地址、解码和边界。横图和竖图按原比例居中裁切。

| 语言 | 全部游戏 | 选择游戏 | 主页卡片 |
|---|---|---|---|
| en | [E–F](after/en/all-ef.jpg) | [E–F](after/en/select-ef.jpg) | [主页](after/en/profile.jpg) |
| ar | [E–F](after/ar/all-ef.jpg) | [E–F](after/ar/select-ef.jpg) | [主页](after/ar/profile.jpg) |
| tr | [E–F](after/tr/all-ef.jpg) | [E–F](after/tr/select-ef.jpg) | [主页](after/tr/profile.jpg) |

## 改前七款

| 游戏 | English | العربية · RTL | Türkçe |
|---|---|---|---|
| PUBG Mobile | [编辑](before/en/edit-pubg.jpg) · [名片](before/en/card-pubg.jpg) | [编辑](before/ar/edit-pubg.jpg) · [名片](before/ar/card-pubg.jpg) | [编辑](before/tr/edit-pubg.jpg) · [名片](before/tr/card-pubg.jpg) |
| EA Sports FC / FC Mobile | [编辑](before/en/edit-fc.jpg) · [名片](before/en/card-fc.jpg) | [编辑](before/ar/edit-fc.jpg) · [名片](before/ar/card-fc.jpg) | [编辑](before/tr/edit-fc.jpg) · [名片](before/tr/card-fc.jpg) |
| Free Fire | [编辑](before/en/edit-freefire.jpg) · [名片](before/en/card-freefire.jpg) | [编辑](before/ar/edit-freefire.jpg) · [名片](before/ar/card-freefire.jpg) | [编辑](before/tr/edit-freefire.jpg) · [名片](before/tr/card-freefire.jpg) |
| Valorant | [编辑](before/en/edit-val.jpg) · [名片](before/en/card-val.jpg) | [编辑](before/ar/edit-val.jpg) · [名片](before/ar/card-val.jpg) | [编辑](before/tr/edit-val.jpg) · [名片](before/tr/card-val.jpg) |
| League of Legends | [编辑](before/en/edit-lol.jpg) · [名片](before/en/card-lol.jpg) | [编辑](before/ar/edit-lol.jpg) · [名片](before/ar/card-lol.jpg) | [编辑](before/tr/edit-lol.jpg) · [名片](before/tr/card-lol.jpg) |
| Call of Duty: Mobile | [编辑](before/en/edit-codm.jpg) · [名片](before/en/card-codm.jpg) | [编辑](before/ar/edit-codm.jpg) · [名片](before/ar/card-codm.jpg) | [编辑](before/tr/edit-codm.jpg) · [名片](before/tr/card-codm.jpg) |
| Roblox | [编辑](before/en/edit-roblox.jpg) · [名片](before/en/card-roblox.jpg) | [编辑](before/ar/edit-roblox.jpg) · [名片](before/ar/card-roblox.jpg) | [编辑](before/tr/edit-roblox.jpg) · [名片](before/tr/card-roblox.jpg) |

## 改后 · 竞技射击与 MOBA

| 游戏 | English | العربية · RTL | Türkçe |
|---|---|---|---|
| PUBG Mobile | [编辑](after/en/edit-pubg.jpg) · [名片](after/en/card-pubg.jpg) | [编辑](after/ar/edit-pubg.jpg) · [名片](after/ar/card-pubg.jpg) | [编辑](after/tr/edit-pubg.jpg) · [名片](after/tr/card-pubg.jpg) |
| Free Fire | [编辑](after/en/edit-freefire.jpg) · [名片](after/en/card-freefire.jpg) | [编辑](after/ar/edit-freefire.jpg) · [名片](after/ar/card-freefire.jpg) | [编辑](after/tr/edit-freefire.jpg) · [名片](after/tr/card-freefire.jpg) |
| Valorant | [编辑](after/en/edit-val.jpg) · [名片](after/en/card-val.jpg) | [编辑](after/ar/edit-val.jpg) · [名片](after/ar/card-val.jpg) | [编辑](after/tr/edit-val.jpg) · [名片](after/tr/card-val.jpg) |
| League of Legends | [编辑](after/en/edit-lol.jpg) · [名片](after/en/card-lol.jpg) | [编辑](after/ar/edit-lol.jpg) · [名片](after/ar/card-lol.jpg) | [编辑](after/tr/edit-lol.jpg) · [名片](after/tr/card-lol.jpg) |
| Call of Duty: Mobile | [编辑](after/en/edit-codm.jpg) · [名片](after/en/card-codm.jpg) | [编辑](after/ar/edit-codm.jpg) · [名片](after/ar/card-codm.jpg) | [编辑](after/tr/edit-codm.jpg) · [名片](after/tr/card-codm.jpg) |
| Call of Duty: Warzone | [编辑](after/en/edit-warzone.jpg) · [名片](after/en/card-warzone.jpg) | [编辑](after/ar/edit-warzone.jpg) · [名片](after/ar/card-warzone.jpg) | [编辑](after/tr/edit-warzone.jpg) · [名片](after/tr/card-warzone.jpg) |
| Dota 2 | [编辑](after/en/edit-dota2.jpg) · [名片](after/en/card-dota2.jpg) | [编辑](after/ar/edit-dota2.jpg) · [名片](after/ar/card-dota2.jpg) | [编辑](after/tr/edit-dota2.jpg) · [名片](after/tr/card-dota2.jpg) |
| Counter-Strike 2 | [编辑](after/en/edit-cs2.jpg) · [名片](after/en/card-cs2.jpg) | [编辑](after/ar/edit-cs2.jpg) · [名片](after/ar/card-cs2.jpg) | [编辑](after/tr/edit-cs2.jpg) · [名片](after/tr/card-cs2.jpg) |
| Mobile Legends: Bang Bang | [编辑](after/en/edit-mlbb.jpg) · [名片](after/en/card-mlbb.jpg) | [编辑](after/ar/edit-mlbb.jpg) · [名片](after/ar/card-mlbb.jpg) | [编辑](after/tr/edit-mlbb.jpg) · [名片](after/tr/card-mlbb.jpg) |
| Honor of Kings | [编辑](after/en/edit-hok.jpg) · [名片](after/en/card-hok.jpg) | [编辑](after/ar/edit-hok.jpg) · [名片](after/ar/card-hok.jpg) | [编辑](after/tr/edit-hok.jpg) · [名片](after/tr/card-hok.jpg) |
| Apex Legends | [编辑](after/en/edit-apex.jpg) · [名片](after/en/card-apex.jpg) | [编辑](after/ar/edit-apex.jpg) · [名片](after/ar/card-apex.jpg) | [编辑](after/tr/edit-apex.jpg) · [名片](after/tr/card-apex.jpg) |
| Fortnite | [编辑](after/en/edit-fortnite.jpg) · [名片](after/en/card-fortnite.jpg) | [编辑](after/ar/edit-fortnite.jpg) · [名片](after/ar/card-fortnite.jpg) | [编辑](after/tr/edit-fortnite.jpg) · [名片](after/tr/card-fortnite.jpg) |
| Overwatch 2 | [编辑](after/en/edit-ow2.jpg) · [名片](after/en/card-ow2.jpg) | [编辑](after/ar/edit-ow2.jpg) · [名片](after/ar/card-ow2.jpg) | [编辑](after/tr/edit-ow2.jpg) · [名片](after/tr/card-ow2.jpg) |
| Rainbow Six Siege | [编辑](after/en/edit-r6.jpg) · [名片](after/en/card-r6.jpg) | [编辑](after/ar/edit-r6.jpg) · [名片](after/ar/card-r6.jpg) | [编辑](after/tr/edit-r6.jpg) · [名片](after/tr/card-r6.jpg) |
| Marvel Rivals | [编辑](after/en/edit-rivals.jpg) · [名片](after/en/card-rivals.jpg) | [编辑](after/ar/edit-rivals.jpg) · [名片](after/ar/card-rivals.jpg) | [编辑](after/tr/edit-rivals.jpg) · [名片](after/tr/card-rivals.jpg) |
| Delta Force | [编辑](after/en/edit-delta.jpg) · [名片](after/en/card-delta.jpg) | [编辑](after/ar/edit-delta.jpg) · [名片](after/ar/card-delta.jpg) | [编辑](after/tr/edit-delta.jpg) · [名片](after/tr/card-delta.jpg) |

## 改后 · 体育与竞速

| 游戏 | English | العربية · RTL | Türkçe |
|---|---|---|---|
| EA Sports FC / FC Mobile | [编辑](after/en/edit-fc.jpg) · [名片](after/en/card-fc.jpg) | [编辑](after/ar/edit-fc.jpg) · [名片](after/ar/card-fc.jpg) | [编辑](after/tr/edit-fc.jpg) · [名片](after/tr/card-fc.jpg) |
| eFootball | [编辑](after/en/edit-efootball.jpg) · [名片](after/en/card-efootball.jpg) | [编辑](after/ar/edit-efootball.jpg) · [名片](after/ar/card-efootball.jpg) | [编辑](after/tr/edit-efootball.jpg) · [名片](after/tr/card-efootball.jpg) |
| Rocket League | [编辑](after/en/edit-rocket.jpg) · [名片](after/en/card-rocket.jpg) | [编辑](after/ar/edit-rocket.jpg) · [名片](after/ar/card-rocket.jpg) | [编辑](after/tr/edit-rocket.jpg) · [名片](after/tr/card-rocket.jpg) |

## 改后 · 休闲与派对

| 游戏 | English | العربية · RTL | Türkçe |
|---|---|---|---|
| Roblox | [编辑](after/en/edit-roblox.jpg) · [名片](after/en/card-roblox.jpg) | [编辑](after/ar/edit-roblox.jpg) · [名片](after/ar/card-roblox.jpg) | [编辑](after/tr/edit-roblox.jpg) · [名片](after/tr/card-roblox.jpg) |
| Minecraft | [编辑](after/en/edit-minecraft.jpg) · [名片](after/en/card-minecraft.jpg) | [编辑](after/ar/edit-minecraft.jpg) · [名片](after/ar/card-minecraft.jpg) | [编辑](after/tr/edit-minecraft.jpg) · [名片](after/tr/card-minecraft.jpg) |
| GTA V / GTA Online | [编辑](after/en/edit-gta.jpg) · [名片](after/en/card-gta.jpg) | [编辑](after/ar/edit-gta.jpg) · [名片](after/ar/card-gta.jpg) | [编辑](after/tr/edit-gta.jpg) · [名片](after/tr/card-gta.jpg) |
| Fall Guys | [编辑](after/en/edit-fallguys.jpg) · [名片](after/en/card-fallguys.jpg) | [编辑](after/ar/edit-fallguys.jpg) · [名片](after/ar/card-fallguys.jpg) | [编辑](after/tr/edit-fallguys.jpg) · [名片](after/tr/card-fallguys.jpg) |
| Stumble Guys | [编辑](after/en/edit-stumble.jpg) · [名片](after/en/card-stumble.jpg) | [编辑](after/ar/edit-stumble.jpg) · [名片](after/ar/card-stumble.jpg) | [编辑](after/tr/edit-stumble.jpg) · [名片](after/tr/card-stumble.jpg) |
| Among Us | [编辑](after/en/edit-amongus.jpg) · [名片](after/en/card-amongus.jpg) | [编辑](after/ar/edit-amongus.jpg) · [名片](after/ar/card-amongus.jpg) | [编辑](after/tr/edit-amongus.jpg) · [名片](after/tr/card-amongus.jpg) |
| Genshin Impact | [编辑](after/en/edit-genshin.jpg) · [名片](after/en/card-genshin.jpg) | [编辑](after/ar/edit-genshin.jpg) · [名片](after/ar/card-genshin.jpg) | [编辑](after/tr/edit-genshin.jpg) · [名片](after/tr/card-genshin.jpg) |

## 改后 · 卡牌、棋牌与策略

| 游戏 | English | العربية · RTL | Türkçe |
|---|---|---|---|
| Clash of Clans | [编辑](after/en/edit-coc.jpg) · [名片](after/en/card-coc.jpg) | [编辑](after/ar/edit-coc.jpg) · [名片](after/ar/card-coc.jpg) | [编辑](after/tr/edit-coc.jpg) · [名片](after/tr/card-coc.jpg) |
| Clash Royale | [编辑](after/en/edit-cr.jpg) · [名片](after/en/card-cr.jpg) | [编辑](after/ar/edit-cr.jpg) · [名片](after/ar/card-cr.jpg) | [编辑](after/tr/edit-cr.jpg) · [名片](after/tr/card-cr.jpg) |
| Brawl Stars | [编辑](after/en/edit-brawl.jpg) · [名片](after/en/card-brawl.jpg) | [编辑](after/ar/edit-brawl.jpg) · [名片](after/ar/card-brawl.jpg) | [编辑](after/tr/edit-brawl.jpg) · [名片](after/tr/card-brawl.jpg) |
| 8 Ball Pool | [编辑](after/en/edit-pool.jpg) · [名片](after/en/card-pool.jpg) | [编辑](after/ar/edit-pool.jpg) · [名片](after/ar/card-pool.jpg) | [编辑](after/tr/edit-pool.jpg) · [名片](after/tr/card-pool.jpg) |
| Yalla Ludo | [编辑](after/en/edit-ludo.jpg) · [名片](after/en/card-ludo.jpg) | [编辑](after/ar/edit-ludo.jpg) · [名片](after/ar/card-ludo.jpg) | [编辑](after/tr/edit-ludo.jpg) · [名片](after/tr/card-ludo.jpg) |
| Jawaker (Baloot, Trix) | [编辑](after/en/edit-jawaker.jpg) · [名片](after/en/card-jawaker.jpg) | [编辑](after/ar/edit-jawaker.jpg) · [名片](after/ar/card-jawaker.jpg) | [编辑](after/tr/edit-jawaker.jpg) · [名片](after/tr/card-jawaker.jpg) |

## 配置核对范围

按事项 45 评论 e645 的首七款要求采用大段位，省略分段、星数和赛季奖励。区服列出常用选项。突击、支援、狙击、指挥、目标和四种风格是组队偏好，不表示官方认证或游戏内强制分工。阿语与土语使用界面译名，品牌、平台和部分地区缩写保留原文。官方资料未提供完整三语对照的条目仍需母语验收。

- 首七款参考 [PUBG Mobile 赛季说明](https://www.pubgmobile.com/en/event/nusa/)、[Free Fire 更新](https://ff.garena.com/en/article/1424/)、[COD Mobile 赛事级别](https://www.callofduty.com/mobile/esports/rules)、[Valorant 段位](https://wiki.playvalorant.com/en-us/Competitive)、[角色](https://wiki.playvalorant.com/en-us/Agents)、[主机版阿语角色](https://playvalorant.com/ar-ae/console/)、[League of Legends 段位](https://support-leagueoflegends.riotgames.com/hc/en-us/articles/4406004330643)。
- 其他游戏参考 [Warzone](https://www.callofduty.com/blog/2026/01/call-of-duty-black-ops-7-warzone-zombies-season-02-announcement)、[Dota 2](https://www.dota2.com/newsentry/2882822214138792519/1000)、[MLBB](https://www.mobilelegends.com/rank)、[Honor of Kings](https://www.honorofkings.com/esports/kwc/)、[Apex Legends](https://help.ea.com/en/articles/apex-legends/ranked/)、[Fortnite](https://www.fortnite.com/competitive/discover-competitive/fortnite-ranked-play-explained?region=NAC)、[Overwatch](https://overwatch.blizzard.com/en-us/Heroes/)、[Rainbow Six](https://www.ubisoft.com/en-us/game/rainbow-six/siege/news-updates/5fzYRZKVVHqqRkkv3m4MyF/ranked-30-update)、[Marvel Rivals](https://www.marvelrivals.com/lineups/index.html)、[Rocket League](https://www.rocketleague.com/news/rocket-league-patch-notes-v2-63-season-21-live)。

## 母语复核范围

请阿语和土语 QA 对照当地游戏客户端核查 `shared/gameOptions.ts` 的显示词，英文键保留为存储值。官方资料用于核对大段位与角色体系，不能确认各地区对每个词的官方译法。

- 重点核对 PUBG 的 Ace 系列和 Conqueror、Free Fire 的 Heroic 和 Grandmaster、CODM 的 Grand Master、Valorant 的 Ascendant 和 Radiant、英雄联盟的 Master 至 Challenger。注意不同游戏对同一英文段位的本地称呼。
- 核对 Dota 2、MLBB、Honor of Kings 的分路和高段位，Overwatch、Marvel Rivals 的角色名，以及 Warzone、Apex、Fortnite、Rainbow Six 和 Rocket League 的高段位。
- 核对四种打法、突击/指挥/目标、ADC 和区服简称的自然表达。品牌名与 PS、Xbox、Switch 等平台名保留原文。阿语注意混排顺序，土语注意长词与大小写。
