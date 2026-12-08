# 相簿只存 Google 相簿共享連結，唔喺 app 內存相

相簿功能唔自己儲存或顯示相片，每本相簿只係一條 Google 相簿共享相簿連結，撳入去由 Google 相簿 app 打開。原因：Firebase Storage 要轉 Blaze 付費計劃；Google 相簿 Library API 由 2025 年 3 月起只准 app 讀自己上載嘅相、亦唔可以經 API 分享相簿，做唔到「兩人喺 Google 相簿任意加相、app 即時見到」。共享相簿本身已經做好兩人同步、影片同容量，成本係零。

## Considered Options

- Vercel Blob／Firebase Storage 自存相片：要處理壓縮、容量同影片，伴侶喺 Google 相簿加嘅相唔會出現。
- Google Photos Library API：只見到經 app 上載嘅相，登入會有「未驗證應用程式」警告，工程量大。

## Consequences

App 入面冇相片縮圖，只有成員自己揀嘅一張封面相（壓縮後存喺相簿入口）；日後如要喺 app 內睇相，要重新評估 API 方案。
