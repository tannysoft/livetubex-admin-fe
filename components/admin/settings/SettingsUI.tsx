'use client'

/** ชิ้นส่วนที่หน้าตั้งค่าทุกหน้าใช้ร่วมกัน — หัวหน้า, ข้อความกำกับ, การ์ดตัวเลือก, แถบบันทึก */

import { useEffect, type ReactNode } from 'react'
import { Radio } from '@headlessui/react'
import { CheckIcon } from '@heroicons/react/24/solid'

/** กรอบของหน้าตั้งค่าทุกหน้า — กว้างเท่ากันหมด (64rem = ชื่อหมวด 15 + ช่องว่าง 3 + ช่องกรอก 46) */
export function SettingsFrame({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`max-w-5xl ${className}`}>{children}</div>
}

export function SettingsHeader({ title, hint, action }: { title: string; hint?: ReactNode; action?: ReactNode }) {
  return (
    <header className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <h1 className="text-3xl font-bold text-gray-900 sm:text-4xl">{title}</h1>
        {hint && <p className="mt-1 max-w-2xl text-gray-500">{hint}</p>}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </header>
  )
}

const NOTE_TONE = {
  neutral: 'bg-gray-50 text-gray-600',
  warn: 'bg-amber-50 text-amber-900',
  danger: 'bg-red-50 text-red-700',
}

/** ข้อความกำกับสั้นๆ ใต้ช่องกรอก — warn = ต้องระวัง, danger = ผิดพลาด */
export function Note({ tone = 'neutral', children }: { tone?: keyof typeof NOTE_TONE; children: ReactNode }) {
  return <div className={`rounded-xl px-4 py-3 text-sm leading-relaxed ${NOTE_TONE[tone]}`}>{children}</div>
}

/** ตัวเลือก 1 ใบใน RadioGroup ของ HeadlessUI */
export function RadioCard({ value, title, detail, children }: {
  value: string
  title: ReactNode
  detail?: ReactNode
  children?: ReactNode
}) {
  return (
    <Radio
      value={value}
      className="group relative flex min-w-0 cursor-pointer gap-3 rounded-2xl bg-white p-4 ring-1 ring-gray-200 transition-shadow hover:ring-gray-400 focus:outline-none data-[checked]:ring-2 data-[checked]:ring-brand data-[focus]:ring-2 data-[focus]:ring-brand"
    >
      <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full ring-1 ring-gray-300 group-data-[checked]:bg-brand group-data-[checked]:ring-brand">
        <CheckIcon className="hidden h-3 w-3 text-white group-data-[checked]:block" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold text-gray-900">{title}</span>
        {detail && <span className="mt-0.5 block text-sm text-gray-500">{detail}</span>}
        {children}
      </span>
    </Radio>
  )
}

export type SaveResult = { type: 'ok' | 'fail'; message: string } | null

/**
 * แถบบันทึกท้ายหน้า ติดขอบล่างของจอ — บอกเสมอว่ามีอะไรค้างอยู่ไหม
 * dirty = มีการแก้ที่ยังไม่บันทึก · result = ผลครั้งล่าสุด (สำเร็จหายไปเองเมื่อแก้ต่อ)
 */
export function SaveBar({ dirty, saving, result, onSave, onReset, blocked, fresh }: {
  dirty: boolean
  saving?: boolean
  result?: SaveResult
  onSave: () => void
  onReset?: () => void
  /** เหตุผลที่ยังบันทึกไม่ได้ เช่น ช่องบังคับว่าง */
  blocked?: string
  /** ยังไม่เคยบันทึกและยังไม่ได้แตะอะไร = บันทึกได้ แต่ไม่ต้องเตือนตอนออก */
  fresh?: boolean
}) {
  // ปิดแท็บทั้งที่ยังไม่บันทึก → ให้เบราว์เซอร์ถามก่อน
  useEffect(() => {
    if (!dirty || fresh) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty, fresh])

  const failed = result?.type === 'fail'
  const status = failed ? result.message
    : dirty ? (blocked ?? (fresh ? 'ยังไม่เคยบันทึก' : 'มีการแก้ไขที่ยังไม่บันทึก'))
      : (result?.message ?? 'บันทึกครบแล้ว')

  return (
    <div className={`form-actions ${dirty && !fresh ? 'max-lg:sticky max-lg:bottom-[calc(4rem+env(safe-area-inset-bottom))] max-lg:z-10' : ''}`}>
      <div className="flex w-full flex-wrap items-center justify-end gap-3">
      <p
        role={failed ? 'alert' : 'status'}
        className={`mr-auto flex min-w-0 items-center gap-2 text-sm max-sm:w-full ${failed ? 'text-red-600' : dirty ? 'font-medium text-gray-900' : 'text-gray-500'}`}
      >
        {!failed && !dirty
          ? <CheckIcon className="h-4 w-4 shrink-0 text-green-600" />
          : <span className={`h-2 w-2 shrink-0 rounded-full ${failed ? 'bg-red-500' : 'bg-amber-500'}`} />}
        {status}
      </p>
      {onReset && dirty && (
        <button type="button" onClick={onReset} disabled={saving} className="btn btn-quiet">ยกเลิกการแก้ไข</button>
      )}
      <button type="button" onClick={onSave} disabled={saving || !dirty || !!blocked} className="btn btn-primary min-w-28">
        {saving && <span className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />}
        บันทึก
      </button>
      </div>
    </div>
  )
}

/** โครงเทาๆ ระหว่างโหลด ใช้แทนฟอร์มทั้งหน้า */
export function SettingsSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div className="space-y-10" aria-busy="true">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="grid gap-6 lg:grid-cols-[15rem_minmax(0,46rem)] lg:gap-12">
          <div className="skeleton h-6 w-36 rounded-lg" />
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="skeleton h-12 rounded-xl" />
            <div className="skeleton h-12 rounded-xl" />
            <div className="skeleton h-12 rounded-xl sm:col-span-2" />
          </div>
        </div>
      ))}
    </div>
  )
}
