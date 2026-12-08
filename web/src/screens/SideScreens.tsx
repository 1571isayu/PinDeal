import { Navigate, useNavigate } from 'react-router-dom'
import profileIcon from '../assets/profile-svgrepo-com.svg?url'
import accessIcon from '../assets/icon-pref-access.png'
import timeIcon from '../assets/icon-pref-time.png'
import walkIcon from '../assets/icon-pref-walk.png'
import walletMark from '../assets/wallet.png'
import { readSessionUsername } from '../auth'
import { Screen } from '../components/Shell'
import { useLang, useTr } from '../i18n'
import { PriorityPicker } from '../components/PriorityPicker'
import { WALK_MAX, WALK_MIN } from '../priority'
import { useTrip } from '../TripContext'


const PREF_ICONS = {
  time: timeIcon,
  access: accessIcon,
  walk: walkIcon,
} as const

function PrefIcon({ kind }: { kind: keyof typeof PREF_ICONS }) {
  return <img className="pref-ico-img" src={PREF_ICONS[kind]} alt="" />
}

function PrefSwitch({
  on,
  onToggle,
  label,
}: {
  on: boolean
  onToggle: () => void
  label: string
}) {
  return (
    <button
      type="button"
      className={`pref-switch ${on ? 'pref-switch-on' : ''}`}
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={onToggle}
    />
  )
}

export function PrefsScreen() {
  const { you, setYou } = useTrip()
  const tr = useTr()
  const walkMin = Math.min(WALK_MAX, Math.max(WALK_MIN, you.maxWalkMin))
  const priority = you.priority ?? (you.extraPay ? 'time' : null)

  return (
    <Screen withTabs>
      <div className="page-pad prefs-page">
        <h2 className="prefs-title">{tr('Preferences', '偏好設定')}</h2>
        <p className="prefs-lead">{tr('Set your ride preferences for a better experience.', '設定你的乘車偏好。')}</p>

        <article className="pref-card">
          <div className="pref-row">
            <span className="pref-ico">
              <PrefIcon kind="time" />
            </span>
            <div className="pref-copy">
              <h3>{tr('What matters most', '我最在意')}</h3>
              <p>{tr('Riders who pick the same are matched first.', '選一樣的人會優先湊在一起。')}</p>
            </div>
          </div>
          <PriorityPicker value={priority} onChange={(next) => setYou({ ...you, priority: next, extraPay: false })} />
        </article>

        <article className="pref-card">
          <div className="pref-row">
            <span className="pref-ico">
              <PrefIcon kind="access" />
            </span>
            <div className="pref-copy">
              <h3>{tr('Accessible vehicle', '無障礙車')}</h3>
              <p>{tr('Prefer rides with wheelchair accessible vehicles.', '需要可以載輪椅的車。')}</p>
            </div>
            <PrefSwitch
              label={tr('Accessible vehicle', '無障礙車')}
              on={you.accessibility}
              onToggle={() => setYou({ ...you, accessibility: !you.accessibility })}
            />
          </div>
        </article>

        <article className="pref-card">
          <div className="pref-row">
            <span className="pref-ico">
              <PrefIcon kind="walk" />
            </span>
            <div className="pref-copy">
              <h3>{tr('Max walk in total', '走路最多（上下車合計）')}</h3>
            </div>
            <strong className="pref-walk-val">
              {walkMin} {tr('min', '分鐘')}
            </strong>
          </div>
          <label className="pref-slider">
            <input
              type="range"
              min={WALK_MIN}
              max={WALK_MAX}
              value={walkMin}
              onChange={(event) => setYou({ ...you, maxWalkMin: Number(event.target.value) })}
            />
            <span className="pref-slider-ends">
              <span>
                {WALK_MIN} {tr('min', '分鐘')}
              </span>
              <span>
                {WALK_MAX} {tr('min', '分鐘')}
              </span>
            </span>
          </label>
          <p className="pref-note">
            {tr(
              'These prefs fill the next trip form. Other riders never see them.',
              '這些設定會帶入下一次的行程，其他乘客看不到。',
            )}
          </p>
        </article>
      </div>
    </Screen>
  )
}

