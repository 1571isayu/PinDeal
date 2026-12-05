import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { readSessionUsername } from '../auth'
import { Screen } from '../components/Shell'
import { holdStateOf, holdWaitLine } from '../engine/hold'
import { usernameForRider } from '../engine/match'
import { fetchMatch, leaveMatch, MATCH_POLL_MS, rideSoloNow } from '../engine/matchApi'
import { canSkipToPay, isMatchReady, ownTheater, THEATER_LINE_MS } from '../engine/matchView'
import { useLang, useTr } from '../i18n'
import { useTrip } from '../TripContext'

const HOLD_TICK_MS = 500

export function NegotiateScreen() {
  const navigate = useNavigate()
  const { you, match, absorbMatch, resetTrip } = useTrip()
  const [busy, setBusy] = useState(false)
  const { lang } = useLang()
  const tr = useTr()
  const username = readSessionUsername() ?? usernameForRider(you.id)
  const ready = match != null && isMatchReady(match, username)
  const lines = match && ready ? ownTheater(match, username, lang) : []
  const [shown, setShown] = useState(0)
  const [nowMs, setNowMs] = useState(() => Date.now())
  const waitCopy =
    match != null && match.status === 'collecting'
      ? holdWaitLine(holdStateOf(match), nowMs, lang)
      : ''

  useEffect(() => {
    if (ready) return
    let cancelled = false
    const pull = async () => {
      try {
        const record = await fetchMatch()
        if (!cancelled) absorbMatch(record)
      } catch {
        return
      }
    }
    void pull()
    const timer = window.setInterval(() => {
      void pull()
    }, MATCH_POLL_MS)
    return () => {
      cancelled = true
      window.clearInterval(timer)
    }
  }, [absorbMatch, ready])

  useEffect(() => {
    if (ready) return
    const timer = window.setInterval(() => {
      setNowMs(Date.now())
    }, HOLD_TICK_MS)
    return () => window.clearInterval(timer)
  }, [ready])

  useEffect(() => {
    if (!ready) {
      setShown(0)
      return
    }
    if (lines.length === 0) {
      navigate('/ride/pay')
      return
    }
    if (shown === 0) {
      setShown(1)
      return
    }
    const timer = window.setTimeout(() => {
      if (shown >= lines.length) {
        navigate('/ride/pay')
        return
      }
      setShown((count) => count + 1)
    }, THEATER_LINE_MS)
    return () => window.clearTimeout(timer)
  }, [lines.length, navigate, ready, shown])

  // 不等了：離開這一團，回到設定頁。
  async function onCancel() {
    setBusy(true)
    await leaveMatch()
    setBusy(false)
    resetTrip()
    navigate('/ride/details')
  }

  // 不等了：改成自己搭，直接到付款頁。
  async function onSolo() {
    setBusy(true)
    const record = await rideSoloNow()
    setBusy(false)
    if (!record) return
    absorbMatch(record)
    navigate('/ride/pay')
  }

  function onSkip() {
    if (!canSkipToPay(match, username)) return
    navigate('/ride/pay')
  }

  return (
    <Screen>
      <div className="match-screen">
        {ready ? (
          <ul className="theater-lines">
            {lines.slice(0, shown).map((line, index) => (
              <li key={`${index}-${line}`}>{line}</li>
            ))}
          </ul>
        ) : (
          <>
            <div className="spin" aria-hidden />
            <h2>{tr('Waiting for nearby riders', '正在等附近的乘客')}</h2>
            {waitCopy ? (
              <p aria-live="polite">{waitCopy}</p>
            ) : null}
            <div className="wait-actions">
              <button type="button" className="cta" disabled={busy} onClick={() => void onSolo()}>
                {tr('Ride solo now', '現在就自己搭')}
              </button>
              <button type="button" className="ghost-btn" disabled={busy} onClick={() => void onCancel()}>
                {tr('Cancel', '取消')}
              </button>
            </div>
          </>
        )}
        <button type="button" className="ghost-btn" disabled={!canSkipToPay(match, username)} onClick={onSkip}>
          {tr('Skip wait', '跳過等待')}
        </button>
      </div>
    </Screen>
  )
}
