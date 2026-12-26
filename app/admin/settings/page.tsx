'use client'

import { useEffect, useState } from 'react'
import { RadioGroup } from '@headlessui/react'
import FormListbox from '@/components/ui/FormListbox'
import { getAppSettings, initAppSettings } from '@/lib/firebase-utils'
import type { BillingCycle } from '@/lib/types'
import FormSection from '@/components/ui/FormSection'
import { RadioCard, SaveBar, SettingsFrame, SettingsHeader, SettingsSkeleton, type SaveResult } from '@/components/admin/settings/SettingsUI'
import { useBrand } from '@/components/BrandProvider'

const MONTH_LABELS = [
  'มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน',
  'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม',
  'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม',
]

function thaiYear(y: number) { return y + 543 }

/** วันสุดท้ายของเดือน: new Date(year, month, 0) = วันสุดท้ายของ month-1 */
function lastDayOfMonth(year: number, month: number) {
  return new Date(year, month, 0).getDate()
}

function buildPeriodLabel(month: number, year: number, cycle: BillingCycle) {
  const prefix = cycle === 'mid' ? 'กลางเดือน' : 'สิ้นเดือน'
  return `${prefix}${MONTH_LABELS[month - 1]} ${thaiYear(year)}`
}

export default function SettingsPage() {
  const brand = useBrand()
  const now = new Date()
  const currentYear = now.getFullYear()

  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [month, setMonth] = useState(now.getMonth() + 1)
  const [year, setYear]   = useState(currentYear)
  const [billingCycle, setBillingCycle] = useState<BillingCycle>('end')
  const [saved, setSaved] = useState<{ month: number; year: number; cycle: BillingCycle } | null>(null)
  const [toast, setToast] = useState<SaveResult>(null)

  useEffect(() => {
    async function load() {
      try {
        const settings = await getAppSettings()
        if (settings) {
          setMonth(settings.reportPeriodMonth)
          setYear(settings.reportPeriodYear)
          setBillingCycle(settings.billingCycle ?? 'end')
          setSaved({
            month: settings.reportPeriodMonth,
            year: settings.reportPeriodYear,
            cycle: settings.billingCycle ?? 'end',
          })
        }
      } finally {
        setLoading(false)
      }
    }
    load()
  }, [])

  const handleSave = async () => {
    setSaving(true)
    setToast(null)
    try {
      await initAppSettings({ reportPeriodMonth: month, reportPeriodYear: year, billingCycle })
      setSaved({ month, year, cycle: billingCycle })
      setToast({ type: 'ok', message: 'บันทึกแล้ว' })
    } catch {
      setToast({ type: 'fail', message: 'บันทึกไม่สำเร็จ กรุณาลองใหม่' })
    } finally {
      setSaving(false)
    }
  }

  const isDirty = month !== saved?.month || year !== saved?.year || billingCycle !== saved?.cycle

  const monthOptions = MONTH_LABELS.map((label, i) => ({ value: String(i + 1), label }))
  const yearOptions  = Array.from({ length: 3 }, (_, i) => {
    const y = currentYear - 2 + i
    return { value: String(y), label: String(thaiYear(y)) }
  })

  const previewPeriod = buildPeriodLabel(month, year, billingCycle)
  const savedPeriod   = saved ? buildPeriodLabel(saved.month, saved.year, saved.cycle) : null

  // วันที่จ่ายจริงตาม month/year ที่เลือกอยู่ (แสดงในปุ่ม)
  const midDay = 15
  const endDay = lastDayOfMonth(year, month)

  const reset = () => {
    if (!saved) return
    setMonth(saved.month)
    setYear(saved.year)
    setBillingCycle(saved.cycle)
    setToast(null)
  }

  return (
    <SettingsFrame className="space-y-8">
      <SettingsHeader title="ตั้งค่าระบบ" hint="รอบการจ่ายเงินที่แสดงในอีเมลสรุปรายได้ของทีมงาน" />

      {loading ? <SettingsSkeleton rows={2} /> : (
        <div>
          <FormSection
            title="รอบการจ่ายเงิน"
            hint={savedPeriod ? <>ตอนนี้ใช้ <span className="font-semibold text-gray-900">{savedPeriod}</span></> : 'ยังไม่เคยตั้งรอบ'}
          >
            <div>
              <label className="field-label">เดือน</label>
              <FormListbox value={String(month)} onChange={(v) => setMonth(Number(v))} options={monthOptions} />
            </div>
            <div>
              <label className="field-label">ปี</label>
              <FormListbox value={String(year)} onChange={(v) => setYear(Number(v))} options={yearOptions} />
            </div>
            <div className="sm:col-span-2">
              <p className="field-label">จ่ายช่วงไหนของเดือน</p>
              <RadioGroup
                value={billingCycle}
                onChange={(v: BillingCycle) => setBillingCycle(v)}
                aria-label="ช่วงที่จ่าย"
                className="grid grid-cols-1 gap-3 sm:grid-cols-2"
              >
                {([
                  { value: 'mid', label: 'กลางเดือน', day: midDay },
                  { value: 'end', label: 'สิ้นเดือน', day: endDay },
                ] as const).map((opt) => (
                  <RadioCard key={opt.value} value={opt.value} title={opt.label} detail={`วันที่ ${opt.day} ${MONTH_LABELS[month - 1]}`} />
                ))}
              </RadioGroup>
            </div>
          </FormSection>

          <FormSection title="ตัวอย่างอีเมล" hint="หัวเรื่องที่ทีมงานเห็นในกล่องจดหมาย">
            <div className="flex items-start gap-4 rounded-2xl bg-white p-5 ring-1 ring-gray-200 sm:col-span-2">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-brand text-lg font-bold text-white">
                {brand.appName.slice(0, 1)}
              </span>
              <div className="min-w-0">
                <p className="text-sm text-gray-500">{brand.appName}</p>
                <p className="mt-0.5 font-semibold text-gray-900">
                  สรุปรายได้ของคุณประจำ<span className="text-brand">{previewPeriod}</span>
                </p>
              </div>
            </div>
          </FormSection>

          <SaveBar dirty={isDirty} saving={saving} result={toast} onSave={handleSave} onReset={saved ? reset : undefined} fresh={!saved} />
        </div>
      )}
    </SettingsFrame>
  )
}