export function WalletScreen() {
  const tr = useTr()
  return (
    <Screen withTabs>
      <div className="page-pad wallet-page">
        <header className="wallet-head">
          <div>
            <h2 className="wallet-title">{tr('Wallet', '錢包')}</h2>
            <p className="wallet-lead">{tr('Your ride credits and payment details.', '你的乘車金與付款方式。')}</p>
          </div>
          <img className="wallet-mark" src={walletMark} alt="" />
        </header>

        <article className="wallet-credit">
          <div>
            <p className="wallet-credit-kicker">{tr('Ride credit', '乘車金')}</p>
            <strong className="wallet-credit-amt">NT$120</strong>
            <p>{tr('Use this toward your share of a split fare.', '可以折抵你分到的車資。')}</p>
          </div>
          <span className="wallet-coin" aria-hidden>
            <svg viewBox="0 0 64 64" width="56" height="56">
              <circle cx="32" cy="32" r="24" fill="#f5c84a" />
              <circle cx="32" cy="32" r="18" fill="#ffe27a" />
              <text x="32" y="39" textAnchor="middle" fontSize="22" fontWeight="700" fill="#c9a227">
                $
              </text>
            </svg>
          </span>
        </article>

        <div className="wallet-list">
          <div className="wallet-row">
            <span className="wallet-row-ico" aria-hidden>
              <svg viewBox="0 0 24 24" width="20" height="20">
                <path
                  d="M10 13a3.5 3.5 0 0 1 0-5l2.1-2.1a3.5 3.5 0 0 1 5 5L15.8 12M14 11a3.5 3.5 0 0 1 0 5l-2.1 2.1a3.5 3.5 0 1 1-5-5L10.2 12"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.9"
                  strokeLinecap="round"
                />
              </svg>
            </span>
            <div className="wallet-row-copy">
              <h3>{tr('Test payment is on', '測試付款已開啟')}</h3>
              <p>{tr('No real charge in this demo.', '這個 demo 不會真的扣款。')}</p>
            </div>
            <span className="wallet-ok" aria-hidden>
              <svg viewBox="0 0 24 24" width="22" height="22">
                <circle cx="12" cy="12" r="10" fill="#e7f6ea" />
                <path
                  d="m8 12 3 3 5-6"
                  fill="none"
                  stroke="#3caf5a"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </span>
          </div>
          <div className="wallet-row">
            <span className="wallet-row-ico" aria-hidden>
              <svg viewBox="0 0 24 24" width="20" height="20">
                <path
                  d="M4 8h16v10a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8Zm0 0 2-4h12l2 4M8 13h.01M12 13h4"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </span>
            <div className="wallet-row-copy">
              <h3>{tr('NT$40 cancel fee', 'NT$40 取消費')}</h3>
              <p>{tr('after 3 min from dispatch, or no-show.', '派車超過 3 分鐘後取消，或沒有上車。')}</p>
            </div>
            <span className="wallet-chevron" aria-hidden>
              ›
            </span>
          </div>
        </div>
      </div>
    </Screen>
  )
}

