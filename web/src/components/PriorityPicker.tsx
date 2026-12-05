import { useTr } from '../i18n'
import { PRIORITY_OPTIONS } from '../priority'
import type { Priority } from '../types'

// 「我最在意」：只能選一個，預設「沒有特別」。
// 牆（上面的拉桿）是不能超過的底線；這裡選的是在底線內最想變更好的一項，
// 配對時優先跟選一樣的人湊在一起，協商時代理人往這個方向爭取。
export function PriorityPicker({ value, onChange }: { value: Priority | null; onChange: (value: Priority | null) => void }) {
  const tr = useTr()
  return (
    <div className="priority-picker" role="radiogroup" aria-label={tr('What matters most', '我最在意')}>
      {PRIORITY_OPTIONS.map((option) => {
        const on = option.value === value
        return (
          <button
            key={option.value ?? 'none'}
            type="button"
            role="radio"
            aria-checked={on}
            className={`priority-chip ${on ? 'priority-chip-on' : ''}`}
            onClick={() => onChange(option.value)}
          >
            {tr(option.en, option.zh)}
          </button>
        )
      })}
    </div>
  )
}
