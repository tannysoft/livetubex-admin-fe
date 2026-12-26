'use client'

export type CountTab<T extends string> = { value: T; label: string; count: number; detail?: string }

/** แถบเลือกสถานะแบบช่องติดกัน ตัวเลขใหญ่ ช่องที่เลือก = พื้นเข้ม — จอเล็กเลื่อนแนวนอนในแถบเอง หน้าไม่ล้น */
export default function CountTabs<T extends string>({ tabs, value, onChange, label }: {
  tabs: CountTab<T>[]
  value: T
  onChange: (next: T) => void
  label: string
}) {
  return (
    <div className="-mx-4 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:px-0">
      <div role="group" aria-label={label} className="flex min-w-full divide-x divide-gray-200 overflow-hidden rounded-xl border border-gray-200 max-sm:w-max">
        {tabs.map((tab) => {
          const on = tab.value === value
          return (
            <button
              key={tab.value}
              type="button"
              aria-pressed={on}
              onClick={() => onChange(tab.value)}
              className={`min-w-28 flex-1 whitespace-nowrap px-4 py-3 text-left transition-colors ${on ? 'bg-ink text-white' : 'bg-white text-gray-900 hover:bg-gray-50'}`}
            >
              <span className={`block text-sm ${on ? 'text-white/80' : 'text-gray-600'}`}>{tab.label}</span>
              <span className="block text-3xl font-bold leading-tight tabular-nums">{tab.count}</span>
              {tab.detail && <span className={`block text-sm tabular-nums ${on ? 'text-white/80' : 'text-gray-500'}`}>{tab.detail}</span>}
            </button>
          )
        })}
      </div>
    </div>
  )
}
