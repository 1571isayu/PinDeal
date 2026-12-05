import { authHeaders } from '../auth'
import type { RideView } from './ride'

// 叫車 API（server/rideStore.ts）。只拿得到自己的叫車狀態。

export const RIDE_POLL_MS = 1000

async function rideFrom(response: Response): Promise<RideView | null> {
  if (!response.ok) return null
  return ((await response.json()) as { ride: RideView | null }).ride
}

export async function fetchRide(): Promise<RideView | null> {
  try {
    return await rideFrom(await fetch('/api/ride', { headers: authHeaders() }))
  } catch {
    return null
  }
}

// 按 Call taxi now：鎖定一口價。
export async function confirmRide(): Promise<RideView | null> {
  try {
    return await rideFrom(await fetch('/api/ride/confirm', { method: 'POST', headers: authHeaders() }))
  } catch {
    return null
  }
}

// 車到了，按 I'm in the taxi。
export async function boardRide(): Promise<RideView | null> {
  try {
    return await rideFrom(await fetch('/api/ride/board', { method: 'POST', headers: authHeaders() }))
  } catch {
    return null
  }
}
