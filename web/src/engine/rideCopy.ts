import { cancelFeeAt, CANCEL_FEE_NT, type RideView } from './ride'

// 叫車畫面的文字（乘客看的文字一律英文）。

export function countdownCopy(untilIso: string | null, nowMs: number): string {
  if (!untilIso) return ''
  const left = Math.max(0, Math.ceil((Date.parse(untilIso) - nowMs) / 1000))
  return `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`
}

export function minutesUntil(iso: string | null, nowMs: number): number {
  if (!iso) return 0
  return Math.max(0, Math.ceil((Date.parse(iso) - nowMs) / 60_000))
}

// 取消按鈕下面的提示：現在取消要不要錢。
export function cancelNotice(ride: RideView | null, nowMs: number): string {
  if (!ride || ride.status === 'unconfirmed' || ride.status === 'waiting_others') return 'Cancel now: free.'
  if (ride.status === 'on_board') return 'You are on board. You cannot cancel now.'
  const dispatchedMs = ride.dispatchedAt ? Date.parse(ride.dispatchedAt) : null
  if (cancelFeeAt(dispatchedMs, nowMs) === 0) {
    return `Free cancellation for ${countdownCopy(ride.freeCancelUntil, nowMs)}. After that: NT$${CANCEL_FEE_NT}.`
  }
  return `Cancel now: NT$${CANCEL_FEE_NT} fee.`
}

// 狀態一行字。
export function rideStatusCopy(ride: RideView, nowMs: number): string {
  switch (ride.status) {
    case 'unconfirmed':
      return ride.confirmDeadline
        ? `Confirm within ${countdownCopy(ride.confirmDeadline, nowMs)} to keep your seat.`
        : 'Confirm to call your taxi.'
    case 'waiting_others':
      return ride.waitingFor === 1
        ? 'Fare locked. Waiting for 1 rider to confirm.'
        : `Fare locked. Waiting for ${ride.waitingFor} riders to confirm.`
    case 'dispatched':
      return `Your taxi arrives at your pickup in ${minutesUntil(ride.pickupAt, nowMs)} min.`
    case 'arrived':
      return `Your taxi is at your pickup. Get in within ${countdownCopy(ride.boardDeadline, nowMs)}.`
    case 'on_board':
      return `On board. Drop-off in ${minutesUntil(ride.dropoffAt, nowMs)} min.`
    case 'done':
      return `Trip complete. Charged NT$${ride.charged ?? ride.payable}.`
    case 'cancelled':
      return ride.fee > 0 ? `Ride cancelled. Cancellation fee NT$${ride.fee}.` : 'Ride cancelled. No fee.'
    case 'no_show':
      return `You did not get in within 3 min. The taxi left. Fee NT$${ride.fee}.`
    default: {
      const _exhaustive: never = ride.status
      return _exhaustive
    }
  }
}

// 是否已派車（要去 Track 頁看車）。
export function isTaxiOnTheWay(ride: RideView | null): boolean {
  return ride?.status === 'dispatched' || ride?.status === 'arrived' || ride?.status === 'on_board' || ride?.status === 'done'
}

// 車子在自己這段路上的進度（0 = 上車點，1 = 下車點），用來在地圖上畫車子。
export function rideProgress(ride: RideView | null, nowMs: number): number {
  if (!ride?.pickupAt || !ride.dropoffAt || ride.status !== 'on_board') return ride?.status === 'done' ? 1 : 0
  const start = Date.parse(ride.pickupAt)
  const end = Date.parse(ride.dropoffAt)
  if (end <= start) return 1
  return Math.min(1, Math.max(0, (nowMs - start) / (end - start)))
}
