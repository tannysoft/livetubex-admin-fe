'use client'

import { THAI_MONTHS_SHORT } from '@/lib/utils'

const WEEKDAYS = ['อา.', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.']

/**
 * เลือกวันที่ทำงาน (กดทีละวัน เลือกได้หลายวัน) — ฟอร์มเบิก LIFF + สร้าง/แก้/อนุมัติของแอดมิน
 * 1 ช่อง = 1 วัน: วันในสัปดาห์ / เลขวัน / เดือน
 */
export default function WorkDatePicker({ days, value, onChange, disabled }: {
  days: string[]
  value: string[]
  onChange: (days: string[]) => void
  disabled?: boolean
}) {
  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(3.5rem,1fr))] gap-2" role="group" aria-label="วันที่ทำงาน">
      {days.map((date) => {
        const d = new Date(date + 'T00:00:00')
        const active = value.includes(date)
        const month = THAI_MONTHS_SHORT[d.getMonth()]
        return (
          <button
            key={date}
            type="button"
            disabled={disabled}
            aria-pressed={active}
            aria-label={`${WEEKDAYS[d.getDay()]} ${d.getDate()} ${month}`}
            onClick={() => onChange(active ? value.filter((x) => x !== date) : [...value, date].sort())}
            className={`flex flex-col items-center rounded-2xl border py-2 leading-tight transition-colors disabled:opacity-60 ${
              active ? 'border-brand bg-brand text-white' : 'border-gray-200 bg-white text-gray-500 hover:border-gray-400'
            }`}
          >
            <span className="text-[11px]">{WEEKDAYS[d.getDay()]}</span>
            <span className={`text-lg font-bold tabular-nums ${active ? '' : 'text-gray-900'}`}>{d.getDate()}</span>
            <span className="text-[11px]">{month}</span>
          </button>
        )
      })}
    </div>
  )
}
