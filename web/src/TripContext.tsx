import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { clearSessionUsername, fetchMe, logoutOnServer, readSessionRiderId, readSessionUsername } from './auth'
import { blankDemand, cloneRider } from './data'
import { usernameForRider, type MatchRecord } from './engine/match'
import { type JoinMatchResult, postMatchJoin } from './engine/matchApi'
import { keepOwnMatch } from './engine/matchView'
import type { MatchJoinBody } from './engine/routePage'
import { demandFromLastSetup, initialDemand } from './setup'
import type { Place, RiderDemand, SavedSlot, SavedSlotId } from './types'

type TripContextValue = {
  you: RiderDemand
  paid: boolean
  match: MatchRecord | null
  savedSlots: SavedSlot[]
  recents: Place[]
  joinCurrentMatch: (body: MatchJoinBody) => Promise<JoinMatchResult>
  absorbMatch: (record: MatchRecord) => void
  pay: () => void
  resetTrip: () => void
  logout: () => void
  // 依登入的帳號重新載入設定頁資料（demo 人設、上次的設定或空白）。
  restoreYou: () => Promise<void>
  // true：一般帳號的上次設定還在向伺服器拿。此時不要判斷「還沒選地點」。
  setupLoading: boolean
  setYou: (you: RiderDemand) => void
  setSavedPlace: (id: SavedSlotId, place: Place) => void
  pushRecent: (place: Place) => void
}

const TripContext = createContext<TripContextValue | null>(null)

const EMPTY_SLOTS: SavedSlot[] = [
  { id: 'home', label: 'Home', place: null },
  { id: 'work', label: 'Work', place: null },
  { id: 'favorite', label: 'Favorite', place: null },
]

function needsSavedSetup(): boolean {
  return readSessionUsername() != null && readSessionRiderId() == null
}

function youFromSession(): RiderDemand {
  return initialDemand(readSessionUsername())
}

export function TripProvider({ children }: { children: ReactNode }) {
  const [you, setYou] = useState<RiderDemand>(youFromSession)
  const [setupLoading, setSetupLoading] = useState(needsSavedSetup)
  const [paid, setPaid] = useState(false)
  const [match, setMatch] = useState<MatchRecord | null>(null)
  const [savedSlots, setSavedSlots] = useState<SavedSlot[]>(EMPTY_SLOTS)
  const [recents, setRecents] = useState<Place[]>([])

  const sessionUsername = useCallback(() => {
    return readSessionUsername() ?? usernameForRider(you.id)
  }, [you.id])

  const joinCurrentMatch = useCallback(async (body: MatchJoinBody) => {
    const result = await postMatchJoin(body)
    if (result.ok) setMatch(result.record)
    return result
  }, [])

  const absorbMatch = useCallback(
    (record: MatchRecord) => {
      setMatch((current) => keepOwnMatch(current, record, sessionUsername()))
    },
    [sessionUsername],
  )

  const setSavedPlace = useCallback((id: SavedSlotId, place: Place) => {
    setSavedSlots((prev) => prev.map((slot) => (slot.id === id ? { ...slot, place } : slot)))
  }, [])

  const pushRecent = useCallback((place: Place) => {
    setRecents((prev) => [place, ...prev.filter((item) => item.id !== place.id)].slice(0, 6))
  }, [])

  const pay = useCallback(() => {
    setPaid(true)
  }, [])

  const resetTrip = useCallback(() => {
    setMatch(null)
    setPaid(false)
    // demo 帳號每次新行程都回到人設。一般帳號保留目前的設定。
    const preset = readSessionRiderId()
    if (preset) setYou(cloneRider(preset))
  }, [])

  const logout = useCallback(() => {
    void logoutOnServer()
    clearSessionUsername()
    setMatch(null)
    setPaid(false)
    setYou(blankDemand())
  }, [])

  // 一般帳號：向伺服器拿上次的設定。demo 帳號與沒登入時不用拿。
  const loadSavedSetup = useCallback(async () => {
    if (!needsSavedSetup()) return
    const me = await fetchMe()
    setSetupLoading(false)
    switch (me.kind) {
      case 'ok':
        if (me.lastSetup) setYou(demandFromLastSetup(me.username, me.lastSetup))
        return
      case 'logged_out':
        // token 過期或伺服器資料庫重設：清掉本機登入。
        clearSessionUsername()
        setYou(blankDemand())
        return
      case 'offline':
        return
      default: {
        const _exhaustive: never = me
        return _exhaustive
      }
    }
  }, [])

  const restoreYou = useCallback(async () => {
    setYou(initialDemand(readSessionUsername()))
    setSetupLoading(needsSavedSetup())
    await loadSavedSetup()
  }, [loadSavedSetup])

  // 重新整理頁面時也載入上次的設定。初始值已是 initialDemand，這裡只做非同步的部分。
  useEffect(() => {
    void loadSavedSetup()
  }, [loadSavedSetup])

  const value = useMemo<TripContextValue>(
    () => ({
      you,
      paid,
      match,
      savedSlots,
      recents,
      joinCurrentMatch,
      absorbMatch,
      pay,
      resetTrip,
      logout,
      restoreYou,
      setupLoading,
      setYou,
      setSavedPlace,
      pushRecent,
    }),
    [
      you,
      paid,
      match,
      savedSlots,
      recents,
      joinCurrentMatch,
      absorbMatch,
      pay,
      resetTrip,
      logout,
      restoreYou,
      setupLoading,
    ],
  )

  return <TripContext.Provider value={value}>{children}</TripContext.Provider>
}

export function useTrip(): TripContextValue {
  const ctx = useContext(TripContext)
  if (!ctx) throw new Error('useTrip must be used inside TripProvider')
  return ctx
}
