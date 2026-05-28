# Steam 限時免費遊戲 Discord 通知系統

## 1. 專案目標

建立一個低成本、自動化的系統，定期檢查 Steam 上是否有「限時免費可永久領取」的遊戲，並在 Discord 頻道通知使用者。

系統需滿足以下條件：

1. 每天自動檢查 Steam 限時免費資訊。
2. 發現新的限時免費遊戲時，透過 Discord 通知。
3. 同一個免費活動期間內不得重複通知。
4. 免費活動過期後，自動標記或刪除過期資料。
5. 儘量低成本或零成本部署。
6. 不需要 24/7 常駐 Discord Bot。
7. 避免大量爬取 Steam，降低被限流或封鎖的風險。

---

## 2. 建議技術架構

### 2.1 推薦架構

```text
Cloudflare Workers Cron Trigger
        ↓
抓取 Steam 限時免費資訊
        ↓
整理與標準化資料
        ↓
檢查資料庫是否已通知
        ↓
新活動 → 發送 Discord Webhook
        ↓
更新資料庫狀態
        ↓
清理過期活動
```

### 2.2 技術選型

| 類別   | 推薦技術                                                |
| ---- | --------------------------------------------------- |
| 執行環境 | Cloudflare Workers                                  |
| 排程   | Cloudflare Cron Triggers                            |
| 儲存   | Cloudflare KV 或 D1                                  |
| 通知   | Discord Webhook                                     |
| 語言   | TypeScript                                          |
| 資料來源 | SteamDB Free Promotions 頁面 + Steam Store appdetails |
| 部署   | Wrangler CLI                                        |

---

## 3. 非目標範圍

第一版不需要實作以下功能：

1. 不需要 Discord Slash Command。
2. 不需要 24 小時常駐 Bot。
3. 不需要登入 Steam 帳號。
4. 不需要自動領取遊戲。
5. 不需要掃描整個 Steam app list。
6. 不需要支援多伺服器、多頻道設定。
7. 不需要使用者帳號系統。

---

## 4. 核心功能需求

## 4.1 定期檢查 Steam 限免資訊

系統應每日自動執行檢查任務。

建議排程：

```text
每天 09:00、15:00、21:00，時區 Asia/Taipei
```

Cloudflare Workers Cron 可用 UTC 設定，因此需要換算：

```text
台灣時間 UTC+8

09:00 TPE = 01:00 UTC
15:00 TPE = 07:00 UTC
21:00 TPE = 13:00 UTC
```

Cron 設定範例：

```toml
[triggers]
crons = ["0 1,7,13 * * *"]
```

---

## 4.2 限時免費判斷

系統應只通知「可永久領取」的限時免費遊戲。

### 應通知

| 類型                    | 說明           |
| --------------------- | ------------ |
| Free to Keep          | 限時免費領取後永久保留  |
| 100% Off              | 原價遊戲在期間內變為免費 |
| Limited-time Giveaway | 限時贈送活動       |

### 不應通知

| 類型           | 說明              |
| ------------ | --------------- |
| Free Weekend | 僅限週末免費遊玩，不能永久保留 |
| Free to Play | 永久免費遊戲，不是限時領取   |
| Demo         | 試玩版             |
| Trial        | 試用版             |
| Playtest     | 測試版             |
| Prologue     | 序章版本，通常不是完整遊戲   |

---

## 4.3 Discord 通知

當發現新的限時免費活動時，系統應透過 Discord Webhook 發送 Embed 訊息。

通知內容至少包含：

```text
遊戲名稱
Steam 商店連結
活動類型
免費截止時間
剩餘時間
遊戲圖片
資料來源
提醒文字
```

Discord 訊息範例：

```text
🎁 Steam 限時免費可領

遊戲：Example Game
類型：Free to Keep
截止：2026-05-30 01:00 台灣時間
剩餘：2 天後結束
領取連結：https://store.steampowered.com/app/123456

請以 Steam 商店頁實際顯示為準。
```

