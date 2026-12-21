# Expo 示例 App（BR Sample）计划（2026-12-21）

本仓库 `betterrewards-samples` 放 BetterRewards 客户端 SDK 的示例 App，与开源主仓库 `betterrewards` 分开。

用一个最小的 Expo App 在模拟器和真机上验证 `@betterrewards/expo`。单测覆盖不到的三件事：

1. Config Plugin 生成的原生配置：iOS Associated Domains（`applinks:`）、Android App Links（`autoVerify`）、Play Install Referrer 原生模块。
2. 原生模块实际可用：Install Referrer 读取、`expo-secure-store` 持久化。
3. 真实链路：短链 → 打开 App → 点击入库 → `identify` 绑定 → 用 `appAccountToken` / `obfuscatedAccountId` 购买 → 实例把佣金记给推广者。

阶段 1（Android 模拟器）和阶段 2（iOS 模拟器）已经完成：Maestro 流程在 `_internal/tests/mobile/flows/sdk/`，由 `_internal/tests/mobile/run-android.sh sdk` 和 `_internal/tests/mobile/run-ios.sh sdk` 构建本 App、跑流程并查库核对。本 App 只保留 SDK 测试用的调试页；通过 RevenueCat 卖订阅是 `expo-revenuecat/` 目录的独立示例，不在这里。

## 已定的决定

| 项 | 决定 |
| --- | --- |
| 应用标识 | 新建示例专用：iOS bundle ID 和 Android package name 都用 `network.betterrewards.sample.expo`（建好后不能改；以后其他示例并排用 `sample.swift`、`sample.kotlin`） |
| 商店应用名 | `BetterRewards Sample (Expo)`（App Store Connect / Play Console） |
| 桌面显示名 | `BR Sample` |
| URL scheme | `brsample` |
| EAS 项目 slug | `betterrewards-sample-expo` |
| 真机阶段的实例 | cloud 上新开一个托管实例，只给这个示例用 |
| 构建 | EAS 本地构建（`eas build --local`），不走 EAS 云端构建 |

## 仓库和依赖

- 仓库：`betterrewards-samples`（GitHub `betterrewards/betterrewards-samples`，公开），本示例在 `_internal/tests/expo-sdk-app/`；示例放在仓库根目录，一个示例一个文件夹（如 `expo-revenuecat/`）。
- 不放进开源主仓库：RN / Expo 依赖、原生工程、锁文件和 CI 不进主仓库；示例和真实接入方一样从 npm 安装 SDK。
- SDK 来源：
  - 本地开发：主仓库 `plugins/clients/expo` 的 `npm pack` tarball（`BR_SDK=local`，脚本是本目录的 `scripts/use-local-sdk.sh`），能在 SDK 发版前验证改动，同时检验发布包的 `files` 清单
  - 示例仓库 CI：npm 上的 `@betterrewards/expo` 正式版本；SDK 发新版后重跑
  - 现状（2026-12-21）：`package.json` 固定 npm 上的 0.2.1；本地 tarball 只在验证未发布的 SDK 改动时用，以 `--no-save` 安装
- 主仓库的 `e2e-app-store` / `e2e-google-play` 工作流只依赖 bundle ID / package name 和装在手机上的构建，不依赖本仓库代码。
- 仓库公开后，在主仓库 `plugins/clients/expo/README.md` 加一行指向本示例。
- 技术栈：Expo SDK 最新版、Expo Router、development build（Expo Go 不加载自定义原生模块）、`expo-secure-store`、`expo-clipboard`；阶段 3 再加直接通过 App Store / Google Play 购买的库。
- `app.config.ts` 读环境变量，按 profile 切换：

  | 变量 | local（模拟器） | cloud（真机） |
  | --- | --- | --- |
  | `BR_INSTANCE_URL` | `http://10.0.2.2:3520`（Android）/ `http://localhost:3520`（iOS） | 托管实例的 APP_URL |
  | `BR_TRACKING_DOMAIN` | `go.example.test` | 托管实例的 TRACKING_DOMAIN |
  | URL scheme | `brsample` | `brsample` |

- `eas.json` 三个 profile：`development`（dev client，模拟器）、`preview`（内部分发 / Play 内部测试）、`production`（TestFlight）。

## App 内容：一个调试页

