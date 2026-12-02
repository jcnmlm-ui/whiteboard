# 隨手板

隨手記錄 → 白板整理 → 日期倒數。電腦、手機都能用，前端放 GitHub Pages，資料放 Supabase。

## 功能

- **快速記錄**：底部輸入框 Enter 就記下；自動辨識「明天 14:30」「下週一」「12/25」「3天後」；貼網址會自動變成連結；Ctrl+V 貼截圖、拖放或按 🖼 選圖。
- **白板**：拖曳、平移、縮放（滾輪＋Ctrl／雙指）；Shift 點選多選、Shift 拖曳框選（手機用右下 ☑ 多選模式）。
- **群組**：選 2 張以上按「▢ 群組」（或 G）；把便條拖進群組框就加入、拖出去就離開；可收合、貼合內容、改色；「解散群組」只拆外框，便條留在原位。
- **網址**：每張便條可有多個網址，卡片上是可點的標籤。
- **關聯**：選卡片按「🔗 關聯」再點另一張（或選兩張按「關聯這兩項」）；點線可加標籤、箭頭、反向；選取一張卡時，相關的卡片與線會凸顯，其他變淡。
- **日期與提醒**：卡片顯示倒數；「提醒」分頁依逾期／今天／之後分組；頁面開著時準時跳出提醒。
- **復原／重做**：所有動作（移動、群組、解散、刪除、關聯、編輯…）都可 Ctrl+Z；刪除、解散等動作跳出的提示條也有「復原」。
- **同步**：Supabase 即時同步；離線時照常使用，恢復連線後自動送出。

## 檔案

```
index.html / style.css / app.js   前端（純靜態，無需建置）
config.js                          填 Supabase URL 與 publishable key
vendor/supabase.js                 supabase-js 2.120.0（已內附，不依賴 CDN）
sw.js / manifest.webmanifest / icon-*.png   讓手機可「加入主畫面」、可離線開啟
supabase/schema.sql                資料表、RLS、即時同步、圖片 bucket
supabase/allow_me.sql              把你的 Email 加進白名單
```

## 部署步驟

### 1. Supabase

1. 後台 → SQL Editor，貼上並執行 `supabase/schema.sql`。
2. 打開 `supabase/allow_me.sql`，把 `you@example.com` 改成你的登入信箱，執行。
   > 資料表都用 `sh_` 開頭，放進已有其他用途的專案不會衝突；而且只有白名單內的 Email 能讀寫，同專案的其他使用者看不到、也寫不進來。
3. Authentication → URL Configuration：
   - **Site URL** 與 **Redirect URLs** 都加上你的 GitHub Pages 網址，例如 `https://你的帳號.github.io/suishou/`。
4. Authentication → Email Templates → **Magic Link**：在信件內容加一行 `驗證碼：{{ .Token }}`。
   > 手機把網站「加入主畫面」後，信中的連結會在瀏覽器開啟、不是在 App 裡；這時改輸入驗證碼就能登入。
5. Project Settings → API，複製 **Project URL** 與 **publishable key**（`sb_publishable_…`，或 anon key）。
6. 第一次成功登入之後，可到 Authentication → Providers → Email 關閉「Allow new users to sign up」，多一層保險。

### 2. GitHub Pages

1. 建一個新 repo，把這個資料夾的全部檔案放進去。
2. 編輯 `config.js`，填入 URL 與 key（這兩個本來就是公開用的，安全靠 RLS 與白名單）。
3. Settings → Pages → Source 選 `main` 分支、根目錄。
4. 開 `https://你的帳號.github.io/repo名稱/`，輸入 Email 登入。

> `config.js` 留空＝「試用模式」，資料只存在那個瀏覽器，可用來先看看功能。

## 操作速查

| 動作 | 電腦 | 手機 |
| --- | --- | --- |
| 記下 | 輸入框 Enter | 輸入後按「記下」 |
| 選取 | 點卡片；Shift 點選、Shift 拖曳框選 | 點卡片；☑ 多選模式 |
| 編輯 | 點已選取的卡片，或工具列「編輯」 | 同左 |
| 群組／解散 | G ／ Shift+G | 工具列按鈕 |
| 關聯 | L，再點另一張 | 工具列「關聯」 |
| 復原／重做 | Ctrl+Z ／ Ctrl+Shift+Z | 左上 ↶ ↷ |
| 全部顯示 | 右下 ⤢ | 同左 |

## 已知限制與下一步

- 提醒只在頁面開著時跳出。要「頁面關著也通知」需要伺服器端排程（Supabase `pg_cron` ＋ Edge Function 寄信或 Web Push），這是下一階段。
- 群組只有一層（群組裡不能再放群組）。
- 圖片上傳前會縮到最長邊 1800px；Storage 為私人 bucket，用 1 小時有效的簽名網址顯示。
- 沒有做衝突合併：同一張卡片在兩台裝置同時編輯，以最後寫入者為準。
