import { describe, expect, it } from 'vitest'
import { cloneRider, PLACES } from './data'

describe('Maggie defaults', () => {
  it('預設上車板橋車站、下車桃園機場第二航廈', () => {
    const maggie = cloneRider('D')
    expect(maggie.origin).toEqual(PLACES.banqiaoStation)
    expect(maggie.destination).toEqual(PLACES.tpeT2)
    expect(maggie.origin?.name).toBe('板橋車站')
    expect(maggie.destination?.name).toBe('桃園機場第二航廈')
  })

  it('複製出來的人設改地點，不影響原本的人設', () => {
    const copy = cloneRider('D')
    copy.origin!.name = 'Changed'
    expect(cloneRider('D').origin?.name).toBe('板橋車站')
  })
})
