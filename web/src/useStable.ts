import { useRef } from 'react'

// 內容一樣（JSON 相同）就回傳上一次的物件。
// 用途：每秒輪詢拿到的新物件內容沒變時，不要讓地圖重抓路線、重新對焦（不然路線會一直跳）。
export function useStable<T>(value: T): T {
  const ref = useRef<{ value: T; json: string } | null>(null)
  const json = JSON.stringify(value)
  if (!ref.current || ref.current.json !== json) ref.current = { value, json }
  return ref.current.value
}

// 非 React 版本：next 跟 current 內容一樣就回傳 current。
export function sameOrNext<T>(current: T, next: T): T {
  return JSON.stringify(current) === JSON.stringify(next) ? current : next
}
