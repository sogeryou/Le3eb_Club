# 前端改版 v4 · 第 1 批（社区和帖子）截图

拍摄方式：隔离的本地后端（`tests/helpers/isolatedApp`）和本地测试账号，手机宽 390px。脚本就是这批的端到端测试，带上开关即同时出图：

```sh
FRONTEND_V4_SHOTS=1 pnpm exec playwright test tests/e2e/community-redesign.spec.ts
```

命名：`{画面}-{语言}.png`，语言是 `en`、`ar`（从右到左）、`tr`。

`community` 和 `contacts` 另有 360px、430px 两个宽度的页头截图，命名 `{画面}-{宽度}-{语言}.png`：三种语言在 360 / 390 / 430 下，筛选按钮和标签的文字都完整显示、不换行。字体特别宽、筛选按钮放不下「All games」时，文字整体不显示、只留图标（不会截成半个词），这种情况的截图名带 `-compact`。

| 画面 | 看什么 |
|---|---|
| `community` | 游戏筛选在 Trending / Latest / Following 同一行的末端；没有 Refresh；点赞是爱心；评论只有图标和数字；头像上没有「+」 |
| `post` | 作者行「名字 · 时间」，游戏在下一行；没有 View services；评论「名字 · 时间」、回复多一行「Reply to X」、缩进加一条灰色竖线；操作行是点赞、Reply，末端举报（自己的评论是删除） |
| `compose` | Game 一栏 + 正文框（右上角字数）+ Add images + 底部整行 Publish |
| `gamepick` | 点 Game 一栏打开的「选择游戏」列表页 |
| `notifications` | 右上角「全部已读」；没有 Mark all as read / My reports 那一行；三个标签等宽 |
| `markread` | 点「全部已读」后的确认框：Cancel 和 Confirm 并排；点 Cancel 关闭、未读不变 |
| `contacts` | Friends / Following / Followers 等宽铺满；每行只有头像、名字、游戏，没有关注按钮 |

`post-en` 是点过赞之后拍的（实心 `#FF4D6D`）；`ar`、`tr` 是未点赞的灰色空心。评论里那条 “Reply that outlives its parent” 的上级评论已被删除：不留占位，回复本身还在并计入评论数。

测试数据用的是普通人名（Layla Haddad、Omar Saleh、Yusuf Kaya、Mert Demir）。
