# 账号与登录 · 产品文档

> 最后核对：单余额与运营转区分支（2026-12-14，待审核）

## 一句话说明

用户用邮箱验证码、密码或 Google 账号进入 Le3eb（手机 App 另有 Apple 登录）；新用户在注册时填写昵称、性别、国家、生日和头像，之后可以在设置里设置或修改密码。

## 给谁用

- 普通用户和陪玩：网页首页的「欢迎页」登录 / 注册。
- App 用户：在手机 App「我的 → 登录」用邮箱验证码、Google、Apple 登录，和网页是同一套账号（见 [App](../mobile-app/product.md)）。
- 管理员：只能在后台 `/admin` 用密码登录，不能走欢迎页、验证码或 Google。
- 被冻结、风控暂扣或正在注销中的用户：仍能登录，但只会看到注销相关页面（见 [账号注销](../account-deletion/product.md)）。

## 用户能做什么

1. **打开网站，没登录时**：直接看到欢迎页，有「登录」「创建账号」两个按钮，页面上可以切换阿语、英语、土耳其语。**只有欢迎页和「设置 → 语言」能切换语言**，登录、注册资料、重置密码页没有语言下拉。（主人定，2026-12-12）底部有隐私政策和服务条款链接。
2. **邮箱验证码登录 / 注册**：输入邮箱 → 点「发送验证码」→ 收到 6 位数字 → 输入后验证。
   - 邮箱已有账号：直接进入首页（发现页）。
   - 邮箱没有账号：进入「完善资料」页继续注册。
3. **密码登录**：登录页切到「密码」标签，输入邮箱和密码。旁边有「忘记密码？」。
4. **忘记密码（重置）**：输入邮箱 → 收到 6 位重置码 → 输入重置码和两次新密码 → 回到登录页，提示「密码已更新，请用新密码登录」。
5. **Google 登录**：登录 / 注册页下方的 Google 按钮（按钮语言跟随当前界面语言）。
   - 这个 Google 账号以前用过：直接登录。
   - 这个邮箱已有 Le3eb 账号但没绑过 Google，或者邮箱不是 Gmail / Google 企业邮箱：系统会再发一个邮箱验证码，确认后把 Google 关联到这个账号（同邮箱关联）。
   - 全新 Gmail 用户：直接进入「完善资料」页。
6. **完善资料（注册最后一步）**：头像（可裁剪，或用默认头像）、昵称、性别、国家、出生日期，全部必填（头像可用默认）。提交前会弹窗确认性别，提交后进入首页。
7. **Apple 登录（仅手机 App）**：App 登录页的 Apple 按钮。iPhone 用系统自带的 Apple 登录，安卓跳浏览器完成。网页欢迎页**没有** Apple 按钮。
   - 这个 Apple 身份以前用过：直接登录。
   - Apple 给出的邮箱已有 Le3eb 账号：再发一个邮箱验证码，确认后把 Apple 关联到这个账号。
   - 全新邮箱：直接进入「完善资料」。
   - Apple 没给出邮箱：无法登录；App 只显示通用的「请检查填写内容后重试」，没有专门的「需要邮箱」提示。
8. **设置密码 / 修改密码**：「我的 → 设置 → 设置密码 / 修改密码」。没有密码的账号（验证码或 Google 注册的）显示「设置密码」，有密码的显示「修改密码」，需要先输入当前密码。页面只有输入框和规则提示一行字，没有说明框；顶部是返回箭头加标题。
9. **登录方式**：「我的 → 设置 → 登录方式」（原「关联账号」占位页已换成这一页，管理员不显示）。一页两行：邮箱登录（已开 / 未开）和 Google（已关联 / 未关联）。
   - 关联 Google：点「关联」→ 选 Google 账号（只能选和本账号同邮箱的）→ 邮箱收 6 位码 → 确认。选了别的邮箱或已被别的账号用的 Google，只提示，不会切换账号。验证码输错要重新选一次 Google（Google 凭证只能用一次）。
   - 开启邮箱登录：只有 Google 注册、没有单独验证过邮箱的账号显示「开启」；收 6 位码确认后即可用邮箱验证码登录。
   - 取消关联 Google：先弹确认框，写明所有设备（含本机）都会退出登录；再收 6 位码确认。成功后本机清除登录，直接打开「登录」页并提示用邮箱重新登录。Google 是唯一登录方式时不显示「取消关联」，改为提示先开启邮箱登录。
10. **退出登录**：「我的 → 设置」底部「退出账号」。

## 业务规则