function AccountRowIcon({ kind }: { kind: 'trip' | 'book' | 'pay' | 'acct' }) {
  switch (kind) {
    case 'trip':
      return (
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden>
          <circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" strokeWidth="1.8" />
          <path d="M12 8v5l3 2" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      )
    case 'book':
      return (
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden>
          <rect x="4" y="5" width="16" height="15" rx="2" fill="none" stroke="currentColor" strokeWidth="1.8" />
          <path d="M8 3v4M16 3v4M4 10h16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      )
    case 'pay':
      return (
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden>
          <rect x="3" y="7" width="18" height="12" rx="3" fill="none" stroke="currentColor" strokeWidth="1.8" />
          <path d="M16 13h2" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      )
    case 'acct':
      return (
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden>
          <circle cx="12" cy="8" r="3.2" fill="none" stroke="currentColor" strokeWidth="1.8" />
          <path d="M5 19c1.4-3.2 4-5 7-5s5.6 1.8 7 5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      )
    default: {
      const _exhaustive: never = kind
      return _exhaustive
    }
  }
}

// 介面語言：預設中文，英文是另一個選項。
function LanguageSetting() {
  const { lang, setLang } = useLang()
  const tr = useTr()
  return (
    <article className="lang-setting">
      <div>
        <h3>{tr('Language', '語言')}</h3>
        <p>{tr('Language of the app screens.', '介面顯示的語言。')}</p>
      </div>
      <div className="lang-options" role="radiogroup" aria-label={tr('Language', '語言')}>
        <button
          type="button"
          role="radio"
          aria-checked={lang === 'zh'}
          className={`lang-option ${lang === 'zh' ? 'lang-option-on' : ''}`}
          onClick={() => setLang('zh')}
        >
          中文
        </button>
        <button
          type="button"
          role="radio"
          aria-checked={lang === 'en'}
          className={`lang-option ${lang === 'en' ? 'lang-option-on' : ''}`}
          onClick={() => setLang('en')}
        >
          English
        </button>
      </div>
    </article>
  )
}

export function AccountScreen() {
  const navigate = useNavigate()
  const { logout } = useTrip()
  const tr = useTr()
  const username = readSessionUsername()
  if (!username) {
    return <Navigate to="/login" replace />
  }

  const rows = [
    { kind: 'trip' as const, title: tr('Trip history', '搭乘紀錄'), detail: tr('View your past trips', '查看過去的行程') },
    {
      kind: 'book' as const,
      title: tr('My bookings', '我的預約'),
      detail: tr('Manage upcoming and past bookings', '管理預約'),
    },
    { kind: 'pay' as const, title: tr('Payments', '付款'), detail: tr('Manage your payment methods', '管理付款方式') },
    { kind: 'acct' as const, title: tr('Account', '帳號'), detail: tr('Profile, settings, and more', '個人資料與設定') },
  ]

  return (
    <Screen withTabs>
      <div className="page-pad account-page">
        <header className="account-head">
          <img className="account-avatar" src={profileIcon} alt="" />
          <div className="account-who">
            <p className="account-kicker">{tr('Member', '會員')}</p>
            <h2 className="account-name">{username}</h2>
            <p className="account-thanks">{tr('Thanks for being part of PinDeal!', '謝謝你使用 PinDeal！')}</p>
          </div>
          <button type="button" className="account-edit">
            {tr('Edit profile', '編輯資料')} <span aria-hidden>›</span>
          </button>
        </header>

        <article className="account-member">
          <div className="account-member-top">
            <div>
              <p className="account-kicker">{tr('Share member', '共乘會員')}</p>
              <h3>{tr('Membership never expires', '會員資格永久有效')}</h3>
              <p>{tr('Keep sharing rides for a better tomorrow.', '一起共乘，讓明天更好。')}</p>
            </div>
            <span className="account-crown" aria-hidden>
              <svg viewBox="0 0 48 40" width="40" height="34">
                <path d="M6 28 12 10l12 10L36 8l6 20H6Z" fill="#ffd000" />
                <rect x="8" y="28" width="32" height="5" rx="2" fill="#ffe56a" />
              </svg>
            </span>
          </div>
          <div className="account-progress">
            <span>{tr('Upgrade progress', '升級進度')}</span>
            <span>{tr('0 / 5 trips', '0 / 5 趟')}</span>
          </div>
          <div className="account-bar" aria-hidden>
            <span />
          </div>
        </article>

        <div className="account-list">
          {rows.map((row) => (
            <div className="account-row" key={row.title}>
              <span className="account-row-ico">
                <AccountRowIcon kind={row.kind} />
              </span>
              <div className="account-row-copy">
                <h3>{row.title}</h3>
                <p>{row.detail}</p>
              </div>
              <span className="wallet-chevron" aria-hidden>
                ›
              </span>
            </div>
          ))}
        </div>

        <LanguageSetting />

        <button
          type="button"
          className="account-logout"
          onClick={() => {
            logout()
            navigate('/login')
          }}
        >
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden>
            <path
              d="M10 7V5a2 2 0 0 1 2-2h7v18h-7a2 2 0 0 1-2-2v-2M4 12h10M12 9l3 3-3 3"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          {tr('Log out', '登出')}
        </button>
      </div>
    </Screen>
  )
}