---

## 4.4 去重通知

同一個免費活動期間內不得重複通知。

去重識別碼應使用：

```text
promotionId = appid + startAt + endAt
```

不要只使用 `appid`，因為同一款遊戲未來可能再次限時免費。

範例：

```text
123456:2026-05-27T00:00:00Z:2026-05-30T17:00:00Z
```

判斷邏輯：

```text
如果 promotionId 不存在：
    發送 Discord 通知
    寫入資料庫

如果 promotionId 已存在，且 notifiedAt 不為空：
    不重複通知

如果 promotionId 已存在，但資料有更新：
    更新 lastSeenAt、endAt 等欄位
```

---

## 4.5 過期資料清理

系統每次執行時都應檢查現有 active 活動是否過期。

建議策略：

```text
active → expired → 30 天後刪除
```

原因：

1. 避免資料來源短暫異常造成重複通知。
2. 保留除錯資訊。
3. 可追蹤歷史活動。
4. 未來可擴充成月報或紀錄查詢。

清理規則：

```text
若 endAt < now：
    status 改為 expired
    expiredAt 設為 now

若 status = expired 且 expiredAt 超過 30 天：
    刪除紀錄
```

---

# 5. 系統元件設計

## 5.1 Scheduler

負責定時觸發檢查任務。

Cloudflare Worker 需提供：

```ts
export default {
  async scheduled(event, env, ctx) {
    ctx.waitUntil(runDailyCheck(env));
  }
}
```

---

## 5.2 Fetcher

負責抓取限時免費資料。

第一版建議使用 SteamDB Free Promotions 頁面作為主要資料來源。

Fetcher 責任：

1. 抓取限免活動列表。
2. 解析 appid。
3. 解析遊戲名稱。
4. 解析活動類型。
5. 解析開始時間與結束時間。
6. 過濾非 Free to Keep 活動。
7. 回傳標準化資料。

標準化後的資料格式：

```ts
type GiveawaySourceItem = {
  appid: number;
  title: string;
  type: "free_to_keep" | "free_weekend" | "free_to_play" | "unknown";
  storeUrl: string;
  sourceUrl: string;
  startAt?: string;
  endAt: string;
  source: "steamdb" | "steam";
};
```

---

## 5.3 Steam App Details Client

負責補充 Steam 商店資料。

只應針對「新發現的活動」呼叫，不應大量查詢。

補充資料包括：

```text
遊戲圖片
原價
折扣價格
發行商
開發商
支援語言
商店頁 URL
```

建議 endpoint：

```text
https://store.steampowered.com/api/appdetails?appids={appid}&cc=TW&l=tchinese
```

注意：

1. 請求應限速。
2. 結果應快取。
3. 若失敗，不應阻止通知發送。
4. 若圖片抓不到，Discord Embed 可不放圖片。
5. 商店顯示以台灣地區為準，建議使用 `cc=TW`。

---

## 5.4 Repository

負責資料讀寫。

第一版可用 Cloudflare KV。

### KV Key 設計

```text
giveaway:{promotionId}
```

範例：

```text
giveaway:123456:2026-05-27T00:00:00Z:2026-05-30T17:00:00Z
```

### Value 格式

```ts
type GiveawayRecord = {
  promotionId: string;
  appid: number;
  title: string;
  type: "free_to_keep";
  storeUrl: string;
  sourceUrl?: string;
  imageUrl?: string;
  startAt?: string;
  endAt: string;
  notifiedAt?: string;
  lastSeenAt: string;
  expiredAt?: string;
  status: "active" | "expired";
  source: "steamdb" | "steam";
};
```

---

## 5.5 Notifier

負責發送 Discord Webhook。

輸入：

```ts
type NotifyInput = {
  title: string;
  appid: number;
  storeUrl: string;
  imageUrl?: string;
  endAt: string;
  sourceUrl?: string;
};
```

