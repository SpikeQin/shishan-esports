# 参赛阵容资料

战队按游戏和队名识别。战队名录采用 2026 赛季的选手名单，各场赛事保留报名时的阵容。同一战队在不同月份的参赛名单可能不同。队长标记用于平台组队，Elo 按项目规则计算。赛事日期采用比赛举办地的日历日期，只精确到日。

## 2026 赛季

数据存放在 [season-2026.json](db/season-2026.json)。两项赛事与其他赛事共用战队、报名、对局、逐局胜方和积分流水。

| 赛事 | 参赛资料 | 逐场记录 |
| --- | --- | --- |
| 英雄联盟 S16 全球总决赛 | [官方参赛名单](https://lolesports.com/en-US/news/worlds-2026-primer)、[阵容](https://www.sheepesports.com/en/all/transfers/worlds)、[入围赛选手](https://gol.gg/players/list/season-ALL/split-ALL/tournament-Worlds%202026%20Play-In/)、[正赛选手](https://gol.gg/players/list/season-ALL/split-ALL/tournament-Worlds%202026%20Main%20Event/) | [入围赛](https://gol.gg/tournament/tournament-matchlist/Worlds%202026%20Play-In/)与[正赛](https://gol.gg/tournament/tournament-matchlist/Worlds%202026%20Main%20Event/)共 46 场、98 局。MVK 有六名选手登场。 |
| IEM 科隆 Major | [ESL 最终名次](https://pro.eslgaming.com/tour/cs/cologne2026/)、[参赛阵容](https://www.hltv.org/news/44438/esl-reveals-iem-cologne-major-rosters) | HLTV [第一阶段](https://www.hltv.org/results?event=9028)、[第二阶段](https://www.hltv.org/results?event=9029)、[第三阶段与淘汰赛](https://www.hltv.org/results?event=8301)，结合[分图记录](https://en.wikipedia.org/wiki/IEM_Cologne_Major_2026)。共 106 场、202 张地图，不计表演赛。 |

### 北京站四强阶段

[2026 IEM 北京站四强赛](db/beijing-2026.json)收录 11 月 7 日至 8 日的四场比赛和九张地图。按 [BLAST 赛程](https://blast.tv/cs/tournaments/iem-china-2026/match)核对轮次与日期，分图记录来自 HLTV 的[半决赛一](https://www.hltv.org/matches/2400008/the-mongolz-vs-natus-vincere-iem-beijing-2026)、[半决赛二](https://www.hltv.org/matches/2400009/mouz-vs-betboom-iem-beijing-2026)、[季军赛](https://www.hltv.org/news/45908/navi-claim-third-place-in-beijing-over-betboom)和[决赛](https://www.hltv.org/news/45942/mouz-dominate-the-mongolz-to-complete-flawless-run-to-iem-beijing-trophy)。科隆站和北京站分别保留各站名单。

## 2026 年基础名单

[初始化名单](db/rosters-2026.mjs)直接复用上文 S16、科隆 Major 名单中的重合战队，其他队伍按下表所列比赛的出场名单选取。选手可以在同一赛季转会，所列资料只代表相应比赛。

| 项目 | 参赛名单来源 |
| --- | --- |
| 英雄联盟 | [LPL 第三赛段 WBG 对 LNG](https://gol.gg/game/stats/81005/page-fullstats/)和 [LCS 夏季赛 FlyQuest 对 Team Liquid](https://gol.gg/game/stats/80979/page-fullstats/) |
| 无畏契约 | [EDward Gaming](https://www.vlr.gg/701059/tbd-vct-2026-china-stage-2-seeding)、[Team Heretics](https://www.vlr.gg/729670/team-heretics-vs-tbd-vct-2026-emea-stage-2-ubqf)、[Leviatán 与 Sentinels](https://www.vlr.gg/681328/leviat-n-vs-sentinels-esports-world-cup-2026-americas-qualifier-stage-2-ubqf) |
| 王者荣耀 | [成都 AG](https://www.sina.cn/news/detail/5349526627419786.html)、[北京 WB](https://www.sina.cn/news/detail/5331768985256300.html)、[南通 Hero 久竞](https://www.sina.cn/news/detail/5334291740885255.html)、[重庆狼队](https://sina.cn/news/detail/5332479402574397.html) |
| 反恐精英 2 | [FaZe 在北京站对阵 Falcons 的名单](https://www.hltv.org/matches/2399994/faze-vs-falcons-iem-beijing-2026) |

「蚀山制造」战队的四个游戏分部共用一份[六人名单](db/rosters-2026.mjs)，每场由队长和另外四名队员报名。校内比赛的参赛组合、赛果和排期由[课程数据脚本](db/showcase.mjs)编排，积分采用系统的 Elo 规则。
