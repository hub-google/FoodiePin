# FP 專屬 Supabase 資料表與清除手冊

**專案代碼：FP。所有新建資料表均為 `FP_...`，不為功能建立不明用途的「通用／暫存／抽象」資料表。**

使用中的 Supabase Project ID：`unapiwajmgqqtdkixaab`（此為多專案共用 DB，**切勿刪除 Supabase Project**）。

## 這個系列只有 5 張表

| Schema | 完整 SQL 名稱 | 內容與必要性 | 可否暫時刪除？ |
| --- | --- | --- | --- |
| `public` | `public."FP_Bookmarks"` | 每個登入會員的美食收藏。使用 RLS，不能讓 A 看到 B 的資料 | 不可，正式資料 |
| `public` | `public."FP_Trends"` | 美食解析成功的統計／趨勢紀錄；不存 FR 菜單 | 可在明確放棄歷史趨勢時清除 |
| `fp_private` | `fp_private."FP_LegacyAccounts"` | 1 筆舊帳號及其 SHA-256 摘要；只在舊帳號遷移時驗證 | 完成舊會員領回後可移除 |
| `fp_private` | `fp_private."FP_LoginAttempts"` | 舊帳號密碼防猜測 | 移除舊帳號遷移功能後可移除 |
| `fp_private` | `fp_private."FP_AIRateLimits"` | AI API 配額／成本防濫用 | 正式提供 AI 功能期間應保留 |

其餘 FP 專用 SQL 函式也使用 `FP_` 前綴：`"FP_LegacyVerify"`、`"FP_LegacyFinalize"`、`"FP_AIRateLimit"`、`"FP_GeminiKey"`、`"FP_ApifyKey"`。Edge Function 名稱是 `fp-api`（平台允許的命名格式），原始碼在 `supabase/functions/fp-api/`。

## 清點（安全、只查詢）

```sql
-- 只列出 FP 表，不會碰其他專案
select table_schema,table_name
from information_schema.tables
where (table_schema='public' and table_name like 'FP_%')
   or (table_schema='fp_private' and table_name like 'FP_%')
order by table_schema,table_name;

-- 看 FP 資料筆數
select 'FP_Bookmarks' as name,count(*) from public."FP_Bookmarks"
union all select 'FP_Trends',count(*) from public."FP_Trends"
union all select 'FP_LegacyAccounts',count(*) from fp_private."FP_LegacyAccounts"
union all select 'FP_LoginAttempts',count(*) from fp_private."FP_LoginAttempts"
union all select 'FP_AIRateLimits',count(*) from fp_private."FP_AIRateLimits";
```

## 將來要完整移除 FP（**手動、不可自動執行**）

先匯出 FP 資料，停用 FP 網站與 `fp-api` 函式，確認不再使用；然後才可**自行明確執行**下列 SQL。程式與部署流程絕不主動執行：

```sql
begin;
drop function if exists public."FP_LegacyVerify"(text,text);
drop function if exists public."FP_LegacyFinalize"(text,text,uuid);
drop function if exists public."FP_AIRateLimit"(text,integer,integer);
drop function if exists public."FP_GeminiKey"();
drop function if exists public."FP_ApifyKey"();
drop table if exists public."FP_Bookmarks";
drop table if exists public."FP_Trends";
drop schema if exists fp_private cascade;
commit;
```

**不得**刪除 `auth.users`、`public` schema、其他功能的資料表、FR SQLite、Hugging Face，或整個 Supabase 專案。FP 可能在共用 `auth.users` 建立新會員，清除帳號需另行列出 `raw_app_meta_data` 的 `fp_migrated` 身分並逐一審核，避免誤刪其他應用共用的身分。

FP 專用 Vault Secret 只有 2 個：`FP_GEMINI_API_KEY`、`FP_APIFY_TOKEN`。將來移除 FP 時須另外在 Supabase Vault 檢查這兩個 Secret 並刪除；它們不是資料表，不要誤刪其他專案共用的 Vault 設定。

## 遷移與資料保護

原資料：Google Sheets `FoodiePin`；Drive 已備份 `FoodiePin-GAS-legacy-backup-2026-12-01`（ID `1MC5dtk3JQ6uhdxLC7O1W1Izwizo3GNsNddzdXOw1_Uo`）。

原 Sheets 有 1 筆舊帳號、15 筆收藏、58 筆美食趨勢；全部匯入 Supabase。**但原收藏 `User_ID` 不等於該舊帳號 ID**，因此 15 筆資料只能保留在未驗證歸屬的遷移區，不能自動掛到這名會員。使用者登入後可用「匯入此裝置舊收藏」功能在同意後匯入；無法聲稱無法識別的雲端舊收藏已經由帳號領回。
