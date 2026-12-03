import { describe, expect, it } from 'vitest'
import { cloneRider, PLACES } from './data'

describe('Yang defaults', () => {
  it('預設上車新竹車站、下車清大體育館', () => {
    const yang = cloneRider('D')
    expect(yang.origin).toEqual(PLACES.hsinchuStation)
    expect(yang.destination).toEqual(PLACES.nthuGym)
    expect(yang.origin?.name).toBe('Hsinchu Railway Station')
    expect(yang.destination?.name).toBe('NTHU Gymnasium')
  })

  it('複製出來的人設改地點，不影響原本的人設', () => {
    const copy = cloneRider('D')
    copy.origin!.name = 'Changed'
    expect(cloneRider('D').origin?.name).toBe('Hsinchu Railway Station')
  })
})
