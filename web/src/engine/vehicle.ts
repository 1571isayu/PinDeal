// 車種與容量。一團共乘只叫一台車，全團的人與行李都要放得下。
// 數字來源：
// - 一般計程車：乘客 4 位。行李政府沒有規定，產品定為全團最多 2 件行李箱大小的行李。
// - 無障礙計程車：輪椅 1 位 + 一般乘客 4 位（台北市公運處說明；常見車型福斯 Caddy）。
//   輪椅從後門上車，占掉後車廂，行李定為全團最多 1 件（推估，沒有官方數字）。
// - 兩種車車資相同：無障礙計程車收費比照一般計程車（交通部）。
// - 大車（6 人座多元計程車）：乘客 6 位、行李最多 4 件 28 吋行李箱（參考 Uber 加大六人座 XXL）。
//   車資是一般計程車跳表的 1.2 倍（參考台灣大車隊 55688 多元計程車：大車照一般計程車費率加成，
//   九人座 1.4 倍、舒適型 1.0 倍；6 人座取中間 1.2 倍，之後可以再調）。
// 選車：有人要輪椅位用無障礙車；一般計程車放得下就用一般計程車；放不下才改叫大車。

export type VehicleId = 'standard' | 'accessible' | 'large'

export type Vehicle = {
  id: VehicleId
  // 一般座位（不含輪椅位）。
  seats: number
  wheelchairs: number
  bags: number
  // 跳表車資的倍數（一般計程車 = 1）。
  fareMultiplier: number
}

export const VEHICLES: Record<VehicleId, Vehicle> = {
  standard: { id: 'standard', seats: 4, wheelchairs: 0, bags: 2, fareMultiplier: 1 },
  accessible: { id: 'accessible', seats: 4, wheelchairs: 1, bags: 1, fareMultiplier: 1 },
  large: { id: 'large', seats: 6, wheelchairs: 0, bags: 4, fareMultiplier: 1.2 },
}

// 畫面上的車種名稱。
export function vehicleName(id: VehicleId, lang: 'en' | 'zh' = 'en'): string {
  const names: Record<VehicleId, [string, string]> = {
    standard: ['taxi', '計程車'],
    accessible: ['wheelchair accessible taxi', '無障礙計程車'],
    large: ['large taxi (6 seats)', '大車（6 人座）'],
  }
  return names[id][lang === 'zh' ? 1 : 0]
}

// 跳表車資換成這種車的車資，取到 5 元。
export function vehicleFare(meter: number, vehicle: Vehicle | null): number {
  const multiplier = vehicle?.fareMultiplier ?? 1
  return multiplier === 1 ? meter : Math.round((meter * multiplier) / 5) * 5
}

export type VehicleNeed = {
  // 需要輪椅位（設定頁的 Accessible vehicle）。
  accessible: boolean
  bags: number
}

function fits(vehicle: Vehicle, needs: VehicleNeed[]): boolean {
  const wheelchairs = needs.filter((need) => need.accessible).length
  if (wheelchairs > vehicle.wheelchairs) return false
  if (needs.length - wheelchairs > vehicle.seats) return false
  const bags = needs.reduce((acc, need) => acc + Math.max(0, need.bags), 0)
  return bags <= vehicle.bags
}

// 依全團需求選車：有人要輪椅位就用無障礙車；否則一般計程車放得下就用一般計程車，放不下改叫大車。
// 都放不下（輪椅、座位、行李任一超過）時回 null。
export function vehicleFor(needs: VehicleNeed[]): Vehicle | null {
  const wheelchairs = needs.some((need) => need.accessible)
  const candidates = wheelchairs ? [VEHICLES.accessible] : [VEHICLES.standard, VEHICLES.large]
  return candidates.find((vehicle) => fits(vehicle, needs)) ?? null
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
