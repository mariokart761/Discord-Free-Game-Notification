# Steam 限時免費遊戲 Discord 通知系統

本專案為 Cloudflare Workers 專案，會定期檢查 Steam 限時免費、可永久領取的遊戲活動，並透過 Discord Webhook 發送通知。系統使用 Cloudflare KV 記錄已通知活動，避免同一活動期間重複通知。

## 功能

- Cloudflare Cron 每天自動檢查三次：台灣時間 09:00、15:00、21:00。
- 主要資料來源為 SteamDB Free Promotions；若 SteamDB 回 `403` 或抓取失敗，會自動改用 GamerPower Steam game giveaways API。
- 只通知可永久領取的限時免費活動，例如 `Free to Keep`、`100% Off`、限時贈送。
- 排除 Free Weekend、Free to Play、Demo、Trial、Playtest、Prologue 等非永久領取項目。
- GamerPower 備援來源會追蹤開啟連結，若可解析出 Steam appid，通知會改用 Steam 商店連結。
- Discord Embed 會顯示遊戲名稱、Steam 商店連結、截止時間、剩餘時間、遊戲主圖、資料來源。
- 若能取得 Steam appid，會補抓 Steam appdetails 主圖與 Steam 評價摘要。
- Steam 評價摘要包含評價描述、好評率與評價數；評價查詢失敗時不會阻塞通知。
- 使用 `appid + startAt + endAt` 建立去重 ID，同一活動不會重複通知。
- 活動過期後標記為 `expired`，超過保留天數後刪除。
- 提供受 `ADMIN_TOKEN` 保護的 KV 清空端點，方便調整通知樣式後重發觀察。

## 專案結構

```text
src/
  index.ts                         Worker 入口：health、run、清空 KV endpoint、scheduled handler
  scheduler.ts                     組合設定、Repository、Fetcher、Notifier
  config.ts                        環境變數與 secret 解析
  types.ts                         共用型別
  fetchers/
    steamdbFetcher.ts              SteamDB Free Promotions 抓取、解析與 fallback 入口
    gamerPowerFetcher.ts           GamerPower Steam giveaways 備援來源
    steamAppDetailsClient.ts       Steam appdetails 補充商店資料與主圖
    steamReviewClient.ts           Steam appreviews 評價摘要
  repositories/
    giveawayRepository.ts          Cloudflare KV 讀寫、去重紀錄、清空 giveaway records
  services/
    giveawayService.ts             主流程、去重、通知決策、資料補充
    notifier.ts                    Discord Webhook Embed 格式、評價文字與短連結
    cleanupService.ts              過期標記與保留期刪除
  utils/
    time.ts                        台灣時間、Discord timestamp、sleep
    retry.ts                       timeout、retry、exponential backoff
    logger.ts                      JSON log
test/
  cleanup.test.ts
  filter.test.ts
  gamerPowerFetcher.test.ts
  giveawayRepository.test.ts
  notifier.test.ts
  promotionId.test.ts
  steamdbFetcher.test.ts
```

## 前置需求

1. Node.js 20 以上。
2. Cloudflare 帳號。
3. Discord 頻道的 Webhook URL。
4. Wrangler CLI，本專案會透過 `devDependencies` 安裝。

## 安裝

```bash
npm install
```

如果在 Windows PowerShell 遇到 `npm.ps1 cannot be loaded`，可改用：

```bash
npm.cmd install
```

## 建立 Discord Webhook

1. 到 Discord 伺服器選擇要發通知的頻道。
2. 開啟「編輯頻道」。
3. 進入「整合」。
4. 選擇「Webhook」並建立新的 Webhook。
5. 複製 Webhook URL。

Webhook URL 不要寫入程式碼或提交到 Git。

## Cloudflare KV 設定

登入 Cloudflare：

```bash
npx wrangler login
```

建立 KV namespace：

```bash
npx wrangler kv namespace create GIVEAWAY_KV
```

Wrangler 會輸出類似內容：

```toml
[[kv_namespaces]]
binding = "GIVEAWAY_KV"
id = "xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"
```

把 `id` 填回 `wrangler.toml`：

```toml
[[kv_namespaces]]
binding = "GIVEAWAY_KV"
id = "your-kv-namespace-id"
```

## 設定 Secrets 與變數

必要 secret：

```bash
npx wrangler secret put DISCORD_WEBHOOK_URL
```

建議設定的管理 token：

```bash
npx wrangler secret put ADMIN_TOKEN
```

`ADMIN_TOKEN` 是你自己設定的一段長隨機字串，用於保護清空 KV 的管理端點。Cloudflare Secrets 不能查看明文；如果忘記原本設定值，重新執行同一個指令設定新的 token 即可。

可選 secret：

```bash
npx wrangler secret put ADMIN_DISCORD_WEBHOOK_URL
```

一般變數可以放在 Cloudflare Worker Variables，或本機 `.dev.vars`：

```text
STEAM_REGION=TW
STEAM_LANGUAGE=tchinese
RETENTION_DAYS=30
NOTIFY_DLC=false
NOTIFY_FREE_WEEKEND=false
```

`.env.example` 可作為本機設定範例，但 `.dev.vars`、`.env` 不要提交。

