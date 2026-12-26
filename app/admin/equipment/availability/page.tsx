'use client'

import { Fragment, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { CubeIcon, MagnifyingGlassIcon, PrinterIcon } from '@heroicons/react/24/outline'
import CountTabs from '@/components/ui/CountTabs'
import { Dot } from '@/components/ui/StatusDot'
import FormListbox from '@/components/ui/FormListbox'
import FormDatePicker from '@/components/ui/FormDatePicker'
import FormCheckbox from '@/components/ui/FormCheckbox'
import { Skeleton } from '@/components/ui/Skeleton'
import { getEquipmentList } from '@/lib/equipment/equipment'
import { getEquipmentPlans } from '@/lib/equipment/plans'
import { usageInRange, type RangeUsage } from '@/lib/equipment/availability'
import { CATEGORY_COLORS, EQUIPMENT_CATEGORIES, PLAN_STATUSES } from '@/lib/equipment/constants'
import { formatDate, formatDatePill } from '@/lib/utils'
import type { Equipment, EquipmentPlan } from '@/lib/types'
import { equipmentOwner, ownerCounts, ownerLabel } from '@/lib/equipment/owners'

type Ownership = '' | 'owned' | 'partner' | 'rental'

function ymd(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
function addDays(s: string, n: number): string {
  const d = new Date(s + 'T00:00:00')
  d.setDate(d.getDate() + n)
  return ymd(d)
}
function rangeLabel(start: string, end: string): string {
  return start === end ? formatDate(start) : `${formatDatePill(start)} – ${formatDate(end)}`
}

interface Row { eq: Equipment; total: number; booked: number; left: number; usage?: RangeUsage }

/**
 * ของเหลือในสต็อกตามช่วงวันที่ — หักของที่แผนอื่นจองไว้ (แผนที่ยังไม่เก็บกลับ)
 * ช่วงหลายวัน = ดูวันที่ใช้มากที่สุด เพราะแผนคนละวันไม่แย่งของกัน
 */
export default function EquipmentAvailabilityPage() {
  const today = ymd(new Date())
  const [equipment, setEquipment] = useState<Equipment[]>([])
  const [allPlans, setAllPlans] = useState<EquipmentPlan[]>([])
  const [loading, setLoading] = useState(true)
  const [start, setStart] = useState(today)
  const [end, setEnd] = useState(today)
  const [ownership, setOwnership] = useState<Ownership>('')
  const [category, setCategory] = useState('')
  const [search, setSearch] = useState('')
  const [onlyBooked, setOnlyBooked] = useState(false)
  // เจ้าของ: '*' = ทุกบริษัท · OWN_OWNER = ของบริษัทเรา · อื่นๆ = ชื่อพาร์ทเนอร์/ผู้ให้เช่า
  const [owner, setOwner] = useState('*')

  useEffect(() => {
    Promise.all([getEquipmentList(), getEquipmentPlans()])
      .then(([eq, plans]) => { setEquipment(eq); setAllPlans(plans) })
      .finally(() => setLoading(false))
  }, [])

  const setRange = (s: string, e: string) => { setStart(s); setEnd(e < s ? s : e) }

  // แผนที่กำลังจะมา — กดแล้วดูของเหลือช่วงวันงานนั้น
  const upcoming = useMemo(() => allPlans
    .filter((p) => p.date && p.status !== 'returned' && (p.endDate || p.date) >= today)
    .sort((a, b) => a.date!.localeCompare(b.date!))
    .slice(0, 8), [allPlans, today])

  const { usage, plans } = useMemo(
    () => usageInRange(allPlans, { start, end: end < start ? start : end }),
    [allPlans, start, end],
  )

  const rows: Row[] = useMemo(() => equipment
    .filter((e) => e.status !== 'retired')
    .map((eq) => {
      const u = usage.get(eq.id)
      const booked = u?.peak ?? 0
      // ส่งซ่อม = ใช้ไม่ได้ทั้งรายการ
      const left = eq.status === 'repair' ? 0 : eq.quantity - booked
      return { eq, total: eq.quantity, booked, left, usage: u }
    }), [equipment, usage])

  const keyword = search.trim().toLowerCase()
  const filtered = rows.filter(({ eq, booked }) => {
    if (ownership && (eq.ownership ?? 'owned') !== ownership) return false
    if (owner !== '*' && equipmentOwner(eq) !== owner) return false
    if (category && eq.category !== category) return false
    if (onlyBooked && booked === 0) return false
    if (!keyword) return true
    return [eq.code, eq.name, eq.brand, eq.model, eq.partnerName, eq.rentalVendor].some((v) => v?.toLowerCase().includes(keyword))
  })
  const groups = EQUIPMENT_CATEGORIES
    .map((c) => ({ ...c, rows: filtered.filter((r) => r.eq.category === c.value).sort((a, b) => a.eq.code.localeCompare(b.eq.code)) }))
    .filter((g) => g.rows.length > 0)

  const bookedCount = rows.filter((r) => r.booked > 0).length
  const outCount = rows.filter((r) => r.booked > 0 && r.left === 0).length
  const overCount = rows.filter((r) => r.left < 0).length
  const outsideItems = plans.reduce((s, p) => s + p.items.filter((i) => !i.equipmentId).length, 0)
  // เงื่อนไขที่กรองอยู่ — พิมพ์บนหัวกระดาษให้รู้ว่าเอกสารนี้ไม่ใช่รายการครบทุกชิ้น
  const filterText = [
    ownership && ({ owned: 'ของบริษัท', partner: 'พาร์ทเนอร์', rental: 'ของเช่า' } as const)[ownership],
    owner !== '*' && ownerLabel(owner),
    category && EQUIPMENT_CATEGORIES.find((c) => c.value === category)?.label,
    keyword && `ค้นหา “${search.trim()}”`,
    onlyBooked && 'เฉพาะที่ถูกจอง',
  ].filter(Boolean).join(' · ')

  return (
    <div className="space-y-6">
      <div className="mb-8 flex flex-wrap items-start justify-between gap-3 print:mb-3">
        <div>
          <h1 className="text-3xl font-bold text-gray-900 sm:text-4xl print:text-xl">ของเหลือในสต็อก <span className="hidden print:inline font-semibold">· {rangeLabel(start, end)}</span></h1>
          <p className="text-gray-500 mt-1 print:hidden">เลือกวันที่ แล้วดูว่าหลังหักของที่แผนงานจองไว้ ยังเหลืออะไรบ้าง</p>
          <p className="hidden print:block text-xs text-gray-500 mt-0.5">
            {filterText ? `กรอง: ${filterText} · ` : ''}พิมพ์เมื่อ {formatDate(today)}
          </p>
        </div>
        <button
          onClick={() => window.print()}
          disabled={loading}
          className="btn btn-line print:hidden"
        >
          <PrinterIcon className="w-4 h-4" /> พิมพ์
        </button>
      </div>

      <div className="space-y-4 print:hidden">
        <div className="flex items-end gap-3 flex-wrap">
          <div className="w-[calc(50%-0.375rem)] sm:w-44">
            <span className="field-label">ตั้งแต่วันที่</span>
            <FormDatePicker value={start} onChange={(v) => v && setRange(v, end)} />
          </div>
          <div className="w-[calc(50%-0.375rem)] sm:w-44">
            <span className="field-label">ถึงวันที่</span>
            <FormDatePicker value={end} onChange={(v) => v && setRange(start, v)} minDate={start} />
          </div>
          <div className="flex gap-1.5 flex-wrap">
            <button onClick={() => setRange(today, today)} className="btn btn-line">วันนี้</button>
            <button onClick={() => setRange(addDays(today, 1), addDays(today, 1))} className="btn btn-line">พรุ่งนี้</button>
            <button onClick={() => setRange(today, addDays(today, 6))} className="btn btn-line">7 วันข้างหน้า</button>
          </div>
        </div>
        {upcoming.length > 0 && (
          <div>
            <span className="field-label">หรือเลือกจากงานที่กำลังจะมา</span>
            <div className="-mx-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0">
              {upcoming.map((p) => {
                const s = p.date!, e = p.endDate && p.endDate >= s ? p.endDate : s
                const active = s === start && e === end
                return (
                  <button
                    key={p.id}
                    onClick={() => setRange(s, e)}
                    className={`shrink-0 rounded-lg border px-3 py-2 text-left text-sm transition-colors ${active ? 'border-ink bg-ink text-white' : 'border-gray-200 text-gray-900 hover:bg-gray-50'}`}
                  >
                    <span className="block max-w-[220px] truncate font-medium">{p.title}</span>
                    <span className={`block ${active ? 'text-white/70' : 'text-gray-500'}`}>{rangeLabel(s, e)}</span>
                  </button>
                )
              })}
            </div>
          </div>
        )}
      </div>

      {loading ? (
        <div className="space-y-3">{Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-12 w-full rounded-xl" />)}</div>
      ) : (
        <>
          <div className="flex flex-wrap gap-x-8 gap-y-2 border-t-2 border-ink pt-4 print:border-t print:pt-2">
            <Stat label="แผนงานในช่วงนี้" value={plans.length} />
            <Stat label="รายการที่ถูกจอง" value={bookedCount} />
            <Stat label="จองหมดแล้ว" value={outCount} tone={outCount > 0 ? 'amber' : undefined} />
            <Stat label="จองเกินจำนวน" value={overCount} tone={overCount > 0 ? 'red' : undefined} />
          </div>

          {plans.length > 0 ? (
            <div>
              <ul className="divide-y divide-gray-100 border-y border-gray-100">
                {plans.map((p) => {
                  const st = PLAN_STATUSES.find((s) => s.value === p.status)
                  return (
                    <li key={p.id}>
                      <Link href={`/admin/equipment/plans/edit?id=${p.id}`} className="flex flex-wrap items-center gap-x-4 gap-y-0.5 px-3 py-2.5 hover:bg-gray-50 print:py-1">
                        <span className="font-medium text-gray-900">{p.title}</span>
                        <span className="text-sm text-gray-500">{rangeLabel(p.date!, p.endDate && p.endDate >= p.date! ? p.endDate : p.date!)}</span>
                        {st && <span className="sm:ml-auto"><Dot label={st.label} dot={st.dot} /></span>}
                      </Link>
                    </li>
                  )
                })}
              </ul>
              {outsideItems > 0 && <p className="mt-2 text-sm text-gray-500">ไม่นับของนอกสต็อกในแผน {outsideItems} แถว</p>}
            </div>
          ) : (
            <p className="text-sm text-gray-500">ไม่มีแผนงานในช่วง {rangeLabel(start, end)} — ของทุกชิ้นว่าง</p>
          )}

          <div className="flex gap-3 flex-wrap items-center print:hidden">
            <CountTabs
              label="ที่มาของอุปกรณ์"
              value={ownership}
              onChange={(key) => { setOwnership(key); setOwner('*') }}
              tabs={([['', 'ทั้งหมด'], ['owned', 'ของบริษัท'], ['partner', 'พาร์ทเนอร์'], ['rental', 'ของเช่า']] as const).map(([value, label]) => ({
                value, label, count: rows.filter((r) => !value || (r.eq.ownership ?? 'owned') === value).length,
              }))}
            />
            <div className="relative flex-1 min-w-[200px]">
              <MagnifyingGlassIcon className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="ค้นหาชื่อ, รหัส, รุ่น, พาร์ทเนอร์"
                className="field pl-9 pr-3"
              />
            </div>
            <div className="w-full sm:w-60">
              {/* รายชื่อบริษัทตามแท็บที่มา (ทั้งหมด/บริษัท/พาร์ทเนอร์/เช่า) */}
              <FormListbox
                value={owner}
                onChange={setOwner}
                options={[
                  { value: '*', label: 'ทุกบริษัท' },
                  ...ownerCounts(rows.filter((r) => !ownership || (r.eq.ownership ?? 'owned') === ownership).map((r) => equipmentOwner(r.eq)))
                    .map((o) => ({ value: o.key, label: `${o.label} (${o.count})` })),
                ]}
              />
            </div>
            <div className="w-full sm:w-52">
              <FormListbox value={category} onChange={setCategory} options={[{ value: '', label: 'ทุกหมวด' }, ...EQUIPMENT_CATEGORIES]} />
            </div>
            <FormCheckbox checked={onlyBooked} onChange={setOnlyBooked} label="เฉพาะที่ถูกจอง" />
          </div>

          <div className="overflow-hidden border-t-2 border-ink print:border-0 print:overflow-visible">
            {groups.length === 0 ? (
              <div className="py-16 text-center">
                <CubeIcon className="w-10 h-10 text-gray-300 mx-auto" />
                <p className="text-gray-400 text-sm mt-3">ไม่พบอุปกรณ์ที่ตรงกับเงื่อนไข</p>
              </div>
            ) : (
              <div className="overflow-x-auto print:overflow-visible">
                <table className="w-full text-sm print:text-xs">
                  <thead>
                    <tr className="border-b border-gray-200 text-left text-sm text-gray-500 print:text-xs">
                      <th className="px-3 py-2.5 font-normal">อุปกรณ์</th>
                      <th className="px-3 py-2.5 text-right font-normal">ทั้งหมด</th>
                      <th className="px-3 py-2.5 text-right font-normal">จอง</th>
                      <th className="px-3 py-2.5 text-right font-normal">เหลือ</th>
                      <th className="w-32 px-3 py-2.5 max-md:hidden print:table-cell print:w-24" />
                      <th className="px-3 py-2.5 font-normal">แผนที่ใช้</th>
                    </tr>
                  </thead>
                  <tbody>
                    {groups.map((g) => (
                      <Fragment key={g.value}>
                        <tr>
                          <td colSpan={6} className="px-3 pb-2 pt-6 text-base font-bold text-gray-900 print:pt-3 print:text-xs">
                            <span className="inline-block mr-2 h-2.5 w-2.5 rounded-sm align-middle" style={{ background: CATEGORY_COLORS[g.value] }} />
                            {g.label} <span className="font-normal text-gray-500">{g.rows.length}</span>
                          </td>
                        </tr>
                        {g.rows.map((r) => <AvailabilityRow key={r.eq.id} row={r} multiDay={start !== end} />)}
                      </Fragment>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
          {start !== end && (
            <p className="text-sm text-gray-500">ช่วงหลายวัน: &quot;จอง&quot; คือวันที่ใช้มากที่สุดในช่วง — แผนที่อยู่คนละวันไม่แย่งของกัน</p>
          )}
        </>
      )}
    </div>
  )
}

function Stat({ label, value, tone }: { label: string; value: number; tone?: 'amber' | 'red' }) {
  const color = tone === 'red' ? 'text-red-600' : tone === 'amber' ? 'text-amber-600' : 'text-gray-900'
  return (
    <div className="flex items-baseline gap-2">
      <p className="text-sm text-gray-600">{label}</p>
      <p className={`text-lg font-bold tabular-nums ${color}`}>{value}</p>
    </div>
  )
}

function AvailabilityRow({ row, multiDay }: { row: Row; multiDay: boolean }) {
  const { eq, total, booked, left, usage } = row
  const own = eq.ownership ?? 'owned'
  const repair = eq.status === 'repair'
  const pct = total > 0 ? Math.min(100, (booked / total) * 100) : 0
  const leftColor = left < 0 ? 'text-red-600' : left === 0 ? 'text-amber-600' : 'text-green-700'
  const barColor = left < 0 ? 'bg-red-500' : left === 0 ? 'bg-amber-500' : 'bg-ink'
  return (
    <tr className="border-b border-gray-100 align-top break-inside-avoid print:border-gray-200">
      <td className="min-w-44 px-3 py-3">
        <p className="font-medium text-gray-900">
          {eq.name}
        </p>
        <p className="text-sm text-gray-500 print:text-[10px]">
          {[eq.code, own === 'partner' ? `พาร์ทเนอร์ ${eq.partnerName ?? ''}` : own === 'rental' ? `เช่าจาก ${eq.rentalVendor || 'ไม่ระบุ'}` : ''].filter(Boolean).join(' · ')}
          {repair && <span className="font-medium text-amber-700"> · ส่งซ่อม</span>}
        </p>
      </td>
      <td className="px-3 py-3 text-right tabular-nums text-gray-600">{total}</td>
      <td className="px-3 py-3 text-right tabular-nums text-gray-600">{booked || '-'}</td>
      <td className={`px-3 py-3 text-right tabular-nums font-semibold ${leftColor}`}>
        {left < 0 ? `เกิน ${-left}` : left}
      </td>
      <td className="px-3 py-4 max-md:hidden print:table-cell">
        <div className="h-1.5 rounded-full bg-gray-100 overflow-hidden">
          <div className={`h-full rounded-full ${barColor}`} style={{ width: `${pct}%` }} />
        </div>
      </td>
      <td className="min-w-48 px-3 py-3 text-sm text-gray-700 print:text-xs">
        {usage?.plans.length ? (
          <div className="space-y-0.5">
            {usage.plans.map((p) => (
              <Link key={p.id} href={`/admin/equipment/plans/edit?id=${p.id}`} className="block hover:text-brand">
                {p.title} <span className="text-gray-400">× {p.quantity}{multiDay ? ` · ${rangeLabel(p.start, p.end)}` : ''}</span>
              </Link>
            ))}
          </div>
        ) : <span className="text-gray-400">-</span>}
      </td>
    </tr>
  )
}
