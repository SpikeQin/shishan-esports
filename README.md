# 蚀山电竞赛事管理系统

**个人全栈项目** · [SpikeQin](https://github.com/SpikeQin)

我独立开发了这套校园电竞赛事管理系统，负责 [Vue 3 前端](web)、[Spring Cloud 后端](server)和 [MySQL 数据库设计](db/schema.sql)。

队长提交五人名单后，管理员审核报名、抽签并安排赛程。裁判逐局录分，观众可以在大屏实时查看比分。比赛结束后，系统自动更新晋级结果和 Elo 积分。

![蚀山电竞赛事管理系统首页，展示焦点赛事和热门推荐入口](docs/images/home.png)

[快速启动](#快速启动) · [演示账号](#演示账号) · [界面预览](#界面预览) · [本地运行与测试](docs/usage.md) · [阵容资料](ROSTERS.md) · [素材来源](artwork.md)

## 快速启动

在项目根目录（包含 `start.mjs` 的目录）执行以下命令。首次构建需要联网下载依赖，请先启动 MySQL。

| 工具 | 版本 | 检查命令 |
| --- | --- | --- |
| JDK | 21，设置 `JAVA_HOME` | `java -version` |
| Maven | 建议 3.9，使用 JDK 21 | `mvn -v` |
| Node.js 与 npm | 建议 24，最低 22.12 | `node -v`、`npm -v` |
| MySQL 服务端与命令行工具 | 8.x，最低 8.0.16 | `mysql --version`、`mysqldump --version` |

```sh
node start.mjs --setup
```

默认连接 `127.0.0.1:3306`，用户为 `root`。按提示输入本机 MySQL 密码，输入时不回显。如需修改连接信息，将 [.env.example](.env.example) 复制为 `.env` 后编辑。数据库用户需要建库、建表、读写和备份权限。

启动器安装依赖、构建前后端并初始化 `shishan_arena`。无需手动导入 SQL。**如果已有同名项目库，先备份再运行**，安装器会复用该库并尝试更新预置赛程。

终端显示 `ready` 后打开 [http://127.0.0.1:5173](http://127.0.0.1:5173)。按回车停止服务。后续启动只需执行以下命令。

```sh
node start.mjs
```

默认使用本机直连模式，无需 Docker 或独立注册中心。Windows 提示找不到 `mvn.cmd` 时，请参考[环境排查](docs/usage.md#环境排查)。

## 演示账号

下表为全新数据库的初始账号，应用初始密码统一为 `123456`。**仅供本机演示**。请勿将演示实例直接暴露到公网。请将数据库密码和个人配置保存在本机。

| 身份 | 登录名 | 可以体验的功能 |
| --- | --- | --- |
| 学生与队长 | [六名演示队员的学号](db/student-numbers.json) | 创建战队、申请入队、选择参赛名单 |
| 其他战队队长 | `t1`、`blg`、`wb`、`wolves` 等 | 用不同战队报名同一赛事 |
| 裁判 | `referee`、`referee2` | 查看指定场次、录入胜方和处理比赛结果 |
| 管理员 | `admin` | 审核报名、抽签排期、查看运营数据和推荐评估 |

[完整账号表与操作示例](docs/usage.md#战队账号)

## 界面预览

初始库收录 2026 年的 33 项公开赛事、67 支战队、271 场对局和 489 局比分。另有 1 项未发布的赛事草稿。赛程采用固定日期，报名和开赛状态随系统时间变化。如果报名已经截止，可登录管理员账号新建一场赛事。

### 从半决赛到决赛

系统检查裁判、场地、设备和参赛人员的占用时段。半决赛结束后，胜队自动进入对应的决赛位置。

![星火高校联赛两场半决赛的结果与决赛对阵](docs/images/bracket.png)

<details>
<summary>查看实时观战大屏和管理员看板</summary>

裁判提交比分后，系统通过 WebSocket 推送战报。大屏展示双方阵容和当前比分。

![无畏契约院系对抗赛观众大屏](docs/images/screen.png)

管理端按游戏筛选赛事，使用 ECharts 展示报名进度、七日访问趋势和对局状态。

![运营看板的访客趋势和对局状态分布](docs/images/dash.png)

</details>

## 系统结构

| 模块 | 默认端口 | 职责 |
| --- | --- | --- |
| [web](web) | 5173 | Vue 3、Vite、ECharts，提供学生端、裁判端和管理端 |
| [gateway](server/gateway) | 18080 | Spring Cloud Gateway 统一转发 API 和 WebSocket 请求 |
| [account](server/account) | 18081 | 账号、会话与角色管理 |
| [arena](server/arena) | 18082 | 战队、报名、赛程、战报和积分结算 |
| [recommend](server/recommend) | 18083 | 热门榜、ItemCF 个性化推荐与离线评估 |

三个业务服务共享一个 MySQL 数据库。[db](db) 提供建表、赛季导入和数据校验脚本。Nacos、Redis、RabbitMQ 可按需启用，配置方式见[可选组件](docs/usage.md#可选组件)。

## 构建与测试

```sh
node db/season.mjs --validate
node --test tests/roster.test.mjs
mvn -B -ntp -f server/pom.xml test
```

[GitHub Actions](.github/workflows/build.yml) 运行赛季与账号检查、前端构建和 Java 单元测试。数据库初始化、浏览器联调和压力测试在本地独立环境执行，详见[测试说明](docs/usage.md#测试与校验)。

「蚀山制造」是演示数据中的参赛战队。俱乐部标识、赛事数据及其他第三方素材的来源分别见[素材说明](artwork.md)与[参赛阵容资料](ROSTERS.md)。