Discord Webhook Payload 範例：

```json
{
  "embeds": [
    {
      "title": "🎁 Steam 限時免費可領",
      "description": "**Example Game** 現在可以限時免費領取。",
      "url": "https://store.steampowered.com/app/123456",
      "fields": [
        {
          "name": "類型",
          "value": "Free to Keep",
          "inline": true
        },
        {
          "name": "截止時間",
          "value": "2026-05-30 01:00 台灣時間",
          "inline": true
        },
        {
          "name": "領取連結",
          "value": "https://store.steampowered.com/app/123456"
        }
      ],
      "footer": {
        "text": "請以 Steam 商店頁實際顯示為準。"
      }
    }
  ]
}
```

---

# 6. 主要流程設計

## 6.1 每日檢查流程

```ts
async function runDailyCheck(env: Env): Promise<void> {
  const now = new Date();

  const sourceItems = await fetchSteamFreePromotions();

  const activeGiveaways = sourceItems
    .map(normalizeGiveaway)
    .filter(isFreeToKeep)
    .filter(item => isStillActive(item, now));

  for (const giveaway of activeGiveaways) {
    const promotionId = buildPromotionId(giveaway);

    const existing = await repository.get(promotionId);

    if (!existing) {
      const details = await fetchSteamAppDetails(giveaway.appid);

      const record = buildRecord(giveaway, details, now);

      await notifier.send(record);

      await repository.put(record);
    } else {
      await repository.updateLastSeen(existing, giveaway, now);
    }
  }

  await cleanupExpiredRecords(now);
}
```

---

## 6.2 去重流程

```ts
function buildPromotionId(item: GiveawaySourceItem): string {
  return `${item.appid}:${item.startAt ?? "unknown"}:${item.endAt}`;
}
```

若 `startAt` 取得不到，可使用：

```text
promotionId = appid + endAt
```

但建議仍保留 `startAt` 欄位，未來資料來源若能取得開始時間可補上。

---

## 6.3 過期清理流程

```ts
async function cleanupExpiredRecords(now: Date): Promise<void> {
  const activeRecords = await repository.listActive();

  for (const record of activeRecords) {
    if (new Date(record.endAt) < now) {
      await repository.markExpired(record.promotionId, now);
    }
  }

  const expiredRecords = await repository.listExpired();

  for (const record of expiredRecords) {
    if (isOlderThanDays(record.expiredAt, 30, now)) {
      await repository.delete(record.promotionId);
    }
  }
}
```

---

# 7. 錯誤處理策略

## 7.1 抓取失敗

若資料來源抓取失敗：

```text
1. 記錄錯誤
2. 不清空既有 active records
3. 不發送錯誤的限免通知
4. 可選擇發送 admin webhook 通知
```

不得因為抓不到資料就把所有 active 活動標記為 expired。

---

## 7.2 Discord Webhook 發送失敗

處理方式：

```text
HTTP 2xx：
    視為成功

HTTP 429：
    讀取 retry_after
    延遲後重試

HTTP 5xx：
    retry with exponential backoff

HTTP 4xx：
    記錄錯誤，不無限重試
```

若通知失敗：

```text
不要寫入 notifiedAt
```

否則會造成「實際沒通知，但系統以為已通知」。

---

## 7.3 Steam App Details 失敗

若 Steam appdetails 補充資料失敗：

```text
仍然發送基本通知
```

最低限度通知內容：

```text
遊戲名稱
Steam 商店連結
截止時間
```

---

# 8. 時區處理

系統內部所有時間一律使用 UTC ISO 字串。

```ts
new Date().toISOString()
```

顯示給使用者時轉為 Asia/Taipei。

Discord 訊息中建議同時使用：

```text
台灣時間格式
Discord timestamp
```

Discord timestamp 範例：

