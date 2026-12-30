# 蚀山电竞赛事管理系统 · 素材说明

## 战队队徽

“蚀山制造”的[项目队徽](web/src/crests/crest-shishan.webp)以荧光绿日蚀、山峰和白色闪电组成，闪电勾出字母 S。站点左上角的品牌标识保持原样。

[队名映射](web/src/crests.json)按游戏和完整队名匹配，重名的不同分部可分别设置。队徽采用透明 WebP，保存在 [web/src/crests](web/src/crests)，构建后由本站提供。离线预览内嵌同一批文件。没有队徽的自建战队沿用居中缩写。

现有俱乐部标识的[逐项来源](web/crest-sources.json)按队徽文件名记录。英雄联盟来自 [LoL Esports](https://lolesports.com/en-US/schedule?leagues=worlds)，反恐精英 2 主要来自 [BLAST 赛事页](https://blast.tv/cs/tournaments/iem-cologne-major-2026)，Sharks 采用[科隆赛时标识](https://github.com/phattbeats/phatt-picks/blob/f50e836da79d9a60a1de60a0afecbfd51a5e74a0/public/logos/shrk.png)。无畏契约来自 [VLR 冠军赛页面](https://www.vlr.gg/event/2097/valorant-champions-2024)，王者荣耀来自 [KPL](https://pvp.qq.com/match/kpl/) 和 [Esports Schedule](https://esportsschedule.com/honor-of-kings/)。

## 赛事封面与站点标识

[前端公共资源](web/public)包含站点标识、首页主图、四个游戏的默认图片和赛事封面。图片随前端一起构建，运行时无需访问外部图片服务。管理员上传的自定义封面和队徽保存在各自的项目数据库。

俱乐部名称和标识用于展示对应战队。请保留来源记录，其他用途请先确认相应素材的使用权限。
