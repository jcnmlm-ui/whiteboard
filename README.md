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
whiteboard/supabase.js                 supabase-js 2.120.0（已內附，不依賴 CDN）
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
   - **Site URL** 與 **Redirect URLs** 都加上你的 GitHub Pages 網址，例如 `https://你的帳號.github.io/whiteboard/`。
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


## 更新紀錄：對齊、畫筆、日夜、縮放

- **對齊與平均分佈**：選兩個以上的項目 → 工具列「對齊」→ 靠左／置中／靠右／靠上／置中／靠下；選三個以上可「水平／垂直平均分佈」。便條、群組、筆跡都能一起對齊。便條對齊後會重新判斷屬於哪個群組，留在群組裡的會把框線撐大。
- **群組框線**：拖右下角圓點縮小時會把裡面的便條往內擠；空間不夠、擠成重疊時會自動整齊排列（可復原）。另有「貼合內容」「整齊排列」兩顆按鈕。
- **日夜背景**：標題列右邊的 🌓 一鍵切換（跟隨系統／日間／夜間）。選單可切換白板背景（點點／方格／空白）。
- **畫筆**：右下角 ✏️（快捷鍵 P）。筆色 6 種、粗細 3 種、橡皮擦（E）。筆跡可以選取、移動、換色、刪除、復原，會跟著便條一起同步。移動畫面：按住空白鍵拖曳、滑鼠中鍵、或雙指。
- **縮放**：滾輪每一格約 15%，連續滾動平滑變化；`+` `-` `0` 快捷鍵；右下角顯示目前百分比，點一下回到 100%。選單可把滾輪改成「平移」（Ctrl＋滾輪仍是縮放）。

### 升級資料庫（只要一次）
筆跡存在原本的 `sh_items` 表，需要多允許一個種類。到 Supabase SQL Editor 執行 `supabase/upgrade_draw.sql`。沒執行的話，其他功能照常，只是筆跡會停在本機、不會同步。

### 第三方元件
畫筆平滑曲線使用 [perfect-freehand](https://github.com/steveruizok/perfect-freehand)（MIT 授權），已打包成 `whiteboard/freehand.js`。
