'use client'

import { useMemo, useState } from 'react'
import { Combobox, ComboboxButton, ComboboxInput, ComboboxOption, ComboboxOptions } from '@headlessui/react'
import { ChevronDownIcon } from '@heroicons/react/20/solid'
import type { Job } from '@/lib/types'
import { formatJobDates, jobDays } from '@/lib/job-dates'
import { THAI_MONTHS, THAI_MONTHS_SHORT } from '@/lib/utils'

/** วาดครั้งละไม่เกินนี้ — งานเก่ากว่านั้นค้นหาเจอเสมอ */
const MAX_SHOWN = 80

type JobSelectProps = {
  value: string
  onChange: (id: string) => void
  jobs: Job[]
  placeholder?: string
  /** ตัวเลือกที่ไม่ใช่งาน อยู่บนสุดเสมอ เช่น `{ value: '', label: 'ไม่ผูกกับงาน' }` */
  extraOptions?: { value: string; label: string }[]
  disabled?: boolean
  invalid?: boolean
  /** โชว์/ค้นด้วยชื่อลูกค้าและเลขเอกสาร — ปิดในหน้าทีมงาน */
  showClient?: boolean
  ariaLabel?: string
}

/** ข้อความที่ใช้ค้น: ชื่อ สถานที่ ลูกค้า + วันงานทุกวันหลายรูปแบบ (24 ธ.ค. 2569, 24 ธันวาคม, 24/12/2569, 24/12/69) */
export function jobSearchText(job: Job, showClient: boolean): string {
  const days = jobDays(job).map((iso) => {
    const [y, m, d] = iso.split('-').map(Number)
    const be = y + 543
    return `${d} ${THAI_MONTHS_SHORT[m - 1]} ${be} ${d} ${THAI_MONTHS[m - 1]} ${d}/${m}/${be} ${d}/${m}/${be % 100} ${iso}`
  })
  return [job.title, job.location, showClient && job.clientName, showClient && job.docNumber, ...days]
    .filter(Boolean).join(' ').toLowerCase()
}

/** ทุกคำต้องเจอ · เลข 1–2 หลักต้องตรงทั้งตัว ("5" ไม่ไปเจอ 15 หรือ 2569) */
export function matchesJobQuery(text: string, query: string): boolean {
  return query.split(/\s+/).filter(Boolean).every((w) =>
    /^\d{1,2}$/.test(w) ? new RegExp(`(^|\\D)0?${Number(w)}(\\D|$)`).test(text) : text.includes(w))
}

const optionCls = 'cursor-pointer select-none rounded-xl px-3 py-2.5 text-gray-900 data-focus:bg-brand-soft data-focus:outline-none data-selected:text-brand'

/** ช่องเลือกงานถ่ายทอดสด — พิมพ์ค้นหาได้ มีวันงานกำกับ งานใหม่อยู่บน */
export default function JobSelect({
  value, onChange, jobs, placeholder = 'เลือกงาน…', extraOptions = [], disabled, invalid, showClient = true, ariaLabel = 'งาน',
}: JobSelectProps) {
  const [query, setQuery] = useState('')
  const q = query.trim().toLowerCase()

  const indexed = useMemo(
    () => [...jobs]
      .sort((a, b) => (b.date || '').localeCompare(a.date || ''))
      .map((job) => ({ job, text: jobSearchText(job, showClient) })),
    [jobs, showClient],
  )
  const found = useMemo(() => (q ? indexed.filter((x) => matchesJobQuery(x.text, q)) : indexed), [indexed, q])
  const shown = found.slice(0, MAX_SHOWN)
  // งานที่เลือกไว้ต้องอยู่ในรายการเสมอ แม้เก่าเกินจำนวนที่วาด
  const picked = !q && found.slice(MAX_SHOWN).find((x) => x.job.id === value)
  if (picked) shown.unshift(picked)
  const extras = extraOptions.filter((o) => !q || o.label.toLowerCase().includes(q))

  const display = (id: string) => {
    const job = jobs.find((j) => j.id === id)
    if (!job) return extraOptions.find((o) => o.value === id)?.label ?? ''
    // วันขึ้นก่อน — ชื่องานยาวถูกตัดท้าย แต่วันยังเห็นเสมอ
    return [formatJobDates(job, { shortYear: true }), job.title].filter(Boolean).join(' · ')
  }

  return (
    <Combobox
      immediate
      value={value}
      // ลบข้อความจนว่าง = กำลังจะค้นใหม่ ไม่ใช่ยกเลิกงานที่เลือก
      onChange={(id: string | null) => { if (id !== null) onChange(id) }}
      onClose={() => setQuery('')}
      disabled={disabled}
      invalid={invalid}
    >
      <div className="relative">
        <ComboboxInput
          aria-label={ariaLabel}
          autoComplete="off"
          size={1}
          className={`field truncate pr-10 ${value === '' && !query ? 'text-gray-500' : 'text-gray-900'}`}
          displayValue={display}
          placeholder={placeholder}
          onChange={(e) => setQuery(e.target.value)}
          onFocus={(e) => {
            // เลือกข้อความเดิมทั้งหมด พิมพ์ค้นทับได้ทันที
            const el = e.currentTarget
            requestAnimationFrame(() => el.select())
          }}
        />
        <ComboboxButton aria-label="เปิดรายการงาน" className="absolute inset-y-0 right-0 flex w-10 items-center justify-center text-gray-400">
          <ChevronDownIcon className="h-4 w-4" aria-hidden />
        </ComboboxButton>
        <ComboboxOptions
          anchor="bottom start"
          transition
          className="z-[200] max-h-72 w-[var(--input-width)] min-w-64 origin-top overflow-auto rounded-2xl border border-gray-200 bg-white p-1.5 text-sm shadow-xl transition duration-150 ease-out [--anchor-gap:4px] data-closed:scale-95 data-closed:opacity-0"
        >
          {extras.map((o) => (
            <ComboboxOption key={`extra-${o.value}`} value={o.value} className={`${optionCls} data-selected:font-semibold`}>
              {o.label}
            </ComboboxOption>
          ))}
          {shown.map(({ job }) => (
            <ComboboxOption key={job.id} value={job.id} className={optionCls}>
              <span className="block break-words font-semibold">{job.title}</span>
              <span className="mt-0.5 block text-xs text-gray-500">
                <span className="font-medium text-gray-700">{formatJobDates(job) || 'ยังไม่ระบุวัน'}</span>
                {showClient && job.clientName && ` · ${job.clientName}`}
              </span>
            </ComboboxOption>
          ))}
          {found.length === 0 && extras.length === 0 && (
            <p className="px-3 py-4 text-center text-gray-500">{q ? 'ไม่พบงานที่ค้นหา' : 'ยังไม่มีงาน'}</p>
          )}
          {found.length > MAX_SHOWN && (
            <p className="px-3 py-2 text-xs text-gray-500">พิมพ์ชื่องานหรือวันที่ เพื่อหางานที่เก่ากว่านี้</p>
          )}
        </ComboboxOptions>
      </div>
    </Combobox>
  )
}
