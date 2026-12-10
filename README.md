# PinDeal 順路帳 — AI Agent 共乘協商

![React](https://img.shields.io/badge/React-19-61DAFB?style=for-the-badge&logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-6-3178C6?style=for-the-badge&logo=typescript&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-8-646CFF?style=for-the-badge&logo=vite&logoColor=white)
![Leaflet](https://img.shields.io/badge/Leaflet-Map-199900?style=for-the-badge&logo=leaflet&logoColor=white)
![SQLite](https://img.shields.io/badge/SQLite-better--sqlite3-003B57?style=for-the-badge&logo=sqlite&logoColor=white)

PinDeal 是一款手機版 Web 共乘應用。起訖點不同、但方向相近的乘客可以共乘同一台計程車。每位乘客都有一個 AI Agent 替自己談判，另有一個 Arbiter 負責仲裁。最後每人拿到一份比自己獨乘便宜的車資。乘客不議價，也不投票。他們只要設好自己的底線，然後等結果。

## Demo

- **本機執行**：見下方 [快速開始](#快速開始)
- **Demo 帳號**：`Yu` / `Lin` / `Isa` / `Maggie`（密碼留空即可登入）
- **一般帳號**：登入頁點「Create an account」註冊（帳號 3–20 個英文字母、數字或底線；密碼至少 8 個字元）
  - 第一次使用：設定頁是空白的，自己選上下車點
  - 之後：自動帶入上次送出配對時的設定
  - demo 帳號每次都帶入固定的人設，不記住修改
- **評審用 Agent 劇場**：啟動後開 `<Network URL>/agent-theater/`

## 核心功能

### 行程與底線（牆）設定
- 用 Google Maps 方式選上車點、下車點（沒有 API key 時用本機地點搜尋）
- 確認起訖點後，地圖才畫出自己的路線（藍色上車點、橘色下車點）與 Max walk 步行圈
- 四種牆，撞到就踢出，多數決也不能改：
  - **Max walk**：上車點、下車點各自可以走多遠
  - **Extra time**：共乘比獨乘最多可以多花幾分鐘（不是抵達時間）
  - **車種 / 行李 / 無障礙**：硬條件，不符合就不成團
  - **車資必須低於獨乘**：自己的共乘車資 ≥ 獨乘價也算撞牆
- 優先順序只來自乘客自己填的資料，不使用帳號預設值：
  - 勾選「Pay extra to stay on time」→ time
  - 否則從備註文字找關鍵字 → time / price / comfort / direct
  - 都沒有填 → 沒有優先順序，代理人不替此人提出任何要求
- 備註文字也會解析出特殊需求（行李、無障礙、可走到集合點）
- 有 OpenRouter key 時呼叫 LLM 結構化；沒有 key 時用本地規則

### 步行圈成團：近的人集合，遠的人到門口接
- 每個人「走路最多」的分鐘數換算成步行圈（走得到的範圍）。設 0 分鐘的人步行圈就是自己門口
- 全團上車圈有共同交集時，先定出匿名走廊（corridor），每人在自己的 Max walk 內走到走廊上的上車點集合；下車那一端也一樣
- 沒有全團交集時（例如住在城市不同地方，一起去機場）：步行圈跟別人有重疊的人，走到重疊範圍裡同一個集合點上車；跟誰都沒重疊的人，車子到門口接（或送到門口），不用走路。每多停一站多 1 分鐘
- 有人方向相反、或到門口接讓某人「車上最多多坐」超過上限 → 不能加入那一團（見下方配對池）

### 配對池（誰跟誰一團）
- 同時可以有很多團在等人
- 新的人檢查每一團：加入後車子放得下、路線排得出來、而且 v1 沒有人撞牆（走路、多坐的時間都在上限內）的團才能加入
- 能加入的團裡，選**此人走路最少**的那一團；一樣少時選等最久的團
- 一團都加不進去 → 自己開一團新的等別人（方向不同的人不會被湊在一起）
- 還在等的人改了設定再送出：仍合得來就留在原團、等待時間不重設；不合就離開、重新找團

### 多人配對（Multi-window Match）
- 2–4 個瀏覽器視窗同時加入同一團（每個分頁各自登入）
- 1 人加入 → `collecting`（Waiting for nearby riders）
- 不用湊滿 4 人：2–3 人等完時間就成團；1 人等完沒人來就獨乘
- 每一團各自計時：
  - 一般帳號的團：**從開始收人起最多等 3 分鐘**，後來有人加入也不延長
  - 全是 demo 帳號的團：最後一人加入後閒置 5 秒（demo 的等法之後再決定）
- 等待畫面顯示倒數（例如 `2:41`），可以按 **Ride solo now**（馬上自己搭）或 **Cancel**（離開這一團）
- 成團後、叫車前可以按 **Cancel ride**：此人離開，剩下的人自動重算路線與車資；剩不到 2 人就全部改成獨乘。同團其他人的付款頁會自動更新
- 第 4 位相容乘客加入 → 立刻 `runMatch`

### User Agent × Arbiter 協商協定
- 2–4 個 User Agent，加上 1 個 Arbiter：
  1. **結構化需求**：每個 Agent 把乘客需求整理成 pack
  2. **Arbiter v1**：提出第一版方案
  3. **算分 + 一份 pitch**：每個 Agent 依牆打分，並送出一份 surplus pitch（一個要推的軸 + 一個願意讓的軸）
  4. **Arbiter v2**：依 pitch **真的改路線或集合點**，再用新路線重算時間與跳表，提出第二版方案。會讓任何人撞牆的 pitch 不採用
  5. **再算分**：只重新打分，不寫新的 pitch
  6. **Host 收尾**：多數決採用 v1 或 v2（沒有第三輪討論）
- **v1 與 v2 都必須符合每個人的牆**：
  - v1：一台車照共乘路線跑一趟，跳表總額依獨乘價比例分。步行要在各人的 Max walk 內、乘車時間要在 Extra time 內，車資要低於自己搭
  - v1 就撞牆的人（例如共乘路線讓他坐太久）在協商前改成自己搭，剩下的人重新規劃再協商
  - v2：先套用全部 pitch，有人撞牆就不採用一份 pitch 再重算，直到沒有人撞牆；全部不採用時 v2 等於 v1
  - 所以多數決只是在兩個大家都能接受的方案裡選，不會因為多數人想要 v2 而犧牲少數人
- 多數門檻：2 人要 2 票，3 人要 2 票，4 人要 3 票。沒過就保留 v1
- 定案後仍會再檢查一次牆，撞牆的人改成獨乘、剩下的人重算。這是最後的保險，正常情況不會發生
- 「我最在意」決定 pitch，每一種都對應一個做得到的路線改法（`src/engine/v2Plan.ts`）：
  - 少走路 → 車子改到他門口接、送到門口（多停一站），他多付給其他人
  - 便宜 → 他走到別人已經會停的站上車（少停一站，走路不超過上限），他少付，由其他人補
  - 少繞路 → 他坐車途中自己一個人一站的人，請他們走到別人的站（少停幾站），他多付給幫忙走路的人
  - 準時 → 從「到門口接」和「請途中的人合併站」裡，選讓他「走路＋坐車」最少的；他多付
  - 在這一團改不動路線（例如已經在門口上車、附近沒有別的站）時，這個要求「做不到」，不改任何東西也不動車資
- 多付或少付的金額是提出要求的人 v1 車資的 3%（至少 NT$1），例如去機場 v1 付 NT$454 的人是 NT$14
- v2 改完後，有人變成自己一個人在集合點上車（或下車）時，改在他自己門口上下車：站數不變，他也不用走路
- v2 的車資：新路線的整趟跳表依獨乘價比例分，再加上 pitch 的車資移轉（加總為 0）。採用 v2 時，路線、集合點也換成 v2 的
- Agent 打分數：省錢、時間餘裕、走路餘裕三項加權平均。「我最在意」的那一項權重 2；準時看抵達時間，所以時間與走路都是 2
- 沒有優先順序的乘客沒有 pitch，但別人的 pitch 可能請他多走一點（換少付車資），他仍然參加投票。全部人都沒有要求時 v2 等於 v1

### 車子條件
- 一團只叫一台車，全團的人與行李都要放得下
- 一般計程車：乘客 4 位、全團行李最多 2 件（行李箱大小）。政府沒有規定行李件數，這是產品的規則
- 一般計程車放不下（行李 3–4 件或乘客 5–6 位）時自動改叫**大車（6 人座多元計程車）**：乘客 6 位、行李最多 4 件 28 吋行李箱（參考 Uber 加大六人座 XXL），車資是跳表的 1.2 倍、取到 5 元（參考台灣大車隊 55688 多元計程車照一般計程車費率加成；九人座 1.4 倍，6 人座取 1.2 倍）
- 乘客不用選車：配對完系統依全團人數與行李選車，Pay 頁顯示車種與每人車資，不想搭的人不按確認就好
- 要輪椅位的人在門口上下車（步行上限一律 0，參考 Via），其他人走到他的門口附近上車
- 有人要輪椅位時叫無障礙計程車：輪椅 1 位 + 一般乘客 4 位、全團行李最多 1 件（輪椅占掉後車廂，推估）
- 無障礙計程車收費比照一般計程車，跳表規則不變
- 配對池不會把人放進放不下的團；成團時照加入順序先到先上車，放不下的人改自己搭

### 配對條件
- 車上最多多坐：只算坐在車上的時間，跟自己搭比
- 走路最多（上下車合計）：走到上車點加上下車後走到目的地，兩段加起來 0–15 分鐘
- 畫面會算出「最多可能比自己搭晚約幾分鐘到」
- 我最在意（選一個或不選）：準時／便宜／少走路／少繞路。上面的條件是不能超過的底線；這裡是在底線內最想變更好的一項。配對時優先把選一樣的人湊在一起，協商時代理人往這個方向爭取
- 其他補充：只寫上面沒有的，不會被拿來判斷優先順序

### 選地點
- 可以打字搜尋，也可以按最下面的「在地圖上設定地點」：大頭針固定在地圖中間，拖動地圖選位置，放開後自動查地址（參考 55688）

### 介面語言
- 預設繁體中文；英文是「帳號 → 語言」裡的另一個選項，選擇會記在瀏覽器
- 乘客畫面、代理人的對話、評審看的協商畫面、地點搜尋結果都跟著這個設定
- demo 先用三人：Yu、Lin、Isa 一起去桃園機場第二航廈（自己搭約 NT$1,000–1,100）。Yu（國立臺北教育大學，1 箱，趕班機，最在意準時）和 Lin（國北教大實小，1 箱，最在意少走路）住得近，v1 走到同一個集合點上車；Isa（西門町，2 箱，走路最多 3 分鐘，不想拖著行李走太遠）跟她們的步行圈沒重疊，車子到門口接。三人 4 件行李自動改叫大車，每人付不到自己搭的一半。協商時 Lin 的 Agent 要求到門口接、多付一點，Yu 也就改在自己門口上車、少付一點，Isa 少付一點，三人都投 v2；Yu＋Lin 兩人 2 件行李叫一般計程車，有 Isa 的兩人組 3 件叫大車。Maggie（板橋車站，2 箱）帳號還在，可以當第四人測試行李超過大車上限。市區 7 分鐘的短程搭捷運更划算，所以 demo 用去機場的情境；英文名稱仍搜尋得到

### 叫車與付款（目前是模擬版）
- 一口價：協商成交後按 Call taxi now 鎖定價錢。之後有人退出、車資重算，付「確認時」與「重算後」較低的那個（變貴由平台吸收）
- 成交後 1 分鐘內要確認，沒確認的人移出這團、改自己搭；同一台車的人都確認了才派車
- 派車後顯示車號、車型、年份、駕駛、執業登記證、評價（照台灣多元化計程車的規定）
- 取消費照台灣叫車平台的業界標準：派車 3 分鐘內取消免費，之後 NT$40；車到後 3 分鐘沒上車算沒出現，NT$40。有人取消，其他人照常出發
- 付款流程跟信用卡一樣：確認時授權、下車後扣款、取消時放掉授權。目前是測試模式，不會真的扣款
- demo 團的模擬時間（車子開過來、開到下車點）縮成 1/10；規則的時間不縮

### 跳表與分帳
- 費率依上車地點的城市（新竹、台北、桃園、台中，取最近的城市中心）：起跳、續跳、低速延滯各地不同。例如新竹起跳 NT$100 / 1.25 km，之後每 200 m NT$5，延滯每 80 秒 NT$5
- 夜間（台灣時間 23:00–06:00）照各地規定加成，例如新竹、台北、台中加 NT$20
- 每人獨乘價：自己路線的距離與時間，照自己上車地點的費率
- 共乘總額：一台車從第一個上車點開到最後一個下車點，沿路停每個上下車點，整趟跳一次表（第一個上車點的費率）。路線長度與時間用每個人的獨乘路線估算道路彎曲程度與車速，每停一站多 1 分鐘
- 每人乘車時間：共乘路線上自己上車到下車的時間
- 共乘的人越多，總額由越多人分，所以符合條件時每人都比自己搭便宜
- 依獨乘價比例拆分（v1）；v2 依新路線重算跳表再拆，並加上 pitch 的車資移轉：要準時、少走路、少繞路的人多付，想省錢的人與幫忙多走路的人少付
- 微調後總額如果對不上，差額依 v1 車資比例分給全部乘客，不是全部丟給最後一人。所以要了東西的人不會因為排在最後而反而少付
- 共乘失敗（步行圈沒有交集、或只剩 1 人）時全員獨乘，付自己的獨乘價

### 乘客畫面（Pay / Track）
- **Matching**：只顯示自己 Agent 的英文協商過程（theater）
- **Pay**：左側顯示協商結果、乘車人數、方案；右側只顯示自己的 `finalFare`
- **Track**：計程車剩餘抵達時間、自己的走廊路段、自己的車資
- 地圖只切出「自己上車到下車」這一段：
  - 灰色門點 → 藍色虛線步行 → 自己的上車點 / 下車點
  - 中間同伴的上下車點只標「本畫面第幾個上車、第幾個下車」，不是乘客編號

### 隱私：每人只看自己的
- **上畫面**：自己 Agent 的 theater、自己的 walk / ride / fare、自己路段上的上下車點
- **不上畫面**：其他 Agent 的對話、別人的車資與分數、結構化欄位、pitch、投票細節、未配對的人
- Agent prompt 規定不能點名其他乘客，也不能提到別人的車資

### 評審用 Agent 劇場
- 獨立頁面 `/agent-theater/`，乘客 App 沒有入口
- 每 2 秒讀 `GET /api/match/judge`（最新一團的完整資料），沒變就不重畫
- 等待中的乘客顯示成 Agent A / B / C / D（不顯示 username）
- 白色泡泡：User Agent 送出的 pitch 與分數；紫色區塊：Arbiter mind（算跳表、拆帳、不採用會撞牆的 pitch、多數決）

## 架構

```
PinDeal/
├── AGENTS.md                         # 開發規範與已鎖定的產品決策
├── web/
│   ├── vite.config.ts                # Vite 設定（含 Match API plugin）
│   ├── vite.match-plugin.ts          # 開發模式：把 API 掛在 Vite dev server 上
│   ├── .env.example                  # OPENROUTER_API_KEY、VITE_GOOGLE_MAPS_API_KEY
│   ├── server/
│   │   ├── index.ts                  # 正式模式 server：API + 打包後的前端 + 評審頁（npm start）
│   │   ├── api.ts                    # API：register / login / logout / me / join / leave / solo / match / match/judge / reset
│   │   ├── theaterPage.ts            # 評審頁 HTML 位置；正式版改載入 judge.js
│   │   ├── users.ts                  # SQLite 帳號、密碼雜湊（scrypt）、登入 token、上次的設定；種子 4 個 demo 帳號
│   │   ├── matchStore.ts             # 團存在 SQLite（每團一列，舊團保留）；配對池、閒置成團、flushHold
│   │   ├── riderView.ts              # 送給乘客前拿掉別人的私人資料（帳號、門口、車資、對話）
│   │   └── theaterLlm.ts             # OpenRouter 潤飾 theater（失敗就用本地版）
│   └── src/
│       ├── main.tsx                  # App 入口
│       ├── App.tsx                   # 路由（Home / Login / ride 流程 / 偏好 / 錢包 / 帳戶）
│       ├── TripContext.tsx           # 行程狀態 Provider；登入後載入設定頁資料
│       ├── setup.ts                  # 設定頁一開始的資料：空白、demo 人設、或上次的設定
│       ├── types.ts                  # 共用型別（乘客需求、地點、優先順序）
│       ├── auth.ts                   # sessionStorage 登入（每個分頁各自一位乘客）
│       ├── data.ts                   # Demo 地點、demo 人設、空白表單（blankDemand）
│       ├── geo.ts                    # 本機地點搜尋、折線切段
│       ├── maps.ts                   # Google Maps 載入、地址搜尋
│       ├── directions.ts             # 開車路線、距離（Haversine）、預估時間
│       ├── mapCards.ts               # 地圖疊加卡片定位（縮放不變大小、不擋路線）
│       ├── walkFocus.ts              # 步行段放大、上下車點貼齊車路
│       ├── labels.ts                 # 乘客畫面英文文案
│       ├── judgeMain.ts              # 評審劇場頁入口（輪詢團檔）
│       ├── engine/
│       │   ├── match.ts              # 成交引擎 runMatch：v1 / pitch / v2（守牆）/ 多數決；removeRider（有人取消後重算）
│       │   ├── shareRoute.ts         # 共乘路線規劃（走廊 + 各人扣點）
│       │   ├── corridor.ts           # 步行圈交集、點投影到走廊
│       │   ├── taxiTariff.ts         # 新竹計程車跳表
│       │   ├── hold.ts               # 等待規則：一般帳號最多 3 分鐘、demo 閒置 5 秒；倒數文案
│       │   ├── parse.ts              # 本地需求解析（優先順序、特殊需求）
│       │   ├── prompts.ts            # Agent / Arbiter prompt
│       │   ├── theater.ts            # 由 pitch 與分數產生英文 theater
│       │   ├── judgeTheater.ts       # 把團檔轉成評審房間區塊
│       │   ├── matchApi.ts           # 前端呼叫 Match API、錯誤文案
│       │   ├── matchView.ts          # 只取出這位乘客能看的欄位
│       │   ├── bookingMap.ts         # Pay / Track 地圖：只切自己的路段
│       │   └── routePage.ts          # 加入配對時的行程快照
│       ├── screens/
│       │   ├── HomeScreen.tsx        # 首頁
│       │   ├── LoginScreen.tsx       # 登入
│       │   ├── DemandScreen.tsx      # 輸入上車點 / 下車點
│       │   ├── DetailsScreen.tsx     # 設定牆、確認路線與步行圈
│       │   ├── NegotiateScreen.tsx   # Matching（自己的 Agent theater）
│       │   ├── PayScreen.tsx         # 協商結果與付款
│       │   ├── TrackScreen.tsx       # 計程車追蹤
│       │   └── SideScreens.tsx       # 偏好 / 錢包 / 帳戶
│       └── components/
│           ├── MapCanvas.tsx         # Leaflet 地圖（路線、步行圈、上下車點）
│           ├── PlacePicker.tsx       # 地點選擇（建議清單疊在地圖上）
│           ├── RequirePlaces.tsx     # 路線、配對、付款、追蹤頁：沒選上下車點就回選地點頁
│           └── Shell.tsx             # 手機框、Tab Bar、步驟標題
├── agent-theater/
│   └── index.html                    # 評審用 Agent 劇場頁
├── storage/
│   ├── users.sqlite                  # 帳號、登入、上次的設定、每一團（執行時產生）
├── diagrams/                         # 簡報用架構圖
├── HackMeiChuPlan/                   # 產品企劃
└── docs/superpowers/plans/           # 開發計畫（multi-window match、跳表、分帳）
```

測試與原始碼放在同一層，依功能拆成 47 個檔案（`*.test.ts`），例如：

```
web/server/
├── matchStore.test.ts                # 加入、成團、閒置計時
├── matchStore.full.test.ts           # 滿 4 人與重新加入
├── matchStore.geometry.test.ts       # 步行圈交集；合不來就開新團
├── matchStore.groups.test.ts         # 很多團同時存在、各自找到自己的團
├── matchStore.pool.test.ts           # 配對池：分方向、選走路最少的團、各團各自計時
├── matchStore.leave.test.ts          # 等待規則、取消、改成自己搭
├── riderView.test.ts                 # 拿掉別人的資料，地圖仍完全一樣
├── users.test.ts                     # 帳號、密碼、token、舊資料庫升級
├── api.test.ts                       # API 路由：註冊、登入、登出、配對需登入
├── index.test.ts                     # 正式 server：靜態檔、評審頁、路徑安全
web/src/engine/
├── match.test.ts                     # 成交流程與牆踢
├── match.adopt.test.ts               # v1 / v2 多數決
├── match.removeRider.test.ts         # 有人取消後，剩下的人重算
├── match.v2Walls.test.ts             # v1 與 v2 都不讓任何人撞牆
├── match.splitByWeight.test.ts       # v2 差額依比例分回
├── match.noRequest.test.ts           # 沒有要求的乘客不提出 pitch
├── hsinchuMatchFare.test.ts          # 新竹跳表分帳
├── corridor.test.ts                  # 走廊與步行圈
└── ...
```

### 技術堆疊

| 層級 | 技術 |
|------|------|
| UI | React 19 + TypeScript + React Router（手機優先，桌面顯示手機框） |
| 地圖 | Leaflet；Google Maps（選點、路徑，可選） |
| 後端 | Node `http` server（`server/index.ts`）；開發時同一套 API 掛在 Vite 上 |
| 資料 | SQLite（`better-sqlite3`）：帳號、密碼雜湊、登入 token、上次的設定、每一團的配對結果 |
| LLM | OpenRouter（`openrouter/auto`，可選，只潤飾 theater） |
| 測試 | Vitest |
| Lint | oxlint |

### 設計決策

- **帳號與登入**：密碼用 scrypt 加 salt 雜湊後存放，不存明碼。登入後伺服器發一個 token，存在分頁的 `sessionStorage`，每個請求用 `Authorization: Bearer` 帶上。不用 cookie，因為 cookie 整個瀏覽器共用，demo 需要同一個瀏覽器的 4 個分頁登入 4 個人。加入配對時，帳號名稱以 token 為準，不信任前端送來的名稱。
- **上下車點存完整地點**：乘客的需求直接存地點的名稱、地址與經緯度，不存代號。任何搜尋到的地址都能用，伺服器也不需要另外登記地點。
- **很多團可以同時存在**：每一團存成資料庫的一列。新的一團開始時，舊的團保留，已成交的人仍看得到自己的結果。
- **伺服器只送自己的資料**：`GET /api/match` 只回傳自己所在的團；其他人換成 `peer-A` 這樣的代號，車資、分數、對話、備註都拿掉，門口換成「門口在走廊直線上的位置」（地圖順序不變，但看不到別人的門口）。評審頁用另一個 API 拿完整資料。
- **團內代號依加入順序**：第 1 個加入的人是 A，第 2 個是 B，跟帳號無關。所以任何帳號都可以加入任何一團。

- **LLM 不決定成交**：唯一的成交邏輯是 `runMatch`，v1 / v2、分數、多數決都由程式算出。OpenRouter 只能改寫這位乘客的英文 theater，失敗就用本地 `buildTheater()`。這樣 demo 在沒有網路或沒有 key 時也能穩定跑完。
- **乘客不上場**：乘客不議價、不投票、不選軸。只在配對前設好牆，然後等結果。協商由 Agent 代替。
- **牆比多數決優先**：每一版方案都要先符合所有人的牆，才拿去投票。多數決只能在合法方案之間選，不能用來推翻某個人的底線。
- **能走就集合，太遠才到門口接**：步行圈有交集的那一端保留 Max walk，Agent 才有「步行」這個軸可以交換；圈沒有交集時（例如各自從家裡出發去機場）才改成到門口接，由「車上最多多坐」的牆限制繞路。
- **每人只帶走自己的切片**：Matching / Pay / Track 都只讀這位乘客的欄位（`matchView.ts`）。同伴點位只用本畫面的計數標示，不洩露誰是誰、誰在哪下車。
- **團檔不放進 `public/`**：`storage/` 在 repo 根目錄，避免被 Vite 當成靜態檔送出。
- **沒有 key 也能跑**：Google Maps 和 OpenRouter 都是可選的；缺 key 時退回本機地點搜尋、mock 路線與本地解析。

## 系統需求

* **執行環境**
    * **Node.js**：22.18 或以上（server 直接執行 TypeScript，需要 Node 內建的型別剝除）
    * **瀏覽器**：Chrome / Safari / Edge 等現代瀏覽器；手機可直接開啟，桌面瀏覽器會顯示手機框
* **可選的 API key**（放在 `web/.env`，不要 commit 進 git）
    * `OPENROUTER_API_KEY`：需求結構化與 theater 潤飾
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

用瀏覽器開啟終端機顯示的 Local URL，以 `Yu` / `Lin` / `Isa` / `Maggie` 任一帳號登入。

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
