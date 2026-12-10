# PinDeal 順路帳 — AI Agent 共乘協商

![React](https://img.shields.io/badge/React-19-61DAFB?style=for-the-badge&logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-6-3178C6?style=for-the-badge&logo=typescript&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-8-646CFF?style=for-the-badge&logo=vite&logoColor=white)
![Leaflet](https://img.shields.io/badge/Leaflet-Map-199900?style=for-the-badge&logo=leaflet&logoColor=white)
![SQLite](https://img.shields.io/badge/SQLite-better--sqlite3-003B57?style=for-the-badge&logo=sqlite&logoColor=white)

PinDeal 是一款手機版 Web 共乘應用。起訖點不同、但方向相近的乘客共乘同一台計程車。每位乘客有一個 AI Agent 替自己協商，另有一個 Arbiter 負責仲裁。乘客不議價、不投票，只要設好自己的底線，然後等結果。

![整體架構](diagrams/overall-architecture.png)

## 特色

- **每人一個 Agent**：依乘客選的「我最在意」（準時／便宜／少走路／少繞路）替他提出要求、打分數、投票
- **近的人集合，遠的人到門口接**：步行圈有重疊的人走到同一個集合點，沒重疊的車子到門口接
- **守住每個人的底線**：走路、多坐的時間、車資比自己搭便宜、行李與無障礙，任何方案撞到底線的人改自己搭，多數決也不能推翻
- **自動選車**：依全團人數與行李選一般計程車、大車（6 人座）或無障礙計程車
- **一台車一次跳表**：照各地計程車費率算整趟車資，依每人自己搭的價錢比例分攤
- **成團後自動處理**：確認時鎖價、全員確認才派車；有人取消或沒出現，剩下的人自動重排路線與車資

## 配對流程

```
填條件 → 配對池找團 → Arbiter v1（基本方案）→ 每個 Agent 提一個要求
      → Arbiter v2（真的改路線、重算）→ Agent 投票（多數採用 v2，否則 v1）→ 確認、叫車
```

![Agent 與 Arbiter](diagrams/agent-arbiter.png)

## 文件

- [拼車規則](docs/拼車規則.md)：條件、配對池、路線、選車、車資、底線、協商、叫車付款、demo 情境
- [架構](docs/架構.md)：檔案結構、技術堆疊、設計決策
- [AGENTS.md](AGENTS.md)：開發規範與已鎖定的產品決策

## 系統需求

* **執行環境**
    * **Node.js**：22.18 或以上（server 直接執行 TypeScript，需要 Node 內建的型別剝除）
    * **瀏覽器**：Chrome / Safari / Edge 等現代瀏覽器；手機可直接開啟，桌面瀏覽器會顯示手機框
* **可選的 API key**（放在 `web/.env`，不要 commit 進 git）
    * `OPENROUTER_API_KEY`：潤飾 Agent 對話（不決定配對結果）
    * `VITE_GOOGLE_MAPS_API_KEY`：地點搜尋與開車路線
* **多人 demo**：所有裝置需在同一個區域網路

## 快速開始

```bash
git clone https://github.com/1571isayu/PinDeal.git
cd PinDeal/web
npm install
cp .env.example .env   # 可選：填入 API key
npm run dev
```

用瀏覽器開啟終端機顯示的 Local URL 登入：

- **Demo 帳號**：`Yu` / `Lin` / `Isa` / `Maggie`，密碼留空
- **一般帳號**：登入頁點「Create an account」註冊（帳號 3–20 個英文字母、數字或底線；密碼至少 8 個字元）

### 多人配對 demo

1. 一台主機執行 `npm run dev`（已使用 `vite --host`）
2. 其他人用手機或電腦開啟終端機印出的 **Network URL**
3. 每個分頁登入不同帳號、設定行程，2–4 人就會自動成團
4. 評審開 `<Network URL>/agent-theater/` 看 Agent 與 Arbiter 的協商

> 注意：第二個 Vite 有自己的 `storage/`，不會共用同一團。請大家連同一台主機。

### 正式模式（不用 Vite）

```bash
cd web
npm run build   # 打包前端到 web/dist
npm start       # 啟動 server，預設 http://localhost:3000
```

- 一個 Node server 同時提供 API、乘客 App、評審頁（`/agent-theater/`）
- 埠號用環境變數 `PORT` 改；`web/.env` 會自動讀入

### 執行測試

```bash
cd web
npm test        # Vitest
npm run lint    # oxlint
npm run build   # TypeScript 型別檢查 + 打包
```

---

*本專案為「梅竹黑客松」參賽作品*
