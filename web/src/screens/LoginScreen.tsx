import { useState, type FormEvent } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { authErrorCopy, login, readSessionUsername, register } from '../auth'
import { BrandMark, Screen } from '../components/Shell'
import { useLang, useTr } from '../i18n'
import { useTrip } from '../TripContext'

type Mode = 'login' | 'register'

export function LoginScreen() {
  const navigate = useNavigate()
  const { restoreYou } = useTrip()
  const { lang } = useLang()
  const tr = useTr()
  const [mode, setMode] = useState<Mode>('login')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)

  if (readSessionUsername()) {
    return <Navigate to="/" replace />
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    setError('')
    setPending(true)
    const result = mode === 'login' ? await login(username, password) : await register(username, password)
    setPending(false)
    if (!result.ok) {
      setError(authErrorCopy(result.error, lang))
      return
    }
    // demo 帳號帶入人設；一般帳號帶入上次的設定，沒有就空白。
    await restoreYou()
    navigate('/')
  }

  function switchMode(next: Mode) {
    setMode(next)
    setError('')
    setPassword('')
  }

  const isLogin = mode === 'login'
  // 註冊一定要密碼。登入時 demo 帳號可以不填密碼。
  const canSubmit = username.trim() !== '' && (isLogin || password !== '')

  return (
    <Screen withTabs>
      <form className="page-pad" onSubmit={(event) => void onSubmit(event)}>
        <BrandMark />
        <h2 className="page-title">{isLogin ? tr('Log in', '登入') : tr('Create account', '建立帳號')}</h2>
        <label className="field">
          <span>{tr('Username', '帳號')}</span>
          <input
            type="text"
            name="username"
            autoComplete="username"
            autoFocus
            value={username}
            onChange={(event) => setUsername(event.target.value)}
          />
        </label>
        <label className="field">
          <span>{tr('Password', '密碼')}</span>
          <input
            type="password"
            name="password"
            autoComplete={isLogin ? 'current-password' : 'new-password'}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </label>
        {isLogin ? (
          <p className="form-hint">
            {tr('Demo accounts Yu, Chiang, Lin, and Yang need no password.', 'Demo 帳號 Yu、Chiang、Lin、Yang 不用密碼。')}
          </p>
        ) : (
          <p className="form-hint">
            {tr(
              '3–20 letters, numbers, or underscores. Password: 8 characters or more.',
              '帳號 3–20 個英文字母、數字或底線。密碼至少 8 個字元。',
            )}
          </p>
        )}
        {error ? (
          <p className="form-error" role="alert">
            {error}
          </p>
        ) : null}
        <button type="submit" className="cta" disabled={pending || !canSubmit}>
          {isLogin ? tr('Log in', '登入') : tr('Create account', '建立帳號')}
        </button>
        <button
          type="button"
          className="form-switch"
          onClick={() => switchMode(isLogin ? 'register' : 'login')}
        >
          {isLogin ? tr('New here? Create an account', '第一次用？建立帳號') : tr('Have an account? Log in', '已經有帳號？登入')}
        </button>
      </form>
    </Screen>
  )
}
