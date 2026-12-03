import { blankDemand, cloneRider } from './data'
import { demoPresetFor } from './engine/match'
import type { LastSetup, RiderDemand } from './types'

// 設定頁一開始的資料：
// - 沒登入：空白
// - demo 帳號：data.ts 的人設（每次都一樣，demo 才穩定）
// - 一般帳號：空白；登入後再由 demandFromLastSetup 換成上次的設定
export function initialDemand(username: string | null): RiderDemand {
  if (!username) return blankDemand()
  const preset = demoPresetFor(username)
  return preset ? cloneRider(preset) : blankDemand(username)
}

// 把伺服器存的上次設定換回表單資料。
// 用空白表單補上缺少的欄位。上下車點用存下來的完整地點。
export function demandFromLastSetup(username: string, setup: LastSetup): RiderDemand {
  const { originId: _oldOrigin, destinationId: _oldDest, ...demand } = setup.demand as RiderDemand & {
    // 第 4 步以前存的資料還有地點代號，丟掉不用。
    originId?: unknown
    destinationId?: unknown
  }
  return {
    ...blankDemand(username),
    ...demand,
    name: username,
    origin: setup.pickup,
    destination: setup.dropoff,
  }
}
