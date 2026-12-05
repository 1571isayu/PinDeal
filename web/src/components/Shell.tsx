import type { ReactNode } from 'react'
import { NavLink } from 'react-router-dom'
import accountIcon from '../assets/icon-account.png'
import homeIcon from '../assets/icon-home.png'
import prefsIcon from '../assets/icon-prefs.png'
import walletIcon from '../assets/icon-wallet.png'
import logoUrl from '../assets/logo.png'
import { LangToggle, useTr } from '../i18n'

const TABS = [
  { to: '/', label: ['Home', '首頁'], icon: homeIcon, large: false },
  { to: '/prefs', label: ['Prefs', '偏好'], icon: prefsIcon, large: true },
  { to: '/wallet', label: ['Wallet', '錢包'], icon: walletIcon, large: false },
  { to: '/account', label: ['Account', '帳號'], icon: accountIcon, large: false },
] as const

export function PhoneShell({ children }: { children: ReactNode }) {
  return (
    <div className="stage">
      <div className="phone">
        <div className="status-bar">
          <span>1:23</span>
          <span className="status-mid">
            <img className="status-logo" src={logoUrl} alt="" />
            PinDeal
          </span>
          <span className="status-right">
            <LangToggle />
            4G 84%
          </span>
        </div>
        {children}
      </div>
    </div>
  )
}

export function BrandMark() {
  const tr = useTr()
  return (
    <div className="brand">
      <img className="brand-logo" src={logoUrl} alt="" />
      <div>
        <p className="brand-kicker">{tr('Different starts. One meter.', '不同起點，一起跳表。')}</p>
        <h1 className="brand-name">PinDeal</h1>
      </div>
    </div>
  )
}

export function TabBar() {
  const tr = useTr()
  return (
    <nav className="tabbar" aria-label="Main">
      {TABS.map((item) => (
        <NavLink
          key={item.to}
          to={item.to}
          end={item.to === '/'}
          className={({ isActive }) => `tab ${isActive ? 'tab-on' : ''}`}
        >
          <span className="tab-icon-slot">
            <img
              className={`tab-icon ${item.large ? 'tab-icon-lg' : ''}`}
              src={item.icon}
              alt=""
            />
          </span>
          {tr(item.label[0], item.label[1])}
        </NavLink>
      ))}
    </nav>
  )
}

export function StepHeader({ title, onBack }: { title: string; onBack: () => void }) {
  const tr = useTr()
  return (
    <header className="ride-head">
      <button type="button" className="back" onClick={onBack} aria-label={tr('Back', '返回')}>
        ←
      </button>
      <div className="ride-head-copy">
        <h2>{title}</h2>
      </div>
    </header>
  )
}

export function Screen({
  children,
  withTabs,
}: {
  children: ReactNode
  withTabs?: boolean
}) {
  return (
    <div className={`screen ${withTabs ? 'screen-tabs' : ''}`}>
      {children}
      {withTabs ? <TabBar /> : null}
    </div>
  )
}
