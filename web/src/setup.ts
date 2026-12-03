import { blankDemand, cloneRider } from './data'
import { demoPresetFor } from './engine/match'
import { rememberPlace } from './geo'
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
// 先記住上下車點（搜尋到的地點不在 data.ts 裡），再用空白表單補上缺少的欄位。
export function demandFromLastSetup(username: string, setup: LastSetup): RiderDemand {
  const pickup = rememberPlace(setup.pickup)
  const dropoff = rememberPlace(setup.dropoff)
  return {
    ...blankDemand(username),
    ...setup.demand,
    name: username,
    originId: pickup.id,
    destinationId: dropoff.id,
  }
}
