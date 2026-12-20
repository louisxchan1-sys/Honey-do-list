# Honey-do 家務清單

兩個人共用的家務清單 PWA：新增事項、指派給誰、到期日、完成打勾，兩部手機即時同步，可加到主畫面，離線也看得到。

<img src="docs/screenshot-list.png" width="280"> <img src="docs/screenshot-edit.png" width="280">

技術：Vite + React + TypeScript、Firebase Auth（Google／電郵）+ Firestore、vite-plugin-pwa，部署於 Vercel。

## 一、建立 Firebase 專案（約 10 分鐘）

1. 到 <https://console.firebase.google.com> →「建立專案」，名稱例如 `honey-do`（Google Analytics 可關閉）。
2. **Authentication** →「開始使用」→ 在「登入方式」啟用 **Google** 和 **電子郵件／密碼**。
3. **Firestore Database** →「建立資料庫」→ 選 **正式版模式**，地區選 `asia-east2 (香港)`。
4. Firestore →「規則」分頁 → 把本倉 [`firestore.rules`](firestore.rules) 全文貼上 →「發布」。
5. 專案設定（齒輪）→「一般」→ 最底「你的應用程式」→ 按 `</>` 新增網頁應用程式 → 抄下 `firebaseConfig` 六個值。

## 二、部署到 Vercel

1. <https://vercel.com/new> → 匯入 GitHub 倉 `Honey-do-list`（Framework 會自動認出 Vite）。
2. 「Environment Variables」逐項加入（值來自上面第 5 步）：

   | 名稱 | 對應 firebaseConfig |
   |---|---|
   | `VITE_FIREBASE_API_KEY` | apiKey |
   | `VITE_FIREBASE_AUTH_DOMAIN` | authDomain |
   | `VITE_FIREBASE_PROJECT_ID` | projectId |
   | `VITE_FIREBASE_STORAGE_BUCKET` | storageBucket |
   | `VITE_FIREBASE_MESSAGING_SENDER_ID` | messagingSenderId |
   | `VITE_FIREBASE_APP_ID` | appId |

3. 按 Deploy，得到網址如 `https://honey-do-xxx.vercel.app`。
4. 回到 Firebase → Authentication →「設定」→「已授權網域」→ 加入這個 Vercel 網域（否則 Google 登入會失敗）。

## 三、兩部手機開始用

1. 你用手機打開網址 → 登入 →「建立新的家」→ 右上齒輪會見到 6 位數邀請碼。
2. 伴侶打開同一網址 → 登入 → 輸入邀請碼 →「加入伴侶的家」。
3. 加到主畫面：iPhone 用 Safari「分享 → 加入主畫面」；Android 用 Chrome「安裝應用程式」。

> 如 iPhone 主畫面版 Google 登入彈窗有問題，可改用電郵登入。

## 四、開啟通知（一次性設定）

會通知：對方新增任何事項、改派事項給你、對方完成事項、每朝 8 點（香港時間）今日到期／已過期摘要。用 FCM Web Push＋Vercel 免費 API 及 Cron，毋須升級 Firebase Blaze。

1. Firebase → 專案設定 →「Cloud Messaging」→「網路設定」→「網路推播憑證」→「產生金鑰組」，複製金鑰。
2. Firebase → 專案設定 →「服務帳戶」→「產生新的私密金鑰」，下載 JSON 檔（保密，勿上載 GitHub）。
3. Vercel → Settings → Environment Variables 加入三項（Production）：

   | 名稱 | 值 |
   |---|---|
   | `VITE_FIREBASE_VAPID_KEY` | 第 1 步的金鑰 |
   | `FIREBASE_SERVICE_ACCOUNT` | 第 2 步 JSON 檔的全文 |
   | `CRON_SECRET` | 任意一串長亂碼（保護每朝摘要 API） |

4. Vercel → Deployments → 最新一次 →「Redeploy」。
5. 每部手機：iPhone（iOS 16.4 或以上）**先加到主畫面、從主畫面打開**，再到 ⚙️ 設定 →「通知」→「開啟」，會即時收到一則測試通知。

## 本機開發

```bash
npm install
cp .env.example .env.local   # 填入 Firebase 設定
npm run dev
```

用 Firebase 模擬器測試（不用真專案）：`.env.local` 設 `VITE_USE_EMULATOR=true`、`VITE_FIREBASE_PROJECT_ID=demo-honey`、`VITE_FIREBASE_API_KEY=demo`，再執行 `npx firebase-tools emulators:start --only auth,firestore --project demo-honey`。

Firestore 規則測試：`npm run test:rules`（用模擬器，需要 Java 25 或以上）。

## 資料結構

- `users/{uid}`：`householdId`、`joinCode`、`fcmTokens`（開了通知的裝置）
- `households/{id}`：`members`（最多 2 人）、`memberNames`、`inviteCode`
- `households/{id}/tasks/{taskId}`：`title`、`note`、`assignee`（uid 或 `both`）、`dueDate`（YYYY-MM-DD）、`done`、`doneAt`、`doneBy`
- `invites/{code}`：`householdId`
