import type { Taxi } from '../src/engine/ride.ts'
import type { VehicleId } from '../src/engine/vehicle.ts'

// 模擬車隊。之後換成真的車隊或叫車平台時，只要換掉 dispatchTaxi。
// 回傳的車輛與駕駛資訊照台灣多元化計程車的規定：廠牌、車號、出廠年份、執業登記證、評價。

const DRIVERS = ['Chen Chih-ming', 'Lin Mei-ling', 'Wang Chien-hung', 'Huang Ya-ting', 'Chang Wei-lun', 'Liu Shu-fen']
const STANDARD_MODELS = ['Toyota Corolla Altis', 'Toyota Prius', 'Toyota Corolla Cross']
const ACCESSIBLE_MODELS = ['Volkswagen Caddy Maxi', 'Volkswagen Caravelle']
// 大車是 6 人座多元計程車（不是黃色小黃）。
const LARGE_MODELS = ['Toyota Sienta', 'Volkswagen Touran', 'Toyota Alphard']

// 同一台車（同一個 carId）每次得到同樣的車，方便測試與重新整理畫面。
function hashOf(text: string): number {
  let hash = 0
  for (const char of text) hash = (hash * 31 + char.charCodeAt(0)) >>> 0
  return hash
}

export function dispatchTaxi(carId: string, vehicle: VehicleId): Taxi {
  const hash = hashOf(carId)
  const models = vehicle === 'accessible' ? ACCESSIBLE_MODELS : vehicle === 'large' ? LARGE_MODELS : STANDARD_MODELS
  const digits = String(1000 + (hash % 9000))
  return {
    plate: `TD${'ABCDEFGH'[hash % 8]}-${digits}`,
    model: models[hash % models.length]!,
    color: vehicle === 'large' ? 'Black' : 'Yellow',
    year: 2020 + (hash % 5),
    driverName: DRIVERS[hash % DRIVERS.length]!,
    driverLicense: `TX-${String(100000 + (hash % 900000))}`,
    rating: 4.6 + (hash % 4) / 10,
    accessible: vehicle === 'accessible',
    vehicle,
  }
}
