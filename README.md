<div align="center">

<img src="www/icon-512.png" width="76" height="76" alt="弈境围棋图标">

# 弈境围棋 · ZenGo

**这手棋，为什么下在这里？**

离线对弈 · 25 节互动课 · 40 道死活题 · 无广告

[浏览器试玩](#开始下棋)　[手机界面](#看图试三手)　[下载安装](#下载安装)　[本地构建](#本地构建)

</div>

[![弈境围棋九路人机对弈，右侧同时讲解黑棋的空三角和白棋的分断，并提供回放与悔棋操作](docs/screenshots/game.png)](docs/screenshots/game.png)

黑棋刚下在 **F5**，白棋就从 **E7** 切断了黑棋。如果黑棋先走 **D6** 呢？对弈时点「退回看建议」，就能回到那一手，换个走法，再切回主线比较。

## 开始下棋

下载并解压[项目源码](https://github.com/JUSTTK/zen-go-mobile/archive/refs/heads/main.zip)，保留完整的 `www/` 目录，用浏览器打开 `www/index.html` 就能离线玩，无需安装开发工具。

- **第一次接触围棋**　从「学习指南」第 1 课开始。先学落子和数气，再试着吃掉一颗白子。每课都有棋盘演示和一道小测。
- **想练几分钟**　打开「死活练习」，选一道启蒙题。你执黑，白棋自动回应。卡住时点「提示」，想慢慢看就点「演示」，再用「下一手」逐步查看。
- **想下一整局**　点「新对局」，选 9 路快棋、13 路或 19 路。可以和五档难度的本地 AI 对弈，也可以两人共用一块屏幕。

## 看图试三手

三张图都轮到黑棋。点图片可以放大，想好下一手，再展开对应的问题看答案。

<p align="center">
  <a href="docs/screenshots/lesson.png"><img src="docs/screenshots/lesson.png" width="32%" alt="学习指南第 5 课，左右两个被白棋围住的空点，哪一个能提子？"></a>
  <a href="docs/screenshots/atari.png"><img src="docs/screenshots/atari.png" width="32%" alt="深胡桃木棋盘与夜间模式，中央两颗黑子被打吃，金圈和红点标出棋块与最后一口气"></a>
  <a href="docs/screenshots/practice.png"><img src="docs/screenshots/practice.png" width="32%" alt="死活练习第 14 题，黑棋在上边围出三个连续空点，怎样做出两只眼？"></a>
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

**25 节课**分成五个阶段，依次学习落子与数气、吃子与救棋、做眼与手筋、布局与方向、收官与复盘。答对小测会自动记录进度，也可以手动标记掌握。部分课程末尾还有「练一练」，点一下就能接着做相关死活题。

**40 道题**分为启蒙、初级、中级和高级，每档 10 题。先从提子、救棋和做眼练起，再挑战倒扑、征子、对杀、双活和劫争。答错的题会进入错题本，做对后自动移出。看演示不会计为解题成功。题库按预设的教学路线判题，其他可行走法可能尚未收录。

## 对弈时的小技巧

| 想做什么 | 怎么操作 |
| --- | --- |
| 选一个合适的落点 | 点「提示」，把棋盘上的数字和讲解中的选点理由对照起来看。 |
| 看懂刚才的攻防 | 在「每手讲解」切换新手白话、进阶术语或关闭讲解。AI 回应后仍能看到自己上一手的解释。 |
| 避免点错位置 | 手机对弈默认先预览，再点同一位置或「确认落子」。键盘用户可聚焦棋盘，用方向键选点、回车落子。 |
| 换一块棋盘 | 在设置里切换榧木、竹木、深胡桃木或宣纸，调整夜间模式、坐标和手数。落子声和微风声可以分别开关。 |
| 比较不同下法 | 在「棋局回放」退到轮你落子的那一手，换个点下就会创建分支。「导出棋谱」可复制当前分支截至这一手的 SGF。 |
| 结束对局 | 双方连续选择「停一手」即结束。打开「点目复盘」查看形势曲线，跳回变化最大的一手之前。 |

**计分与存档**　9 路白贴 5.5 目，13 路和 19 路白贴 7.5 目。形势条和地盘标记仅供参考，终局按盘面棋子与围空计分，不自动移除死棋。允许本地存储时，棋局、分支、回放位置、学习进度和偏好都保存在本机。新局会替换旧局，想保留棋谱请先导出。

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

在项目根目录使用 Node.js 20 或更新版本运行测试。规则、选点、题解和课程测试只用到了 Node.js 内置模块。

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
tests/                围棋规则、教学与题解回放测试
docs/screenshots/     README 使用的游戏截图
assets/               应用图标、启动页和插画说明
android/              Android 原生工程
ios/                  iOS 原生工程
.github/workflows/    APK 和 IPA 构建流程
capacitor.config.json 跨端配置与应用标识 com.zengo.offline
```

</details>