每个控件都有 `testID`，给 Maestro 用。

| 区块 | 内容 |
| --- | --- |
| 状态 | 平台、instanceUrl、当前 referral（clickId、推广者、折扣）、本地用户 ID |
| 用户 | 生成用户（随机 UUID，存本地）、Identify、Identify + signup、退出（`clearAttribution`） |
| 推广码 | 输入框 + Apply（显示 `ok` 或失败原因） |
| 购买参数 | 输入 productId / basePlanId → `getPurchaseAttribution`，显示 offerId、`getAppleAppAccountToken()`、`getGooglePlayObfuscatedAccountId()` |
| 上报 | 手填 transactionId / purchaseToken → `reportConversion` |
| 其他 | Refresh、`retryPendingIdentify` |
| 阶段 3 | 直接通过 App Store / Google Play 订阅购买按钮（iOS 带 `appAccountToken`，Android 带 `obfuscatedAccountId`，有 offerId 时带 offerToken） |

另有 `app/+native-intent.tsx`，用 `isReferralLink` 把短链导回首页。

## 阶段 3：真机，对接 cloud 托管实例

准备：

1. cloud 上开一个托管实例（例如 `sample-expo`），配好 `TRACKING_DOMAIN`、**Integrations → Tracking & links → Mobile app links**（Team ID、bundle ID、App Store ID、package name、签名证书指纹），确认 `/.well-known/apple-app-site-association` 和 `/.well-known/assetlinks.json` 在短链域名上可访问。
2. App Store Connect：注册 bundle ID、新建 App、建一个月订阅（及推荐优惠产品），配 App Store Server Notifications V2 指向托管实例。
3. Play Console：新建 App、内部测试轨道、一个订阅和优惠，配 RTDN（Pub/Sub）指向托管实例，加许可测试账号。
4. 把托管实例的 App Store / Google Play 凭证接上（与现有 e2e 同样的方式）。

手动清单（各平台一轮）：

| # | 场景 | 期望 |
| --- | --- | --- |
| 1 | iPhone 已装，从备忘录 / 信息点短链 | 直接打开 App，记录点击 |
| 2 | iPhone 未装，点短链 | 落地页复制推广码 → 装 TestFlight 包 → 粘贴后归因 |
| 3 | Android 已装，点短链 | App Links 直接打开 App |
| 4 | Android 未装，点短链 | 落地页 → Play 内部测试安装 → 首次启动读到 Install Referrer |
| 5 | 两端各买一次订阅（沙盒 / 许可测试） | 实例出现推荐和佣金 |
| 6 | 退款或撤销 | 佣金被冲回 |

跑通后，把现有 `e2e-app-store` / `e2e-google-play` 的 `lifecycle` 工作流指向这个 App（新的 bundle ID / package name 和沙盒账号），录新的回放数据提交到 `apps/app/test/fixtures/recorded/`。

## 前置条件（阶段 3 仍缺）

- `eas-cli`（`eas build --local` 仍需登录 Expo 账号并 `eas init` 绑定项目）；它是本 App 的 devDependency，用 `npx eas` 跑，不需要全局安装
- Expo 账号（EAS 本地构建也要登录）
- App Store Connect 和 Play Console 里新建 `network.betterrewards.sample.expo`（这两处都不能用 API 建 App）
- iOS 本地构建真机签名：Apple Developer 证书和描述文件（`eas credentials` 可生成）

阶段 1–2 的工具链（JDK 17 由 `.mise.toml` 固定、Android SDK + 模拟器、Maestro、CocoaPods、Xcode 首次启动）见 `_internal/tests/mobile/README.md`。

## 待确认的风险

- **cloud 托管实例目前没有设置 `TRACKING_DOMAIN` 的入口**：provision 只写了 hosts 和 APP_URL。阶段 3 之前要么给 cloud 加这个变量（及短链域名的 DNS / 证书），要么手动给这个实例设置。没有它就没有短链，也就测不了 Universal Links / App Links。
- Android App Links 的自动验证要求 assetlinks.json 里的指纹和实际签名一致：本地构建用 EAS 管理的 keystore，Play 内部测试走 Play 应用签名，两套指纹都要填。
- TestFlight 订阅每天续订，最多 6 次一周；退款场景要用 App Store Connect 的沙盒退款，节奏较慢。
