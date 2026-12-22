# WordBattle 项目记忆

- 纯前端 IIFE 架构：`game-core.js`（UMD 核心逻辑）、`heroes.js`、`hero-assets.js`、`spine-stage.js`、`app.js`，无构建步骤；本地用 `python -m http.server 8765`。
- 布局：桌面端（>1000px）固定 `100dvh` 一屏无纵向滚动，`.arena` = 顶部通栏 `#battle-stage`（行高 `clamp(214px,32vh,360px)`，Spine 对战舞台 / `#battle-fx` 特效层）+ 下方 `p1 / stage / p2`（列宽 0.68fr / 2.1fr / 0.68fr）；选手卡只保留头像+名字/称号/HP/技能进度/统计，不再放全身立绘（`.fighter__portrait` 已移除并 CSS 隐藏）；≤1010/≤820/≤760px 高与 1001–1180px 宽逐档压缩；≤1000px 改为「舞台→p1 p2 并排→stage」；≤700px 压缩舞台。选项行始终 ≥64px。
- Spine：`assets/spine/spine-canvas.min.js` 为官方 4.2.42 IIFE 运行时；后羿 / 鲁班七号 / 刘禅为多部件角色骨架（由 `node scripts/build-spine-heroes.mjs` 从各自 `model2d/` 原型图生成到 `assets/spine/<id>/`，动画含 `idle/win/attack/hit/ko/skill1/skill2/skill3`），其余英雄由 `spine-stage.js` 运行时生成战牌骨架（单段 `skill`）。Spine 4.2 调用 `skeleton.updateWorldTransform(spine.Physics.update)` 必须传参；`AnimationStateData.setMix` 只能对骨架中存在的动画调用。JPG/WebP 原型图经 `scripts/browser-image.mjs`（无头 Edge/Chrome）转码。
- 技能档位：连对 2 / 3 / 4 题分别释放英雄的 `skill1 / skill2 / skill3`（5 连封顶仍为 skill3），`streak` 释放技能后不清零，答错/超时才清零；`heroes.js` 第 11 项 `skillNames` 配置三档技能名（后羿/鲁班/刘禅已配置）；玩家卡进度文案 `连击 N · 技能 M / 4`；`WordDuelSpineStage.attack(playerIndex, tier, knockout)` 传 1/2/3 档。
- 技能动作设定：后羿/鲁班按游戏真实技能重做（`SKILL_SPECS`，1.05s / 1.3s / 1.45s）：后羿原地开弓两轮齐射 / 举弓向天召唤后压弓 / 满弓蓄力+强后坐推退；鲁班轮臂抛雷+轻跳 / 架炮前顶+强后坐后滑 / 举手指天召唤+小跳指挥后落地。P2 以 `facings=[1,-1]` 镜像渲染，后坐力统一用负 x；`app.js` `SKILL_END_DELAYS={1:1080,2:1300,3:1450}`，命中延迟 420/460/540ms。
- 测试：`node --test tests/game-core.test.js`、`node tests/browser-smoke.mjs`（需 8765 静态服务器 + 无头 Edge/Chrome）。
- 英雄素材约定：`assets/heroes/<id>/{audio,skills,model2d}/`；`model2d/` 存生成 Spine 动作的 2D 原型立绘（`build-spine-heroes.mjs` 取该目录第一张图，PNG 优先，JPG/WebP 走无头浏览器转码），不参与运行时加载。
