# 本地运行与测试

[返回项目首页](../README.md) · [首次启动](../README.md#快速启动)

## 常用命令

在项目根目录运行。切换实例时请先在原终端按回车结束服务。

| 用途 | 命令 |
| --- | --- |
| 首次运行或更新后重新构建 | `node start.mjs --setup` |
| 只安装、构建和初始化，不启动网站 | `node start.mjs --setup-only` |
| 日常启动 | `node start.mjs` |
| 启用 Vite 热更新 | `node start.mjs --dev` |
| 跳过注册中心 | `node start.mjs --direct` |
| 查看各端口状态 | `node start.mjs --status` |
| 使用独立演示库启动 | `node start.mjs --demo` |

首次构建完成后，可使用 `--demo` 创建带时间戳的独立测试库，适合练习报名、录分和申诉。每次运行都会创建新库。它使用相同的 2026 年固定赛程，日期不会顺延。

应用的登录信息、日志及备份存放在 `.local/`。更新已有项目库前请自行备份，新版安装器会核对库结构，尝试同步未改动的预置账号和赛程。它不会重置已修改的账号密码。请勿单独执行建表 SQL 后再运行安装器。

## 战队账号

六位学生按[初始化名单](../db/student-numbers.json)中的顺序分配角色。第一位负责英雄联盟和 CS2，第二位负责无畏契约，第三位负责王者荣耀。调整列表顺序也会改变新库中的队长归属。其他已开放登录的队长共 19 位。

| 队长 | 登录名 | 游戏 |
| --- | --- | --- |
| T1 队长 Doran | `t1` | 英雄联盟 |
| Bilibili Gaming 队长 Bin | `blg` | 英雄联盟 |
| Gen.G 队长 Kiin | `geng` | 英雄联盟 |
| Weibo Gaming 队长 Zika | `wbg` | 英雄联盟 |
| FlyQuest 队长 Gakgos | `fly` | 英雄联盟 |
| Hanwha Life Esports 队长 Zeus | `hle` | 英雄联盟 |
| LNG Esports 队长 sheer | `lng` | 英雄联盟 |
| EDward Gaming 队长 CHICHOO | `edg` | 无畏契约 |
| Team Heretics 队长 Boo | `th` | 无畏契约 |
| Leviatán 队长 kiNgg | `lev` | 无畏契约 |
| Sentinels 队长 cortezia | `sen` | 无畏契约 |
| 成都AG超玩会队长轩染 | `ag` | 王者荣耀 |
| 北京WB 队长樱花 | `wb` | 王者荣耀 |
| 南通Hero久竞队长坦然 | `hero` | 王者荣耀 |
| 重庆狼队队长清清 | `wolves` | 王者荣耀 |
| Team Spirit 队长 donk | `spirit` | CS2 |
| FaZe Clan 队长 JBOEN | `faze` | CS2 |
| G2 Esports 队长 HeavyGod | `g2` | CS2 |
| MOUZ 队长 Brollan | `mouz` | CS2 |

## 体验报名与排期

1. 管理员在“赛事管理”新建一项四队单败赛，将报名截止时间设在未来、开赛时间设在截止之后，保存并开放报名。
2. 在下表中任选一行，先用三位队长提交五人名单。待审申请也占用名额。
3. 用两个互相独立的浏览器会话登录最后两位队长，分别选好名单再提交。一队报名成功后，另一队会收到名额已满的提示。管理员驳回申请后，其他队伍可补报。
4. 报名截止、四队全部通过且没有待审申请后，管理员抽签、预览排期，保存后发布。裁判可在执裁工作台查看负责的场次。

| 游戏 | 先提交的三队 | 再争最后一席的两队 |
| --- | --- | --- |
| 英雄联盟 | `t1`、`blg`、`geng` | `wbg`、`fly` |
| 无畏契约 | `edg`、`sen`、名单第2位 | `th`、`lev` |
| 王者荣耀 | `ag`、`hero`、名单第3位 | `wb`、`wolves` |
| CS2 | `spirit`、`mouz`、名单第1位 | `faze`、`g2` |

参赛成员可在开赛前后 30 分钟内、首次录分前签到。每局由指定裁判提交胜方。整场结束后系统处理晋级与积分，实时战报和直播大屏通过 WebSocket 更新。

## 可选组件

- **Nacos**。使用单机版 Nacos 2.3.2 时，在 `.env` 设置 `SS_NACOS_HOME` 为含有 `target/nacos-server.jar` 和 `conf` 的解压目录，或将其放在 `.local/nacos`。普通启动会自动拉起项目专用实例，控制台端口 18848。使用 `node start.mjs --direct` 可跳过注册中心。
- **Redis 与 RabbitMQ**。可选用 [compose.yaml](../compose.yaml) 启动。先在 `.env` 设置独立的 `SS_MQ_PASSWORD`，并按示例填写 `SS_REDIS_URI` 和 `SS_AMQP_URI`，连接串中的特殊字符应作 URL 编码。执行 `docker compose up -d`，再启动项目。停止项目后可执行 `docker compose down`。普通启动未配置组件时，热榜从数据库获取。

## 测试与校验

- 执行 [README 中的检查命令](../README.md#构建与测试)，可以在不启动网站的情况下校验赛季数据、名单和 Java 业务逻辑。
- `node db/showcase-check.mjs` 检查初始库的赛程、名单、赛果和积分。命令行脚本需要在本地 `.env` 或当前终端环境中提供 `SS_DB_PASSWORD`。修改过的业务数据可能不再符合初始数据的检查条件。
- 站点启动后运行 `node web/season-check.mjs` 核对赛季名单、逐局结果和大屏，需要本机安装 Chrome。进入 `web` 后可运行 `node offline.mjs` 生成离线预览，文件中包含当时的站点数据。
- 完整联调需要已构建的项目、本地 Nacos、Chrome 和数据库连接配置。停止日常实例后执行 `node regression.mjs`，或执行 `node regression.mjs --stress --soak` 附加压力和稳定性测试。脚本创建独立测试库并在本地生成记录。

## 环境排查

| 现象 | 处理方式 |
| --- | --- |
| Windows 找不到 `mvn.cmd` | 安装 Maven 二进制压缩包，解压后将含有 `mvn.cmd` 的 `bin` 目录加入 Path。重新打开终端，用 `where.exe mvn` 和 `mvn -v` 检查路径与 Java 版本。 |
| Maven 使用了其他 Java 版本 | 将 `JAVA_HOME` 指向 JDK 21 的安装目录。重开终端后查看 `mvn -v` 的 Java version。 |
| MySQL 无法连接 | 检查服务、端口、用户及建库权限。确认 `mysql` 和 `mysqldump` 都能在终端运行，配置见 [.env.example](../.env.example)。 |
| 端口被占用 | 用 `node start.mjs --status` 查看状态。前台实例按回车退出，使用 `--serve` 启动的后台实例可执行 `node start.mjs --stop`。 |
| 依赖或服务启动失败 | 查看终端最早出现的错误及 `.local/supervisor.log` 和对应服务日志。提交问题前请遮盖账号、学号、密码和会话信息。 |
