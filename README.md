# PinDeal 順路帳

手機版 Web 共乘應用：每位乘客有一個 AI Agent 替自己協商，方向相近的人共乘同一台計程車，每人付得比自己搭便宜。

## 目錄

- [背景](#背景)
- [特色](#特色)
- [運作方式](#運作方式)
- [安裝](#安裝)
- [使用](#使用)
- [文件](#文件)
- [技術](#技術)
- [維護者](#維護者)
- [授權](#授權)

## 背景

共乘最麻煩的不是找到人，而是大家的條件不一樣：有人趕時間、有人想省錢、有人帶大行李不想走路，而且這些底線通常不想在群組裡明講。路線和車資一變，還要有人重新算一次。

PinDeal 讓乘客只設好自己的底線和最在意的事，由各自的 Agent 協商、由 Arbiter 仲裁，最後每個人拿到一份符合自己底線、比自己搭便宜的方案。乘客不議價，也不投票。

本專案是梅竹黑客松「智慧特助（AI Agents）」題目的作品，目前正從 demo 往產品發展。

## 特色

- **每人一個 Agent**：依乘客選的「我最在意」（準時／便宜／少走路／少繞路）替他提出要求、打分數、投票
- **近的人集合，遠的人到門口接**：步行圈有重疊的人走到同一個集合點，沒重疊的人車子到門口接
- **守住每個人的底線**：走路、多坐的時間、車資比自己搭便宜、行李與無障礙。撞到底線的人改自己搭，多數決也不能推翻
- **自動選車**：依全團人數與行李選一般計程車、大車（6 人座）或無障礙計程車
- **一台車一次跳表**：照各地計程車費率算整趟車資，依每人自己搭的價錢比例分攤
- **成團後自動處理**：確認時鎖價、全員確認才派車；有人取消或沒出現，剩下的人自動重排路線與車資

## 運作方式

```
填條件 → 配對池找團 → Arbiter v1（基本方案）→ 每個 Agent 提一個要求
      → Arbiter v2（真的改路線、重算）→ Agent 投票（多數採用 v2，否則 v1）→ 確認、叫車
```

完整規則見 [docs/拼車規則.md](docs/拼車規則.md)。

## 安裝

需要 Node.js 22.18 以上（server 直接執行 TypeScript）。

```bash
git clone https://github.com/1571isayu/PinDeal.git
cd PinDeal/web
npm install
```

API key 都是可選的。沒有 key 也能完整跑起來：地點用本機搜尋、路線用模擬、需求用本地規則。

需要 key 時，把 `web/.env.example` 複製成 `web/.env`，在自己電腦上填入：

| 變數 | 用途 | 會不會被別人看到 |
|---|---|---|
| `VITE_GOOGLE_MAPS_API_KEY` | 地點搜尋與開車路線 | **會**：它會打包進網頁，打開網頁的人都看得到，所以一定要在 Google Cloud 設定使用限制 |
| `OPENROUTER_API_KEY` | 潤飾 Agent 對話（不決定配對結果） | 不會：只在 server 上使用，不會送到瀏覽器 |

- `.env` 已經寫在 `.gitignore` 裡，不會被 commit 進 git；不要把 key 寫進程式碼、文件或截圖
- Google Maps key 請在 Google Cloud Console 限制只能從自己的網址使用、只開需要的 API，並設定每日用量上限
- OpenRouter 建議用免費模型或設定花費上限，key 外流時到後台刪掉、重新產生

## 使用

### 開發模式

```bash
cd web
npm run dev
```

用瀏覽器開啟終端機顯示的 Local URL 登入。手機可以直接開，桌面瀏覽器會顯示手機框。

- **Demo 帳號**：`Yu` / `Lin` / `Isa` / `Maggie`，密碼留空
- **一般帳號**：登入頁點「Create an account」註冊（帳號 3–20 個英文字母、數字或底線，密碼至少 8 個字元）

### 多人配對

1. 一台主機執行 `npm run dev`
2. 同一個區域網路的手機或電腦開啟終端機印出的 **Network URL**
3. 每個分頁登入不同帳號、設定行程，2–4 人就會自動成團
4. 評審開 `<Network URL>/agent-theater/` 看 Agent 與 Arbiter 的協商過程

大家要連同一台主機；另一台主機的 server 有自己的資料，不會在同一團。

### 正式模式

```bash
cd web
npm run build   # 打包前端
npm start       # 預設 http://localhost:3000，用 PORT 改埠號
```

一個 Node server 同時提供 API、乘客 App 和評審頁。

### 測試

```bash
cd web
npm test        # Vitest
npm run lint    # oxlint
npm run build   # 型別檢查 + 打包
```

## 文件

- [拼車規則](docs/拼車規則.md)：條件、配對池、路線、選車、車資、底線、協商、叫車付款、demo 情境
- [架構](docs/架構.md)：檔案結構、技術堆疊、設計決策
- [AGENTS.md](AGENTS.md)：開發規範與已鎖定的產品決策

## 技術

React 19、TypeScript、Vite、Leaflet（OpenStreetMap 地圖）、Node `http` server、SQLite（better-sqlite3）、Vitest、oxlint。

## 維護者

梅竹黑客松 PinDeal 團隊。問題與建議請開 [GitHub Issue](https://github.com/1571isayu/PinDeal/issues)。

## 授權

尚未選定授權條款。
