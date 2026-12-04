// 車種與容量。一團共乘只叫一台車，全團的人與行李都要放得下。
// 數字來源：
// - 一般計程車：乘客 4 位。行李政府沒有規定，產品定為全團最多 2 件行李箱大小的行李。
// - 無障礙計程車：輪椅 1 位 + 一般乘客 4 位（台北市公運處說明；常見車型福斯 Caddy）。
//   輪椅從後門上車，占掉後車廂，行李定為全團最多 1 件（推估，沒有官方數字）。
// - 兩種車車資相同：無障礙計程車收費比照一般計程車（交通部）。

export type VehicleId = 'standard' | 'accessible'

export type Vehicle = {
  id: VehicleId
  // 一般座位（不含輪椅位）。
  seats: number
  wheelchairs: number
  bags: number
}

export const VEHICLES: Record<VehicleId, Vehicle> = {
  standard: { id: 'standard', seats: 4, wheelchairs: 0, bags: 2 },
  accessible: { id: 'accessible', seats: 4, wheelchairs: 1, bags: 1 },
}

export type VehicleNeed = {
  // 需要輪椅位（設定頁的 Accessible vehicle）。
  accessible: boolean
  bags: number
}

// 依全團需求選車：有人要輪椅位就用無障礙車，否則用一般計程車。
// 選定的車放不下全團（輪椅、座位、行李任一超過）時回 null。
export function vehicleFor(needs: VehicleNeed[]): Vehicle | null {
  const wheelchairs = needs.filter((need) => need.accessible).length
  const vehicle = wheelchairs > 0 ? VEHICLES.accessible : VEHICLES.standard
  if (wheelchairs > vehicle.wheelchairs) return null
  if (needs.length - wheelchairs > vehicle.seats) return null
  const bags = needs.reduce((acc, need) => acc + Math.max(0, need.bags), 0)
  if (bags > vehicle.bags) return null
  return vehicle
}

// 照加入順序先到先上車：放得下的人留下，放不下的人改自己搭。
// 回傳留下的人與被排除的人，兩邊都保持原本的順序。
export function fitVehicle<T>(items: T[], needOf: (item: T) => VehicleNeed): { kept: T[]; dropped: T[] } {
  const kept: T[] = []
  const dropped: T[] = []
  for (const item of items) {
    if (vehicleFor([...kept, item].map(needOf))) kept.push(item)
    else dropped.push(item)
  }
  return { kept, dropped }
}
