'use client'

export type CountTab<T extends string> = { value: T; label: string; /** ไม่ส่ง = ยังนับไม่เสร็จ */ count?: number; detail?: string }

/** แถบเลือกสถานะบรรทัดเดียว กว้างเท่าเนื้อหา ช่องที่เลือก = พื้นเข้ม — จอเล็กเลื่อนแนวนอนในแถบเอง หน้าไม่ล้น */
export default function CountTabs<T extends string>({ tabs, value, onChange, label }: {
  tabs: CountTab<T>[]
  value: T
  onChange: (next: T) => void
  label: string
}) {
  return (
    <div className="-mx-4 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:px-0">
      <div role="group" aria-label={label} className="flex w-max divide-x divide-gray-200 overflow-hidden rounded-lg border border-gray-200">
        {tabs.map((tab) => {
          const on = tab.value === value
          return (
            <button
              key={tab.value}
              type="button"
              aria-pressed={on}
              onClick={() => onChange(tab.value)}
              className={`flex h-10 items-center gap-2 whitespace-nowrap px-3.5 text-sm transition-colors ${on ? 'bg-ink text-white' : 'bg-white text-gray-900 hover:bg-gray-50'}`}
            >
              <span className={on ? 'font-medium' : 'text-gray-600'}>{tab.label}</span>
              <span className="font-bold tabular-nums">{tab.count ?? <span className="font-normal opacity-50" aria-label="กำลังนับ">…</span>}</span>
              {tab.detail && <span className={`tabular-nums ${on ? 'text-white/70' : 'text-gray-500'}`}>{tab.detail}</span>}
            </button>
          )
        })}
      </div>
    </div>
  )
}