```text
<t:1780074000:F>
<t:1780074000:R>
```

範例顯示：

```text
截止：2026-05-30 01:00 台灣時間
剩餘：<t:1780074000:R>
```

---

# 9. 設定檔與環境變數

## 9.1 Cloudflare Secrets

必要：

```text
DISCORD_WEBHOOK_URL
```

可選：

```text
ADMIN_DISCORD_WEBHOOK_URL
STEAM_REGION=TW
STEAM_LANGUAGE=tchinese
RETENTION_DAYS=30
NOTIFY_DLC=false
NOTIFY_FREE_WEEKEND=false
```

---

## 9.2 wrangler.toml 範例

```toml
name = "steam-free-discord-notifier"
main = "src/index.ts"
compatibility_date = "2026-05-27"

[triggers]
crons = ["0 1,7,13 * * *"]

[[kv_namespaces]]
binding = "GIVEAWAY_KV"
id = "your-kv-namespace-id"
```

---

# 10. 專案目錄結構

```text
steam-free-discord-notifier/
├─ src/
│  ├─ index.ts
│  ├─ config.ts
│  ├─ scheduler.ts
│  ├─ fetchers/
│  │  ├─ steamdbFetcher.ts
│  │  └─ steamAppDetailsClient.ts
│  ├─ repositories/
│  │  └─ giveawayRepository.ts
│  ├─ services/
│  │  ├─ giveawayService.ts
│  │  ├─ notifier.ts
│  │  └─ cleanupService.ts
│  ├─ utils/
│  │  ├─ time.ts
│  │  ├─ retry.ts
│  │  └─ logger.ts
│  └─ types.ts
├─ test/
│  ├─ promotionId.test.ts
│  ├─ filter.test.ts
│  └─ cleanup.test.ts
├─ wrangler.toml
├─ package.json
├─ tsconfig.json
└─ README.md
```

---

# 11. TypeScript 型別設計

```ts
export type GiveawayType =
  | "free_to_keep"
  | "free_weekend"
  | "free_to_play"
  | "demo"
  | "unknown";

export type GiveawayStatus = "active" | "expired";

export type GiveawaySource = "steamdb" | "steam";

export type GiveawaySourceItem = {
  appid: number;
  title: string;
  type: GiveawayType;
  storeUrl: string;
  sourceUrl?: string;
  startAt?: string;
  endAt: string;
  source: GiveawaySource;
};

export type SteamAppDetails = {
  appid: number;
  title?: string;
  imageUrl?: string;
  originalPrice?: string;
  finalPrice?: string;
  developers?: string[];
  publishers?: string[];
};

export type GiveawayRecord = {
  promotionId: string;
  appid: number;
  title: string;
  type: "free_to_keep";
  storeUrl: string;
  sourceUrl?: string;
  imageUrl?: string;
  startAt?: string;
  endAt: string;
  notifiedAt?: string;
  lastSeenAt: string;
  expiredAt?: string;
  status: GiveawayStatus;
  source: GiveawaySource;
};
```

---

# 12. 過濾規則

## 12.1 是否為可通知活動

```ts
function shouldNotify(item: GiveawaySourceItem, now: Date): boolean {
  if (item.type !== "free_to_keep") return false;
  if (!item.endAt) return false;
  if (new Date(item.endAt) <= now) return false;
  return true;
}
```

---

## 12.2 避免誤判文字

資料來源解析時，需避免以下文字被誤判為可領：

```text
Free Weekend
Play for Free
Free To Play
Demo
Trial
Playtest
Prologue
Open Beta
Closed Beta
```

若活動類型不明確，應標為：

```text
unknown
```

並且第一版不通知 `unknown`。

---

# 13. 測試案例

## 13.1 去重測試

```text
Given:
    appid = 123456
    startAt = 2026-05-27T00:00:00Z
    endAt = 2026-05-30T17:00:00Z

When:
    同一活動執行兩次檢查

Then:
    Discord Webhook 只應被呼叫一次
```

