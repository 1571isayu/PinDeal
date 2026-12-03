import { useState, type FormEvent } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { authErrorCopy, login, readSessionRiderId, readSessionUsername, register } from '../auth'
import { BrandMark, Screen } from '../components/Shell'
import { cloneRider, YOU_ID } from '../data'
import { useTrip } from '../TripContext'

type Mode = 'login' | 'register'

export function LoginScreen() {
  const navigate = useNavigate()
  const { setYou } = useTrip()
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
      setError(authErrorCopy(result.error))
      return
    }
    // demo 帳號帶入人設。一般帳號先用預設表單（第 3 步改成空白或上次的設定）。
    setYou(cloneRider(readSessionRiderId() ?? YOU_ID))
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
        <h2 className="page-title">{isLogin ? 'Log in' : 'Create account'}</h2>
        <label className="field">
          <span>Username</span>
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
          <span>Password</span>
          <input
            type="password"
            name="password"
            autoComplete={isLogin ? 'current-password' : 'new-password'}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </label>
        {isLogin ? (
          <p className="form-hint">Demo accounts Yu, Chiang, Lin, and Yang need no password.</p>
        ) : (
          <p className="form-hint">3–20 letters, numbers, or underscores. Password: 8 characters or more.</p>
        )}
        {error ? (
          <p className="form-error" role="alert">
            {error}
          </p>
        ) : null}
        <button type="submit" className="cta" disabled={pending || !canSubmit}>
          {isLogin ? 'Log in' : 'Create account'}
        </button>
        <button
          type="button"
          className="form-switch"
          onClick={() => switchMode(isLogin ? 'register' : 'login')}
        >
          {isLogin ? 'New here? Create an account' : 'Have an account? Log in'}
        </button>
      </form>
    </Screen>
  )
}
