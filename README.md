# PinDeal 順路帳 — AI Agent 共乘協商

> 梅竹黑客松作品 · 智慧特助 (AI Agents)

**PinDeal** 讓起訖點不同、但方向相近的乘客共乘同一台計程車。每位乘客都有一個 AI Agent 替自己談判，另有一個 Arbiter 負責仲裁。最後每人拿到一份**比自己獨乘便宜**的車資。

乘客不議價，也不投票。他們只要設好自己的底線（步行、時間、車種、車資），然後等結果。

![PinDeal 整體架構](diagrams/overall-architecture.png)

---

## 為什麼做這個

共乘最麻煩的不是「找不到人」，而是：

- **底線是私密的**：沒有人想在群組裡說「我最多付 250」。
- **公平不等於均分**：繞比較遠的人、走比較多路的人，應該付不一樣的錢。
- **條件一變就要重算**：以前要靠一個人手動加總，常常算錯，也常常吵架。

PinDeal 把這些事交給 Agent 在背後談。乘客只看到自己的結果。

## 核心機制

### 1. 乘客先設「牆」

牆是硬性條件。撞到就踢出，多數決也不能改：

| 牆 | 意思 |
|---|---|
| **Max walk** | 上車點、下車點各自可以走多遠（地圖上畫成步行圈） |
| **Extra time** | 共乘比獨乘最多可以多花幾分鐘 |
| **車種 / 行李 / 無障礙** | 不符合就不成團 |
| **車資 < 獨乘** | 共乘車資一定要低於自己獨乘的價格 |

### 2. 步行圈成團

不是到門口接送。乘客的上車圈之間要有交集，下車圈之間也要有交集，才能組成一團。任一端沒有交集，就回傳 `walk_circles_miss`。

### 3. User Agent × Arbiter 協商協定

![User Agent 與 Arbiter](diagrams/agent-arbiter.png)

2–4 個 User Agent，加上 1 個 Arbiter：

1. **結構化需求**：每個 Agent 把乘客的需求整理成結構化資料（pack）
2. **Arbiter v1**：Arbiter 提出第一版方案
3. **算分 + 一份 pitch**：每個 Agent 依牆打分，再送出一份提案（要推的軸 + 願意讓的軸）
4. **Arbiter v2**：依 pitch 調整出第二版方案
5. **再算分**：Agent 只重新打分，不再寫新提案
6. **Host 收尾**：多數決採用 v2 或 v1 → 撞牆的人踢出 → 剩下的人靜默重算

多數門檻：2 人要 2 票，3 人要 2 票，4 人要 3 票。

### 4. 新竹跳表 & 分帳

- 每人獨乘價：新竹計程車跳表（起跳 NT$100 / 1.25 km，之後每 200 m NT$5，低速延滯另計）
- 共乘總額 ≈ **0.72 × 所有人獨乘價總和**
- 依獨乘價比例拆分，再依 v2 的 pitch 微調
- 被踢出的人付自己的獨乘價

### 5. 隱私：每人只看自己的

| 乘客看得到 | 乘客看不到 |
|---|---|
| 自己 Agent 的英文協商過程 (theater) | 其他 Agent 的對話 |
| 自己的步行 / 乘車時間 / 車資 | 別人的車資與分數 |
| 自己那段路線上的上下車點 | 結構化欄位、pitch、投票細節 |

## Demo 畫面

| Pay（Yu） | Track（Yu） | Pay（Lin） |
|---|---|---|
| ![](storage/demo-screenshots/yu-pay-map.png) | ![](storage/demo-screenshots/yu-track-map.png) | ![](storage/demo-screenshots/lin-pay-map.png) |

乘客流程：**Login → 設行程與牆 → Matching → Pay → Track**

## 技術架構

| 層 | 使用技術 |
|---|---|
| 前端 | React 19 · TypeScript · Vite · Leaflet · React Router |
| 後端 | Vite middleware（Match API） |
| 資料 | SQLite（只存帳號）· `storage/matches/current.json`（目前這一團的狀態） |
| 地圖（可選） | Google Maps：選點與路徑；沒有 key 就用本機 / mock |
| LLM（可選） | OpenRouter：只潤飾乘客看到的英文 theater，不決定成交 |
| 測試 | Vitest · oxlint |

> 成交邏輯只有 `runMatch` 一個。LLM 不能改變結果。這樣 demo 在沒有網路或 API key 時也能穩定跑完。

### API

| Method | Path | 用途 |
|---|---|---|
| POST | `/api/login` | 用 username 登入（demo 不需要密碼） |
| POST | `/api/match/join` | 加入配對 |
| GET | `/api/match` | 讀目前這一團的狀態 |
| POST | `/api/match/reset` | 重設配對 |

## 快速開始

需要 Node.js。

```bash
cd web
npm install
npm run dev
```

用瀏覽器開啟終端機顯示的 URL。桌面瀏覽器會顯示手機框。

**Demo 帳號**：`Yu`、`Chiang`、`Lin`、`Yang`（只輸入 username）

**多人 demo**：一台主機跑 `npm run dev`，其他人用手機或電腦開 Vite 印出的 **Network URL**。每個分頁登入不同帳號，就能看到 2–4 人成團。

**評審用 Agent 劇場**：開 `<Network URL>/agent-theater/`，可以看到所有 Agent 與 Arbiter 的對話（乘客 App 看不到這一頁）。

### 環境變數（可選）

複製 `web/.env.example` 成 `web/.env`：

```
OPENROUTER_API_KEY=
VITE_GOOGLE_MAPS_API_KEY=
```

不填也能跑。沒有 key 時，解析用本地規則，路線用 mock。**不要把 key commit 進 git。**

### 測試

```bash
cd web
npm test
npm run lint
```

## 專案結構

```
PinDeal/
├── web/
│   ├── src/
│   │   ├── screens/      # Login / Demand / Negotiate / Pay / Track 頁面
│   │   ├── engine/       # 成交引擎：match、corridor、taxiTariff、prompts、theater
│   │   └── components/   # 地圖、選點元件
│   ├── server/           # users (SQLite)、matchStore、theaterLlm
│   └── vite.match-plugin.ts  # Match API
├── agent-theater/        # 評審用 Agent 劇場頁
├── diagrams/             # 架構圖
├── HackMeiChuPlan/       # 產品企劃
├── docs/                 # 開發計畫
└── storage/              # SQLite、current.json、demo 截圖
```

## 已知限制

- Demo 一次只有一團（`current.json`），單一車輛
- 第 3、4 人加入已成交的團，會開新的一團
- 登入只用 username，僅供 demo

## 團隊

<!-- 在這裡填上組員與分工 -->