---

## 13.2 同遊戲再次限免測試

```text
Given:
    appid = 123456
    第一次活動 endAt = 2026-05-30T17:00:00Z
    第二次活動 endAt = 2026-08-30T17:00:00Z

Then:
    系統應視為不同 promotionId
    第二次活動仍應通知
```

---

## 13.3 過期清理測試

```text
Given:
    active record endAt < now

When:
    cleanupExpiredRecords 執行

Then:
    status 應改為 expired
    expiredAt 應被設定
```

---

## 13.4 expired record 刪除測試

```text
Given:
    record status = expired
    expiredAt 已超過 30 天

When:
    cleanupExpiredRecords 執行

Then:
    record 應從 KV 中刪除
```

---

## 13.5 Steam appdetails 失敗測試

```text
Given:
    有新限時免費活動
    appdetails API 回傳錯誤

Then:
    系統仍應發送 Discord 通知
    通知不包含圖片也可以接受
```

---

# 14. 安全性注意事項

## 14.1 Discord Webhook 保密

Webhook URL 不得寫入程式碼或 Git repository。

應存放於：

```text
Cloudflare Secrets
GitHub Secrets
.env local only
```

若 Webhook URL 外洩：

```text
1. 立即刪除舊 Webhook
2. 建立新 Webhook
3. 更新部署環境 Secret
```

---

## 14.2 不登入 Steam

本專案不得要求 Steam 帳號密碼。

不實作：

```text
Steam Login
自動領取
帳號庫存查詢
交易功能
```

---

## 14.3 限速與退避

所有外部請求都應加入：

```text
timeout
retry
exponential backoff
basic rate limit
```

不得無限制重試。

---

# 15. 可觀測性與紀錄

每次執行應記錄：

```text
開始時間
抓取到幾筆來源資料
過濾後幾筆 free_to_keep
新通知幾筆
更新幾筆
過期幾筆
刪除幾筆
錯誤訊息
結束時間
```

Log 範例：

```json
{
  "event": "daily_check_completed",
  "sourceCount": 8,
  "activeFreeToKeepCount": 2,
  "notifiedCount": 1,
  "updatedCount": 1,
  "expiredCount": 0,
  "deletedCount": 0,
  "timestamp": "2026-05-27T01:00:00Z"
}
```

---

# 16. 第一版 MVP 驗收條件

第一版完成後，應滿足以下條件：

1. 可由 Cloudflare Cron 自動觸發。
2. 可成功抓取 Steam 限時免費資料。
3. 可正確過濾 Free to Keep 活動。
4. 可透過 Discord Webhook 發送通知。
5. 同一活動不會重複通知。
6. 活動過期後會標記 expired。
7. expired 資料超過保留天數後會刪除。
8. Webhook URL 不出現在原始碼中。
9. appdetails 失敗時仍可發送基本通知。
10. 有基本單元測試覆蓋去重、過濾與清理邏輯。

---

# 17. 建議開發順序

## Phase 1：基礎骨架

1. 建立 Cloudflare Worker 專案。
2. 設定 TypeScript。
3. 建立 Cron scheduled handler。
4. 建立環境變數與 Secret。
5. 建立 Discord Webhook 測試發送。

---

## Phase 2：資料來源與解析

1. 建立 SteamDB fetcher。
2. 解析限時免費列表。
3. 標準化資料格式。
4. 過濾 Free to Keep。
5. 建立解析測試。

---

## Phase 3：儲存與去重

1. 建立 KV repository。
2. 實作 promotionId。
3. 實作 get / put / update。
4. 實作已通知判斷。
5. 建立去重測試。

---

## Phase 4：通知服務

1. 建立 Discord notifier。
2. 實作 Embed payload。
3. 加入 Discord timestamp。
4. 加入 retry / rate limit 處理。
5. 確保發送成功後才寫入 notifiedAt。

