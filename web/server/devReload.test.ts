import { describe, expect, it } from 'vitest'
import { affectsApi } from '../vite.match-plugin.ts'

describe('dev server 熱更新：哪些檔案改了要換新的 API', () => {
  it('伺服器與共用引擎的 .ts 要換（Windows 路徑也算）', () => {
    expect(affectsApi('/home/me/PinDeal/web/server/rideStore.ts')).toBe(true)
    expect(affectsApi('C:\\Users\\me\\PinDeal\\web\\src\\engine\\hold.ts')).toBe(true)
  })

  it('畫面（.tsx）與測試檔不用換', () => {
    expect(affectsApi('/home/me/PinDeal/web/src/screens/PayScreen.tsx')).toBe(false)
    expect(affectsApi('/home/me/PinDeal/web/server/api.test.ts')).toBe(false)
  })

  it('其他資料夾不用換', () => {
    expect(affectsApi('/home/me/PinDeal/web/node_modules/vite/index.ts')).toBe(false)
  })
})
