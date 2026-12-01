# FoodiePin（FP）｜美食收藏與 FoodRadar 菜單

## 唯一正式架構
- 前端：本 Repo 的 **GitHub Pages**。
- 個人帳號：既有 Supabase 專案 `unapiwajmgqqtdkixaab` 的 Auth。
- 個人收藏：同專案的 `public."FP_Bookmarks"`，使用 RLS 保證每個人僅能看到自己資料。
- 食物解析：`supabase/functions/fp-api/index.ts`，已部署為 Supabase Function `fp-api`。Gemini Key 由 Supabase Vault 提供，Apify Token 已從既有私人設定檔移至 Supabase Vault，IG/FB 擷取經過後端授權且不在前端保存憑證。
- 餐廳、菜單、價格：**只向 FR 正式 SQLite 查詢**，FP 不複製或另建餐廳主資料庫。
- 資料來源：原本 Google Sheets 的 1 位會員、15 筆收藏、58 筆趨勢資料已匯入 Supabase，原始檔與 Google Drive 備份均保留；匿名/不明所有權的舊收藏**不會冒認是任何使用者的紀錄**。
- 完全不使用 GAS 或 Cloudflare Workers，也不新增 Firebase 或 Cloud Run。

## Supabase 資料表（只有 5 張，全部 `FP_` 開頭）
| 資料表 | 位置 | 功能 |
| --- | --- | --- |
| `FP_Bookmarks` | `public` | 使用者個人美食收藏 |
| `FP_Trends` | `public` | 成功解析的美食紀錄 |
| `FP_LegacyAccounts` | `fp_private` | **一次性遷移**舊 GAS 會員，含原 SHA-256 摘要 |
| `FP_LoginAttempts` | `fp_private` | 阻擋舊密碼暴力猜測 |
| `FP_AIRateLimits` | `fp_private` | 避免 AI API 免費額度被濫用 |

`fp_private` 不暴露 Data API；兩張 `public` 表使用嚴格權限與 RLS。沒有任務池、分片、Checkpoint、Snapshot、額外備份資料表。SQL 函式也統一使用 `FP_` 名稱。

詳細 **一次性清理說明** 請看 [docs/FP_DATABASE.md](docs/FP_DATABASE.md)。只會列出 FP 專屬物件，絕不清除共享 Supabase 其他專案資料。

## 部署驗收
GitHub master 為 Pages；每次修改需經 GitHub Actions 真實瀏覽器驗證，並上傳截圖。自動回歸測試使用**瀏覽器隔離的假收藏**，絕不在正式表寫入測試店家；真實解析路徑已於 2026-12-01 GitHub Actions run 46563334216 驗證成功，測試資料已清除。網站部署成功不代表登入、同步或 AI 功能驗收成功。
原始 GAS Apps Script 程式碼保留於 Git 歷史，不再使用或部署。