---

## Phase 5：過期清理

1. 實作 active → expired。
2. 實作 expired → delete。
3. 加入 retention days 設定。
4. 建立清理測試。

---

## Phase 6：部署與驗收

1. 設定 wrangler.toml。
2. 建立 Cloudflare KV namespace。
3. 設定 Discord Webhook Secret。
4. 部署 Worker。
5. 手動觸發測試。
6. 等待 Cron 自動觸發。
7. 檢查 Discord 頻道通知。

---

# 18. AI 專案建構提示詞

以下提示詞可以直接交給 AI coding agent 使用：

```text
請根據以下工程設計文件，建立一個 TypeScript Cloudflare Workers 專案。

專案目標：
建立一個低成本 Steam 限時免費遊戲 Discord 通知系統。系統每天透過 Cloudflare Cron Trigger 執行，抓取 Steam 限時免費可永久領取的遊戲資訊，透過 Discord Webhook 通知，並使用 Cloudflare KV 記錄已通知活動，避免同一免費期間重複通知。活動過期後要自動標記 expired，超過保留天數後刪除。

技術要求：
1. 使用 TypeScript。
2. 使用 Cloudflare Workers。
3. 使用 Cloudflare Cron Triggers。
4. 使用 Cloudflare KV 作為儲存。
5. 使用 Discord Webhook 發送通知。
6. 不要實作 24/7 Discord Bot。
7. 不要登入 Steam。
8. 不要掃描全部 Steam app list。
9. 外部請求要有 timeout、retry、錯誤處理。
10. Webhook URL 必須從環境變數或 Secret 讀取。

請產出：
1. 完整專案目錄。
2. package.json。
3. tsconfig.json。
4. wrangler.toml 範例。
5. src/index.ts。
6. fetcher、repository、notifier、cleanup service。
7. TypeScript types。
8. 基本單元測試。
9. README 部署說明。
10. .env.example，但不要包含真實 secret。

核心流程：
scheduled handler 觸發 runDailyCheck。
runDailyCheck 抓取 Steam 限時免費資料。
只保留 free_to_keep 且尚未過期的活動。
用 appid + startAt + endAt 建立 promotionId。
若 promotionId 尚未存在，發送 Discord Webhook，成功後寫入 KV。
若 promotionId 已存在，不重複通知，只更新 lastSeenAt。
每次執行都要清理過期活動。
active 且 endAt < now 的紀錄改為 expired。
expired 超過 RETENTION_DAYS 的紀錄刪除。

請特別注意：
- appdetails API 失敗時仍要發送基本通知。
- Discord Webhook 發送失敗時，不可標記為已通知。
- 抓取資料來源失敗時，不可把現有 active records 全部標記過期。
- 時間內部使用 UTC，Discord 顯示使用 Asia/Taipei。
- unknown、free_weekend、demo、free_to_play 不應通知。
```

---

# 19. 後續可擴充功能

第一版穩定後，可再加入：

1. 多 Discord Webhook 支援。
2. DLC 通知開關。
3. Free Weekend 分流通知。
4. 每週摘要。
5. 願望清單比對。
6. `/free-now` Discord Slash Command。
7. Web UI 管理頁。
8. 管理員錯誤通知頻道。
9. 多資料來源 fallback。
10. 歷史限免紀錄查詢。

---

# 20. 總結

本專案最佳實作方向是：

```text
Cloudflare Workers Cron
+ Cloudflare KV
+ SteamDB 限免資料來源
+ Steam Store appdetails 補充資料
+ Discord Webhook
```

這個方案不需要伺服器常駐，不需要完整 Discord Bot，也不需要登入 Steam。
第一版應優先做好三件事：

```text
準確判斷 Free to Keep
同一活動期間不重複通知
活動過期後自動清理
```

只要這三項穩定，整個系統就已經能滿足主要需求。
