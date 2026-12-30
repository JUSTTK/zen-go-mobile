<div align="center">

<img src="www/icon-512.png" width="76" height="76" alt="弈境围棋图标">

# 弈境围棋 · ZenGo

**这手棋，为什么下在这里？**

离线 AI 教学 · 关键手重练 · 35 节互动课 · 80 道原题 · 含变式共 530 个局面

[浏览器试玩](#开始下棋)　[AI 教学](#跟着-ai-想下一手)　[看图试三手](#看图试三手)　[下载安装](#下载安装)　[本地构建](#本地构建)

</div>

[![九路对弈，白棋刚在 E4 打吃。AI 在盘上标出三个落点，并解释为什么 F4 可以救出两颗黑子](docs/screenshots/game.png)](docs/screenshots/game.png)

白棋刚下在 **E4**，中间两颗黑子只剩一口气。黑棋该赶紧救，还是抢先从 **D6** 进攻？点「提示」，选一个编号，再点「预演后续」，就能一步步看白棋可能怎么应。结束预演，棋盘仍停在你做决定的那一手。

## 开始下棋

下载并解压[项目源码](https://github.com/JUSTTK/zen-go-mobile/archive/refs/heads/main.zip)，保留完整的 `www/` 目录，用浏览器打开 `www/index.html` 就能离线玩，无需安装开发工具。

- **第一次接触围棋**　从「学习指南」第 1 课开始。先学落子和数气，再试着吃掉一颗白子。每课都有棋盘演示和一道小测。
- **想练几分钟**　点「今日三题」。你执黑，白棋自动回应。卡住时先点「提示」看思路，再点「标位置」找落点。也可以点「演示」，用「上一步」和「下一手」反复看。
- **想下一整局**　点「新对局」，选 9 路快棋、13 路或 19 路。五档本地 AI 可选稳健防守、攻守均衡、主动进攻三种棋风。也可以两人共用一块屏幕。

## 跟着 AI 想下一手

在「新对局」选「AI 教学」，也可以在人机对弈途中点「每手讲解」旁的「AI 教学」。开局学怎么建立优势，领先时学什么时候该扩大地盘、什么时候该补断点。落后时，AI 会帮你找打吃、切断和反提的机会。

| 教学方式 | 你会看到什么 |
| --- | --- |
| 直接讲解 | AI 说明推荐落点和原因。展开「看后续走法和理由」，棋盘会标出前几手顺序。 |
| 引导思考 | 先看问题，自己试下。卡住时点「给点线索」，再决定要不要看推荐。 |
| 独立挑战 | 落子前隐藏建议。对手回应后，回看自己上一手的得失。需要帮助时仍可主动查看。 |

<p align="center">
  <a href="docs/screenshots/tutor.png"><img src="docs/screenshots/tutor.png" width="32%" alt="黑棋约落后 5.8 目，数字标出从 D3 连接的变化"></a>
  <a href="docs/screenshots/projection.png"><img src="docs/screenshots/projection.png" width="32%" alt="比较 D3、E4、E6 后，黑棋在 E4 打吃的推演结果更好"></a>
  <a href="docs/screenshots/explore.png"><img src="docs/screenshots/explore.png" width="32%" alt="死活题中黑棋试下 A9，白棋在 F5 逃出，讲解显示白棋还有三口气"></a>
</p>

1. **先看局部。** 左图黑棋若走 D3，可以把分开的棋连成一块，连好后共用五口气。绿圈是第一手，蓝色数字是后续。红圈标出只剩一口气的相邻棋块，金圈表示还有两口气。
2. **再比全局。** 点「比走法」。中图里黑棋若走 E4，可以把两颗白子逼到只剩一口气。如果白棋在 E6 逃，黑棋能回到 C6 救子。点「推演全局」自动播放，点「返回原局」保留棋谱和待确认的落点。
3. **试试别的走法。** 右图是死活练习第一题。黑棋没堵住最后一口气，跑去下了 A9。白棋马上走 F5，接出来就有三口气。你可以继续追、停一手、悔棋，或点「回到题解」从刚才的局面再想。

### 哪一手改变了局面？

推演时点「关键转折」，再点手数跳到当时的局面。有补救手时，点「改走」重新推演，再点「返回原走法」比较。

实战中点「点目复盘」，最多选出三处关键攻防。下图里，白棋第 20 手走 F8，五手后被提掉三子。如果改走 E2，就能给 E3 这块棋多留一口气。点「遮住答案，重下这手」试试你的选择，原局不会改变。回到「棋局回放」下方的「关键手训练」，还能重练最近保存的 24 个局面。

<p align="center">
  <a href="docs/screenshots/recap.png"><img src="docs/screenshots/recap.png" width="32%" alt="点目复盘展示三处关键攻防及补救建议"></a>
  <a href="docs/screenshots/retry.png"><img src="docs/screenshots/retry.png" width="32%" alt="关键手训练还原第 20 手前的局面，等你执白试下"></a>
  <a href="docs/screenshots/straight.png"><img src="docs/screenshots/straight.png" width="32%" alt="第 16 课选择 E9 后白棋从左边钻入，黑棋可在 C9 提子"></a>
</p>

**如何读估分**　每个候选先检查对方最多三种短线应法，再挑一条变化向后推演。AI 兼顾丢子风险和推演结果，优先推荐合理且能领先的路线。若最初的候选都落后，会尝试其他合适的起手。领先和落后都从你执棋的一方计算。每个终局分数只代表这次推演，对方改变下法就可能改变结果。

双方采用相同的搜索强度。前六手用挑战档分析，随后用高级档，每走至多三手重新判断。双方连续停手后按盘面估分，已计贴目，未自动扣除死子。重复局面或手数上限会让推演提前停止。实战应手可能不同，AI 会随局面调整建议。

## 看图试三手

三张图都轮到黑棋。点图片可以放大，想好下一手，再展开对应的问题看答案。

<p align="center">
  <a href="docs/screenshots/lesson.png"><img src="docs/screenshots/lesson.png" width="32%" alt="学习指南第 5 课，左右两个被白棋围住的空点，哪一个能提子？"></a>
  <a href="docs/screenshots/atari.png"><img src="docs/screenshots/atari.png" width="32%" alt="深胡桃木棋盘与夜间模式，中央两颗黑子被打吃，金圈和红点标出棋块与最后一口气"></a>
  <a href="docs/screenshots/practice.png"><img src="docs/screenshots/practice.png" width="32%" alt="死活练习第 20 题，黑棋在上边围出三个连续空点，怎样做出两只眼？"></a>
</p>

<details>
<summary><strong>左图 · 学习指南</strong>　哪个空点能吃掉两颗白子？</summary>

**下在 G5。** 中间相连的两颗白子只剩 G5 这一口气。黑棋下进去先提走白子，自己就有了气。左边的 B5 吃不到白子，黑棋下进去也没气。

</details>

<details>
<summary><strong>中图 · 夜间对弈</strong>　金圈里的两颗黑子怎么逃？</summary>

**下在 F4。** 点一下黑子，金圈会标出连在一起的棋子，红点是它们最后一口气。黑棋沿红点接出去，就能和右边的黑棋连起来。

</details>

<details>
<summary><strong>右图 · 死活练习</strong>　上边三个空点，选哪一个能做活？</summary>

**下在 E9。** 占住最上面三个空点的正中间，左右各留一个空点。白棋不能直接下进任何一边，黑棋就有了两只真眼。

</details>

### 从数气到复盘

**35 节课**分成五个阶段，依次学习落子与数气、吃子与救棋、做眼与手筋、布局与方向、收官与复盘。答对小测会自动记录进度，也可以手动标记掌握。29 节课配有「练一练」，点一下就能接着做相关死活题。实战中遇到打劫、双打吃等棋形，点讲解下方的「学一招」就能跳到对应课程，再切回「对弈」接着下。

**80 道原题**分为启蒙、初级、中级和高级，每档 20 题，共收录 119 条教学变化。点「换方向」可旋转或镜像棋形，提示和解答跟着变。含原题共 530 个去重局面，同一题的不同方向共用进度。第 16 课「直四」左右两个中点都能练，第 35 课也能分别试试先提和先救。

**自由试下**允许在任何合法位置落子，白棋根据实战局面应对。正常答题时，部分数气、连接、打吃和提子题会按目标识别其他解法。确认没达成目标时记入错题，暂时无法判断的变化可以继续试下。主动点「自由试下」或查看演示都不影响成绩。

**我的练习记录**显示近七天的作答情况和建议复习的棋题、课程。答对后按连续成功次数安排在 1、3、7 或 14 天后复习。「今日三题」优先照顾错题和到期练习，当天重开会保留题序和进度。

## 对弈时的小技巧

| 想做什么 | 怎么操作 |
| --- | --- |
| 选一个合适的落点 | 点「提示」，在讲解卡里切换编号，比较最多三个落点。选好后再确认落子。 |
| 看懂刚才的攻防 | 在「每手讲解」切换新手白话、进阶术语或关闭讲解。AI 回应后仍能看到自己上一手的解释。 |
| 避免点错位置 | 手机上点一次预览，再点同一位置或「确认落子」。13 路和 19 路可双指缩放，放大后单指拖动棋盘，也能点「还原棋盘」。键盘可用方向键选点、回车落子。 |
| 专心下棋 | 顶栏的专注图标可隐藏讲解与导航。设置里可放大文字，关闭教学标记，切换棋盘材质和夜间模式。 |
| 听听棋盘的区别 | 榧木、竹木、深胡桃木和宣纸各有落子声。打开「声音与触感」可试听，单独调整音效和环境声，选择松间微风或檐下细雨。振动需要设备和浏览器支持。 |
| 比较不同下法 | 在「棋局回放」退到轮你落子的那一手，换个点下就会创建分支。「导出棋谱」可复制当前分支截至这一手的 SGF。 |
| 自由摆棋 | 点「棋局回放」下的「自由摆棋」，可复制实战或自己摆出棋形，再轮流试下、撤销或查看 AI 分析。 |
| 结束对局 | 双方连续停一手后对局结束。点一颗死子可标记整块棋，分数随之更新。再点一次可取消。 |

**AI 怎么选点**　五档 AI 在设备上计算。挑战档通常向后推演到第 4 手，遇到连续打吃时会沿着逃跑路线继续算，检查接应和反提。它只搜索部分候选，可能漏算。形势条显示双方相对强弱，不代表获胜概率。开局大片未围住的空地仍然可以争夺。

**计分与存档**　9 路白贴 5.5 目，13 路和 19 路白贴 7.5 目。终局按盘面棋子与围空计分，手动标记的死子只在本次复盘中扣除。允许本地存储时，棋局、分支、回放位置、学习进度和偏好都保存在本机。新开对局或恢复其他存档时，当前非空棋局会自动存入「棋局存档」。

**导入 SGF**　在「棋局存档」里选择文件或粘贴棋谱，点「存入列表」，再点「恢复」。支持 9、13、19 路黑先单局主线，最多 1200 手，文件上限 512 KB。暂不支持让子、预摆、变化分支和多局文件。导入时忽略注释，按游戏贴目重新估算。

## 下载安装

[![Android 构建状态](https://github.com/JUSTTK/zen-go-mobile/actions/workflows/build-android.yml/badge.svg)](https://github.com/JUSTTK/zen-go-mobile/actions/workflows/build-android.yml)
[![iOS 构建状态](https://github.com/JUSTTK/zen-go-mobile/actions/workflows/build-ios.yml/badge.svg)](https://github.com/JUSTTK/zen-go-mobile/actions/workflows/build-ios.yml)

登录 GitHub，打开下表中的构建页面，选择最近一次成功的运行记录，在页面底部的 **Artifacts** 下载对应压缩包。

| 平台 | 构建页面 | 下载后 |
| --- | --- | --- |
| Android | [Build Android APK](https://github.com/JUSTTK/zen-go-mobile/actions/workflows/build-android.yml) | 解压 `ZenGo-Android-APK`，将 `release/app-release.apk` 传到手机安装。 |
| iPhone / iPad | [Build iOS IPA](https://github.com/JUSTTK/zen-go-mobile/actions/workflows/build-ios.yml) | 解压 `ZenGo-iOS-IPA`。其中的 `ZenGo-v1.0.0-iOS-unsigned.ipa` 未签名，需要签名后才能安装。 |

Android 工作流每次构建都会生成新的签名，旧版可能无法直接覆盖安装。卸载会清除本地数据，请提前导出想保留的棋谱。

## 本地构建

游戏使用 HTML5 Canvas 和原生 JavaScript，移动端通过 Capacitor 6 封装。原生工程的最低系统目标为 Android 5.1（API 22）和 iOS 13。

在项目根目录使用 Node.js 20 或更新版本运行测试。围棋规则、选点、后台计算、题解、课程、每日练习和音效测试只用到了 Node.js 内置模块。

```bash
npm test
```

需要原生安装包时，安装依赖并同步 `www/` 下的静态资源。

```bash
npm install
npm run sync

# 按目标平台选择一个工程
npm run android  # Android Studio
npm run ios      # Xcode，需要 macOS
```

<details>
<summary>项目目录</summary>

```text
www/                  离线应用、棋盘、题库和课程
  engine.js           围棋规则、局部搜索和逐手讲解
  tutor.js            全局观察、候选路线和后续推演
  turning.js          形势转折、提子得失和补救手分析
  teaching.js         教学卡、路线比较和独立推演棋盘
  board-tools.js      棋盘缩放、平移和教学标记
  retry.js            关键手重练与本地练习记录
  library.js          棋局存档、SGF 导入与自由摆棋
  puzzle-ai.js        死活试下的局部应对和提示
  analysis.js         后台计算与无 Worker 环境的本地回退
  audio.js            本地合成音效、环境声和振动
  study.js            每日练习、互动课程和进度
tests/                Node.js 自动化测试
docs/screenshots/     README 使用的游戏截图
assets/               应用图标、启动页和插画说明
android/              Android 原生工程
ios/                  iOS 原生工程
.github/workflows/    APK 和 IPA 构建流程
capacitor.config.json 跨端配置与应用标识 com.zengo.offline
```

</details>