## 本機開發

啟動 Worker：

```bash
npm run dev
```

健康檢查：

```bash
curl http://localhost:8787/health
```

手動執行一次檢查：

```bash
curl -X POST http://localhost:8787/run
```

`/run` 會回傳本次執行統計，例如 `sourceCount`、`activeFreeToKeepCount`、`notifiedCount`、`updatedCount`、`expiredCount`、`deletedCount` 與 `errors`。

## 手動清空限免 KV 紀錄

調整通知排版或測試 Discord 顯示時，可以清空 KV 中所有 `giveaway:` 開頭的限免活動紀錄。清空後，同一批活動下次 `/run` 時會被視為新活動，並重新發送 Discord 通知。

清空端點需要 `ADMIN_TOKEN`：

```bash
curl -X POST https://your-worker.your-subdomain.workers.dev/admin/kv/clear-giveaways \
  -H "x-admin-token: your-admin-token"
```

成功時會回傳：

```json
{
  "ok": true,
  "deletedCount": 3
}
```

清空後手動執行：

```bash
curl -X POST https://your-worker.your-subdomain.workers.dev/run
```

注意事項：

- 這個端點只刪除 `giveaway:` prefix 的 KV records，不會刪除其他 KV key。
- 若回 `401 Unauthorized`，代表 `x-admin-token` 不正確。
- 若回 `ADMIN_TOKEN is not configured`，代表 Worker 尚未設定 `ADMIN_TOKEN` secret。
- 如果使用自訂網域遇到 Cloudflare error `1042`，先改用 `workers.dev` 原始網址測試。

## 測試

執行單元測試：

```bash
npm test
```

型別檢查：

```bash
npm run typecheck
```

目前測試涵蓋：

- promotionId 去重格式與同遊戲再次限免。
- `free_to_keep` 過濾規則。
- SteamDB 頁面解析。
- GamerPower 備援資料正規化、Steam appid 解析。
- Discord Embed 評價與短連結格式。
- KV 清空只刪除 `giveaway:` prefix records。
- 過期 active record 標記為 expired。
- expired record 超過保留天數後刪除。

## 部署

確認 `wrangler.toml` 已填入 KV namespace id，且 `DISCORD_WEBHOOK_URL` secret 已設定後：

```bash
npm run deploy
```

部署後 Cloudflare 會依照 `wrangler.toml` 的 Cron 設定自動執行：

```toml
[triggers]
crons = ["0 1,7,13 * * *"]
```

這代表 UTC 01:00、07:00、13:00，等於台灣時間 09:00、15:00、21:00。

## 驗收流程

1. 執行 `npm test` 確認核心邏輯通過。
2. 執行 `npm run typecheck` 確認 TypeScript 無錯誤。
3. 設定 Cloudflare KV namespace、`DISCORD_WEBHOOK_URL` 與必要變數。
4. 執行 `npm run deploy`。
5. 用 `POST /run` 手動跑一次。
6. 檢查回傳的 `errors` 是否為空，或是否出現可接受的 fallback log。
7. 若 `notifiedCount` 大於 0，確認 Discord 頻道收到通知。
8. 若要重看通知效果，呼叫 `/admin/kv/clear-giveaways` 後再呼叫 `/run`。

手動執行範例：

```bash
curl -X POST https://your-worker.your-subdomain.workers.dev/run
```

## 故障排查

時間到了但 Discord 沒有通知時，建議依序檢查：

1. 到 Cloudflare Workers Logs 查詢 `daily_check_started` 與 `daily_check_completed`。
2. 如果完全沒有 log，通常是 Cron Trigger 沒部署成功，請確認 `wrangler.toml` 有 `[triggers]`，並重新部署。
3. 對已部署 Worker 發送 `POST /run`，查看 `sourceCount`、`activeFreeToKeepCount`、`notifiedCount` 與 `errors`。
4. 如果 Logs 出現 `steamdb_fetch_fallback`，代表 SteamDB 擋住 Worker 請求，系統已改用 GamerPower 備援來源。
5. 如果 `sourceCount` 大於 0 但 `activeFreeToKeepCount` 是 0，代表目前抓到的活動都不是可永久領取，或已過期。
6. 如果 `activeFreeToKeepCount` 大於 0 但 `notifiedCount` 是 0，可能是 KV 已存在相同 `promotionId`。
7. 如果錯誤包含 `Discord webhook failed`，請檢查 `DISCORD_WEBHOOK_URL` 是否正確、Webhook 是否仍存在、頻道是否允許 Webhook 發文。

## 注意事項

- SteamDB 是 HTML 頁面，不是正式 API；若頁面改版，解析器可能需要調整。
- GamerPower 備援來源不一定能對所有活動解析出 Steam appid；解析失敗時會使用 GamerPower 連結與圖片。
- Steam appdetails 或 appreviews 失敗時仍會發送基本通知。
- 系統不會登入 Steam，也不會自動領取遊戲。
- 系統不掃描完整 Steam app list，避免大量請求。
- Webhook URL 或 `ADMIN_TOKEN` 外洩時，請立即重設對應 secret 並重新部署。
- 通知內容僅供提醒，是否真的可永久領取仍以 Steam 商店頁實際顯示為準。
