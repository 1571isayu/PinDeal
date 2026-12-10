import { pick, type Lang } from '../lang'
import { cancelFeeAt, CANCEL_FEE_NT, type RideView } from './ride'

// 叫車畫面的文字（英文與中文）。

export function countdownCopy(untilIso: string | null, nowMs: number): string {
  if (!untilIso) return ''
  const left = Math.max(0, Math.ceil((Date.parse(untilIso) - nowMs) / 1000))
  return `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`
}

// 還剩幾分鐘。scale 是模擬時間的倍數：demo 團時間快 10 倍（0.1），
// 畫面顯示真實的分鐘數（例如第二站約 12 分鐘），只是倒數跑得比較快。
export function minutesUntil(iso: string | null, nowMs: number, scale = 1): number {
  if (!iso) return 0
  const realMs = (Date.parse(iso) - nowMs) / (scale > 0 ? scale : 1)
  return Math.max(0, Math.ceil(realMs / 60_000))
}

// 取消按鈕下面的提示：現在取消要不要錢。
export function cancelNotice(ride: RideView | null, nowMs: number, lang: Lang = 'en'): string {
  if (!ride || ride.status === 'unconfirmed' || ride.status === 'waiting_others') return pick(lang, 'Cancel now: free.', '現在取消免費。')
  if (ride.status === 'on_board') return pick(lang, 'You are on board. You cannot cancel now.', '你已經上車，不能取消。')
  const dispatchedMs = ride.dispatchedAt ? Date.parse(ride.dispatchedAt) : null
  if (cancelFeeAt(dispatchedMs, nowMs) === 0) {
    const left = countdownCopy(ride.freeCancelUntil, nowMs)
    return pick(
      lang,
      `Free cancellation for ${left}. After that: NT$${CANCEL_FEE_NT}.`,
      `還有 ${left} 可以免費取消，之後收 NT$${CANCEL_FEE_NT}。`,
    )
  }
  return pick(lang, `Cancel now: NT$${CANCEL_FEE_NT} fee.`, `現在取消要付 NT$${CANCEL_FEE_NT} 取消費。`)
}

// 狀態一行字。
export function rideStatusCopy(ride: RideView, nowMs: number, lang: Lang = 'en'): string {
  const tr = (en: string, zh: string) => pick(lang, en, zh)
  switch (ride.status) {
    case 'unconfirmed':
      return ride.confirmDeadline
        ? tr(
            `Confirm within ${countdownCopy(ride.confirmDeadline, nowMs)} to keep your seat.`,
            `請在 ${countdownCopy(ride.confirmDeadline, nowMs)} 內確認，才能保留座位。`,
          )
        : tr('Confirm to call your taxi.', '確認後就幫你叫車。')
    case 'waiting_others':
      return ride.waitingFor === 1
        ? tr('Fare locked. Waiting for 1 rider to confirm.', '車資已鎖定，等 1 位乘客確認。')
        : tr(
            `Fare locked. Waiting for ${ride.waitingFor} riders to confirm.`,
            `車資已鎖定，等 ${ride.waitingFor} 位乘客確認。`,
          )
    case 'dispatched':
      return tr(
        `Your taxi arrives at your pickup in ${minutesUntil(ride.pickupAt, nowMs, ride.timeScale)} min.`,
        `計程車 ${minutesUntil(ride.pickupAt, nowMs, ride.timeScale)} 分鐘後到你的上車點。`,
      )
    case 'arrived':
      return tr(
        `Your taxi is at your pickup. Get in within ${countdownCopy(ride.boardDeadline, nowMs)}.`,
        `計程車到了，請在 ${countdownCopy(ride.boardDeadline, nowMs)} 內上車。`,
      )
    case 'on_board':
      return tr(
        `On board. Drop-off in ${minutesUntil(ride.dropoffAt, nowMs, ride.timeScale)} min.`,
        `已上車，${minutesUntil(ride.dropoffAt, nowMs, ride.timeScale)} 分鐘後下車。`,
      )
    case 'done':
      return tr(
        `Trip complete. Charged NT$${ride.charged ?? ride.payable}.`,
        `行程結束，已扣款 NT$${ride.charged ?? ride.payable}。`,
      )
    case 'cancelled':
      return ride.fee > 0
        ? tr(`Ride cancelled. Cancellation fee NT$${ride.fee}.`, `已取消，取消費 NT$${ride.fee}。`)
        : tr('Ride cancelled. No fee.', '已取消，不收費。')
    case 'no_show':
      return tr(
        `You did not get in within 3 min. The taxi left. Fee NT$${ride.fee}.`,
        `你 3 分鐘內沒有上車，車子先走了。取消費 NT$${ride.fee}。`,
      )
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
