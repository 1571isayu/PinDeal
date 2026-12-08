import { describe, expect, it } from 'vitest'
import { cloneRider, PLACES } from './data'

describe('Yang defaults', () => {
  it('預設上車國立臺北教育大學、下車桃園機場第二航廈', () => {
    const yang = cloneRider('D')
    expect(yang.origin).toEqual(PLACES.ntue)
    expect(yang.destination).toEqual(PLACES.tpeT2)
    expect(yang.origin?.name).toBe('國立臺北教育大學')
    expect(yang.destination?.name).toBe('桃園機場第二航廈')
  })

  it('複製出來的人設改地點，不影響原本的人設', () => {
    const copy = cloneRider('D')
    copy.origin!.name = 'Changed'
    expect(cloneRider('D').origin?.name).toBe('國立臺北教育大學')
  })
})
