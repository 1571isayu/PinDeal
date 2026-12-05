export type RiderId = 'A' | 'B' | 'C' | 'D'

// 任何已註冊的帳號名稱。
export type Username = string

// demo 帳號：不需密碼，設定頁帶入 data.ts 的人設。
export type DemoUsername = 'Yu' | 'Chiang' | 'Lin' | 'Yang'

// 乘客「最在意」的一項：準時、便宜、少走路、少繞路。null 表示沒有特別。
export type Priority = 'time' | 'price' | 'walk' | 'direct'

export type Place = {
  id: string
  name: string
  address: string
  lat: number
  lng: number
  // 本地地點清單的其他名稱（例如簡稱、英文名），搜尋時一起比對。
  keywords?: string
}

export type SavedSlotId = 'home' | 'work' | 'favorite'

export type SavedSlot = {
  id: SavedSlotId
  label: string
  place: Place | null
}

export type LatLng = {
  lat: number
  lng: number
}

export type RiderDemand = {
  id: RiderId
  name: string
  title: string
  rawText: string
  // 上下車點存完整地點（名稱、地址、經緯度），不存代號。null：還沒選。
  origin: Place | null
  destination: Place | null
  latestArrival: string
  maxWaitMin: number
  maxWalkMin: number
  maxDetourMin: number
  luggageCount: number
  accessibility: boolean
  extraDemand: string
  // null：乘客沒有寫出優先順序。代理人不替此人提出 pitch。
  priority: Priority | null
  extraPay: boolean
  // 此欄只給該名乘客讀。其他乘客的畫面不得讀。
  privateFloor: {
    maxFare: number
    note: string
  }
}

// 乘客上次送出配對時的設定。上下車點存完整的 Place，因為搜尋到的地點不在 data.ts 裡。
export type LastSetup = {
  demand: RiderDemand
  pickup: Place
  dropoff: Place
}

export type StructuredDemand = {
  riderId: RiderId
  origin: string
  destination: string
  latestArrival: string | null
  maxWaitMin: number
  maxWalkMin: number
  maxDetourMin: number
  luggage: number
  accessibility: boolean
  extraPay: boolean
  priority: Priority | null
  extras: string[]
}

export type StopKind = 'walkStart' | 'pickup' | 'dropoff' | 'walkEnd' | 'meet' | 'peerPickup' | 'peerDropoff'

export type RouteStop = {
  id: string
  kind: StopKind
  riderId: RiderId
  placeId: string
  time: string
  waitMin: number
  order?: number
}
