# 行事曆只讀 Google 日曆（OAuth 唯讀），唔喺 app 內存日程

兩位成員都用 Google 日曆，所以行事曆嘅日程一律由 Google 日曆讀出嚟，app 唔另外儲存日程，亦唔寫返去 Google。每位成員喺設定用 OAuth 連接（權限只有 `calendar.readonly`），伺服器保存 refresh token（Firestore `googleCalendar/{uid}`，規則禁止任何客戶端讀寫），打開行事曆時由 `/api/calendar` 即時讀兩個人嘅日程；每朝 08:00 推送亦用同一個 token 讀今日日程。

## Considered Options

- **app 內新增日程**：兩個人已經喺 Google 日曆記嘢，再記多一次唔會有人用。
- **iCal 私人網址**：唔使 OAuth，但要喺電腦版逐個日曆複製網址，重複活動、例外日子同時區要自己展開，容易出錯。
- **雙向同步／任務寫入 Google**：要處理衝突、刪除同重複活動嘅修改，工作量大好多，亦會令 Google 日曆出現重複資料。
- **cron 定時同步入 Firestore**：多一份要保持一致嘅資料同延遲，即時讀已經夠快。

## Consequences

- 要喺 Google Cloud 開 OAuth client，同意畫面要發佈成「正式版」（「測試」狀態嘅 token 七日失效）；app 未經 Google 驗證，連接時會見到「未經驗證」警告。
- Google 撤銷 token 時，該成員嗰欄顯示「需要重新連接」，其他功能照常。
- 冇網絡時只顯示呢部機上次讀到嘅結果（localStorage）。
- iPhone 主畫面版 app 跳去 Google 同意畫面後，可能喺 Safari 返嚟；只要喺嗰度登入咗都可以完成連接。