1. 验证码为 6 位数字，5 分钟内有效，只能用一次；同一邮箱同一用途 60 秒内只能发一次；一个验证码最多试 5 次。
2. 验证码邮件按用户当前界面语言发送（阿 / 英 / 土），其他情况用英语。
3. 密码规则：**8–20 位**，至少 1 个字母和 1 个数字，不能全是空格（主人定，2026-12-12）。已经存的超过 20 位的密码照样能登录；新规则在下次设置、修改或重置密码时生效。
4. 密码登录连续输错 5 次锁定 15 分钟；修改密码时当前密码连续输错也按同样规则锁定。次数和时长可由运维调整。
5. 修改密码时新密码不能和当前密码相同。设置 / 修改 / 重置密码成功后，**该账号在所有设备上的登录都会失效**；当前设备会自动换成新的登录状态，不用重新登录（重置除外，需要重新登录）。
6. 忘记密码时，不论邮箱是否存在、是否可用，页面都显示「如果该邮箱有可用账号，我们已发送重置码」，防止别人试探邮箱是否注册过。管理员、冻结、风控暂扣、注销中的账号不能通过重置找回密码。
7. 注册要求年满 18 周岁（按 UTC 日期计算）。
8. 昵称：2–24 个字符，至少 2 个字母或数字，可用空格、下划线、连字符分隔，允许用 ★ ☆ 『』 包裹；不允许不可见字符。
9. 性别只能选男 / 女，注册后**不能修改**，所以提交前要二次确认。
10. 头像支持 JPEG / PNG / WebP，最大 5 MB；不传就用默认头像。
11. 国家：从完整国家列表里选，或选「其他国家」。系统根据国家、设备语言、时区、IP 等综合决定用户落在哪个区，注册时定下后不会因登录地点变化自动换区（主人定，2026-12-11：三区；侨民按原国籍落区；仅有权限的运营能改区）。详见 [用户分区](../regions/product.md)。
12. 一个 Google 账号只能绑一个 Le3eb 账号；一个 Le3eb 账号只能绑一个 Google 账号。Apple 同理（一个 Apple 身份只绑一个账号，一个账号只绑一个 Apple 身份）。
13. 注册中间步骤（验证完邮箱到提交资料）有效期 20 分钟，超时要重新验证邮箱。
14. 被封禁的设备不能登录、注册或发验证码（设备封禁功能整体属于卡 C，主人定 2026-12-11/12 暂停，这里只是已有代码的拦截）。

## 三种语言 / 三个区的差异

- 欢迎页、验证码邮件、密码相关页面、Google 按钮都有阿语、英语、土耳其语三套文案（App 登录页同样三语）；阿语页面从右往左排。
- 输入验证码时，阿拉伯 / 波斯数字会自动转成 0–9。
- 登录方式三个区完全相同；区只影响注册时的落区结果，不影响登录方式。

## 异常和边界情况

| 情况 | 用户看到的提示（英文版示意） |
| --- | --- |
| 验证码错或过期 | The code is incorrect or expired. Try again or request a new code. |
| 60 秒内重复发码 | Please wait before requesting another code.（按钮显示倒计时） |
| 邮件发不出去 | Could not send a code right now. Try again shortly. |
| 邮箱或密码错 | Incorrect email or password. |
| 输错太多被锁 | Too many failed login attempts. Try again in N min. |
| 新密码不合规 / 两次不一致 | Use 8–20 characters with at least one letter and one number. / Passwords do not match. |
| 注册步骤超时 | This step expired. Go back and verify your email again. |
| 资料不合格（含未满 18） | Check your profile details and make sure you are 18 or older. |
| 头像格式或大小不对 | Choose a JPEG, PNG or WebP up to 5 MB. |
| 头像上传失败 | Could not upload your photo. Try again or use the default photo. |
| Google 暂不可用 | Google sign-in is unavailable right now. |
| Google 身份已绑别的账号（网页） | This account cannot use this sign-in method. |
| 设置里关联的 Google 邮箱和本账号不同 | This Google account uses a different email. Choose the one that uses … |
| 设置里关联的 Google 已属于别的账号 | This Google account belongs to another account. Choose the Google account that uses … |
| 设置里关联 Google 时验证码错 | That code is wrong or has expired. Choose your Google account again, then enter the code. |
| 设置里登录方式已在别处被改 | Your login methods changed. This is the latest.（自动刷新状态） |
| 取消关联 Google 成功 | 登录页顶部：Google unlinked. You were signed out on every device. Log in again with your email. |
| Apple 暂不可用 / Apple 身份已绑别的账号 / 没给邮箱（仅 App） | 见 [App](../mobile-app/product.md) 的异常表 |
| 管理员走欢迎页 / 设备被封 | This account cannot use this sign-in method. |
| 账号在注销冷静期 | 进入「撤销注销」页面 |
| 账号被冻结 / 风控暂扣 | 原普通会话失效，重新登录只进入「申请注销」页面。解限后需重新登录 |

## 还没做 / 已知限制

- **Apple 登录只在 App 里有**：后端接口和 App 端按钮已合入 main（a8062f7），网页欢迎页没有 Apple 按钮（网页是否要加待确认）。真实 Apple 登录还没在真机上验证，iPhone 原生登录要等 Apple 开发者账号。
- 设置里只管 Google 和邮箱登录。换绑到别的邮箱、改邮箱地址、合并账号、Apple 管理都没做（后端也没有）。
- 网页端和后台的登录会自动续期，不再每 15 分钟掉线（PR #113，2026-12-30 合入 main）。线上有效期设置没核实。
- 验证码保存在服务器内存里，服务器重启后未使用的验证码会失效，需重新发送；只支持单实例部署。
- 注册后无法在前台修改邮箱；暂无手机号登录。
- 真实邮件送达、Google 同邮箱关联、上线域名的 Google 授权页信息仍需按 [上线清单](../../LAUNCH.md) 人工验收。
- App 的登录界面在仓库 `mobile/` 目录（见 [App](../mobile-app/product.md)）。

## 相关文档

- [技术文档](./tech.md)
- [个人资料](../profile/product.md) · [用户分区](../regions/product.md) · [账号注销](../account-deletion/product.md)
- [多语言与 RTL](../i18n/product.md) · [法务与政策页](../legal/product.md) · [后台管理](../admin/product.md)
- [上线说明](../../LAUNCH.md) · [测试站说明](../../STAGING.md)
