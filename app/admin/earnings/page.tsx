'use client'

import { useEffect, useMemo, useState } from 'react'
import { ArrowDownTrayIcon, ChevronDownIcon, MagnifyingGlassIcon, XMarkIcon } from '@heroicons/react/24/outline'
import FreelancerAvatar from '@/components/admin/FreelancerAvatar'
import FormListbox from '@/components/ui/FormListbox'
import { Skeleton } from '@/components/ui/Skeleton'
import { dateRuns, formatDateRuns, formatThaiDay } from '@/lib/job-dates'
import { getPayments, getFreelancers, getJobs } from '@/lib/firebase-utils'
import type { Freelancer, Job, Payment } from '@/lib/types'
import {
  basisAmount,
  earningsYears,
  groupByMonth,
  monthlyTotals,
  sumEarnings,
  toEarningsEntries,
  EARNINGS_BASIS_HINTS,
  EARNINGS_BASIS_LABELS,
  EMPTY_TOTALS,
  type EarningsBasis,
  type EarningsEntry,
  type EarningsTotals,
} from '@/lib/earnings'
import {
  formatCurrency,
  THAI_MONTHS,
  THAI_MONTHS_SHORT,
  thaiMonthYearLabel,
  thaiYear,
} from '@/lib/utils'

const BASIS_OPTIONS: EarningsBasis[] = ['gross', 'net', 'payout']

interface FreelancerRow {
  freelancer: Freelancer
  entries: EarningsEntry[]
  months: EarningsTotals[]   // index 0 = ม.ค.
  total: EarningsTotals
}

const whole = (n: number) => new Intl.NumberFormat('th-TH').format(Math.round(n))

/** สีเข้มตามสัดส่วนของเดือนที่มากที่สุด — เห็นเดือนที่งานแน่นโดยไม่ต้องอ่านตัวเลข */
const heat = (ratio: number) => ({
  backgroundColor: `color-mix(in srgb, var(--brand) ${Math.round(10 + ratio * ratio * 80)}%, white)`,
  color: ratio > 0.75 ? '#fff' : undefined,
})

export default function AdminEarningsPage() {
  const [payments, setPayments] = useState<Payment[]>([])
  const [freelancers, setFreelancers] = useState<Freelancer[]>([])
  const [jobs, setJobs] = useState<Job[]>([])
  const [loading, setLoading] = useState(true)

  const [year, setYear] = useState(new Date().getFullYear())
  const [basis, setBasis] = useState<EarningsBasis>('gross')
  const [search, setSearch] = useState('')
  const [month, setMonth] = useState<number | null>(null)   // 0 = ม.ค. · null = ทั้งปี
  const [expanded, setExpanded] = useState<Set<string>>(new Set())

  useEffect(() => {
    async function load() {
      setLoading(true)
      try {
        const [p, f, j] = await Promise.all([getPayments(), getFreelancers(), getJobs()])
        setPayments(p)
        setFreelancers(f)
        setJobs(j)
      } finally {
        setLoading(false)
      }
    }
    load()
  }, [])

  const jobsMap = useMemo(() => new Map(jobs.map((j) => [j.id, j])), [jobs])

  const allEntries = useMemo(
    () => toEarningsEntries(payments, (p) => (p.jobId ? jobsMap.get(p.jobId)?.title : undefined) ?? p.workDescription ?? 'ไม่ระบุงาน'),
    [payments, jobsMap],
  )

  const availableYears = useMemo(() => earningsYears(allEntries), [allEntries])

  // ถ้าปีปัจจุบันยังไม่มีข้อมูล ให้เด้งไปปีล่าสุดที่มี
  useEffect(() => {
    if (availableYears.length === 0) return
    if (!availableYears.includes(year)) setYear(availableYears[0])
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [availableYears])

  const rows = useMemo((): FreelancerRow[] => {
    const byFreelancer = new Map<string, EarningsEntry[]>()
    for (const e of allEntries) {
      if (e.year !== year) continue
      const list = byFreelancer.get(e.payment.freelancerId) ?? []
      list.push(e)
      byFreelancer.set(e.payment.freelancerId, list)
    }

    const result: FreelancerRow[] = []
    for (const [fid, entries] of byFreelancer) {
      const freelancer = freelancers.find((f) => f.id === fid)
      if (!freelancer) continue   // freelancer ถูกลบ — ข้าม (ยังนับใน "รวมทุกคน" ด้านล่างไม่ได้เช่นกัน)
      result.push({
        freelancer,
        entries,
        months: monthlyTotals(entries, year),
        total: sumEarnings(entries),
      })
    }
    return result.sort((a, b) => basisAmount(b.total, basis) - basisAmount(a.total, basis))
  }, [allEntries, freelancers, year, basis])

  const visibleRows = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return rows
    return rows.filter((r) => `${r.freelancer.name} ${r.freelancer.nickname ?? ''}`.toLowerCase().includes(q))
  }, [rows, search])

  // แถวรวมท้ายตาราง — รวมจากแถวที่แสดงอยู่ (สอดคล้องกับที่ตาเห็น)
  const footerMonths = useMemo(() => {
    const buckets: EarningsTotals[] = Array.from({ length: 12 }, () => ({ ...EMPTY_TOTALS }))
    for (const row of visibleRows) {
      row.months.forEach((m, i) => {
        buckets[i] = sumEarnings([buckets[i], m])
      })
    }
    return buckets
  }, [visibleRows])

  const footerTotal = useMemo(() => sumEarnings(visibleRows.map((r) => r.total)), [visibleRows])

  const toggleRow = (id: string) => {
    setExpanded((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const handleExportCsv = () => {
    const header = ['Freelancer', ...THAI_MONTHS_SHORT, 'รวมทั้งปี', 'จำนวนรายการ']
    const lines = [header.join(',')]
    for (const row of visibleRows) {
      lines.push([
        `"${row.freelancer.name.replace(/"/g, '""')}"`,
        ...row.months.map((m) => Math.round(basisAmount(m, basis))),
        Math.round(basisAmount(row.total, basis)),
        row.total.count,
      ].join(','))
    }
    lines.push([
      '"รวมทุกคน"',
      ...footerMonths.map((m) => Math.round(basisAmount(m, basis))),
      Math.round(basisAmount(footerTotal, basis)),
      footerTotal.count,
    ].join(','))

    // UTF-8 BOM เพื่อให้ Excel เปิดภาษาไทยไม่เพี้ยน
    const blob = new Blob(['﻿' + lines.join('\n')], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `freelancer-earnings-${thaiYear(year)}-${basis}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  const yearOptions = (availableYears.length > 0 ? availableYears : [year]).map((y) => ({
    value: String(y),
    label: `ปี ${thaiYear(y)}`,
  }))

  // เลือกเดือนแล้ว = เหลือเฉพาะคนที่ได้เงินเดือนนั้น เรียงตามยอดของเดือน (CSV ยังออกทั้งปีเสมอ)
  const shownOf = (r: FreelancerRow) => (month === null ? r.total : r.months[month])
  const listRows = month === null
    ? visibleRows
    : visibleRows
        .filter((r) => r.months[month].count > 0)
        .sort((a, b) => basisAmount(b.months[month], basis) - basisAmount(a.months[month], basis))

  const shownTotal = month === null ? footerTotal : footerMonths[month]
  const periodLabel = month === null ? `ปี ${thaiYear(year)}` : `${THAI_MONTHS[month]} ${thaiYear(year)}`
  const chartMax = Math.max(1, ...footerMonths.map((m) => basisAmount(m, basis)))
  const cellMax = Math.max(1, ...visibleRows.flatMap((r) => r.months.map((m) => basisAmount(m, basis))))

  const rowGrid = 'grid grid-cols-[minmax(0,1fr)_auto_1.25rem] items-center gap-x-4 xl:grid-cols-[minmax(11rem,1fr)_minmax(0,41rem)_7.5rem_1.25rem]'

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="text-3xl font-bold text-ink sm:text-4xl">รายได้รายเดือน</h1>
        <div className="flex items-center gap-2">
          <div className="w-32">
            <FormListbox value={String(year)} onChange={(v) => { setYear(Number(v)); setMonth(null) }} options={yearOptions} />
          </div>
          <button type="button" onClick={handleExportCsv} disabled={visibleRows.length === 0} className="btn btn-line">
            <ArrowDownTrayIcon className="h-4 w-4" />
            CSV
          </button>
        </div>
      </div>

      {/* ยอดรวม + กราฟ 12 เดือน */}
      <section className="rounded-3xl border border-gray-200 bg-white p-5 sm:p-8">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0">
            <p className="text-base text-gray-500">{EARNINGS_BASIS_LABELS[basis]} {periodLabel}</p>
            {loading ? (
              <Skeleton className="mt-2 h-12 w-56 rounded-xl" />
            ) : (
              <p className="mt-1 text-4xl font-bold tracking-tight text-ink tabular-nums sm:text-5xl">{formatCurrency(basisAmount(shownTotal, basis))}</p>
            )}
            <p className="mt-2 text-sm text-gray-500">
              {listRows.length} คน · {shownTotal.count} รายการ · นับตามวันที่โอนเงิน
            </p>
          </div>

          <div className="lg:text-right">
            <div role="group" aria-label="ดูยอดแบบไหน" className="grid grid-cols-3 gap-1 rounded-xl bg-gray-100 p-1 lg:inline-grid">
              {BASIS_OPTIONS.map((b) => (
                <button
                  key={b}
                  type="button"
                  aria-pressed={basis === b}
                  onClick={() => setBasis(b)}
                  className={`min-h-10 rounded-lg px-3 text-sm font-semibold leading-tight transition-colors ${basis === b ? 'bg-white text-ink shadow-sm' : 'text-gray-500 hover:text-ink'}`}
                >
                  {EARNINGS_BASIS_LABELS[b]}
                </button>
              ))}
            </div>
            <p className="mt-2 text-sm text-gray-500">{EARNINGS_BASIS_HINTS[basis]}</p>
          </div>
        </div>

        <div className="mt-8 grid grid-cols-12" role="group" aria-label="เลือกเดือน">
          {footerMonths.map((m, i) => {
            const value = basisAmount(m, basis)
            const active = month === i
            return (
              <button
                key={i}
                type="button"
                aria-pressed={active}
                aria-label={`${THAI_MONTHS[i]} ${formatCurrency(value)}`}
                disabled={loading || m.count === 0}
                onClick={() => setMonth(active ? null : i)}
                className="group flex min-w-0 flex-col items-center disabled:cursor-default"
              >
                <span className="flex h-40 w-full flex-col items-center justify-end px-0.5 sm:h-48 sm:px-2">
                  {value > 0 && (
                    <span className={`mb-1.5 hidden text-xs tabular-nums lg:block ${active ? 'font-bold text-ink' : 'text-gray-500'}`}>{whole(value)}</span>
                  )}
                  <span
                    style={{ height: loading ? '40%' : value > 0 ? `${Math.max(3, (value / chartMax) * 84)}%` : '4px' }}
                    className={`w-full max-w-14 rounded-t-lg transition-[height,background-color] duration-300 ${
                      loading ? 'skeleton' : value === 0 ? 'bg-gray-100' : month === null || active ? 'bg-brand group-hover:bg-brand-dark' : 'bg-brand-tint group-hover:bg-brand/50'
                    }`}
                  />
                </span>
                <span className="h-px w-full bg-gray-200" />
                <span className={`mt-2 text-[0.6875rem] sm:text-sm ${active ? 'font-bold text-ink' : m.count ? 'text-gray-600' : 'text-gray-300'}`}>{THAI_MONTHS_SHORT[i]}</span>
              </button>
            )
          })}
        </div>

        <dl className="mt-6 grid grid-cols-2 gap-x-6 gap-y-4 border-t border-gray-200 pt-5 sm:grid-cols-4">
          {([
            ['ค่าจ้าง', shownTotal.gross, ''],
            ['หักภาษี 3%', shownTotal.tax, '−'],
            ['ค่าใช้จ่ายที่เบิกคืน', shownTotal.expense, '+'],
            ['โอนจริง', shownTotal.payout, '='],
          ] as const).map(([label, value, sign]) => (
            <div key={label}>
              <dt className="text-sm text-gray-500">{label}</dt>
              <dd className="mt-0.5 text-lg font-bold text-ink tabular-nums sm:text-xl">
                {sign && <span className="mr-1 font-normal text-gray-400">{sign}</span>}
                {formatCurrency(value)}
              </dd>
            </div>
          ))}
        </dl>
      </section>

      {/* รายคน */}
      <section>
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="text-2xl font-bold text-ink">รายคน</h2>
            {month !== null && (
              <button type="button" onClick={() => setMonth(null)} className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-ink px-3.5 text-sm font-semibold text-white">
                {periodLabel}
                <XMarkIcon className="h-4 w-4" aria-label="กลับไปดูทั้งปี" />
              </button>
            )}
          </div>
          <div className="relative sm:w-72">
            <MagnifyingGlassIcon className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-gray-400" />
            <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="ชื่อหรือชื่อเล่น" aria-label="ค้นหาชื่อ" className="field pl-11!" />
          </div>
        </div>

        {loading ? (
          <div className="space-y-3">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-20 rounded-2xl" />)}</div>
        ) : listRows.length === 0 ? (
          <p className="rounded-3xl border border-dashed border-gray-300 px-6 py-14 text-center text-gray-500">
            {search.trim() ? `ไม่พบชื่อที่ตรงกับ “${search.trim()}”` : 'ยังไม่มีการโอนเงินในช่วงนี้'}
          </p>
        ) : (
          <div className="overflow-hidden rounded-3xl border border-gray-200 bg-white">
            <div className={`${rowGrid} hidden border-b border-gray-200 px-5 py-3 text-sm text-gray-500 xl:grid`}>
              <span>ชื่อ</span>
              <span className="grid grid-cols-12 gap-1 text-center text-xs">
                {THAI_MONTHS_SHORT.map((m, i) => <span key={m} className={month === i ? 'font-bold text-ink' : ''}>{m}</span>)}
              </span>
              <span className="text-right">{month === null ? 'รวมทั้งปี' : THAI_MONTHS[month]}</span>
            </div>
            <ul className="divide-y divide-gray-200">
              {listRows.map((row) => {
                const f = row.freelancer
                const open = expanded.has(f.id)
                const months = groupByMonth(row.entries, year).filter((g) => month === null || g.month === month + 1)
                return (
                  <li key={f.id}>
                    <button type="button" aria-expanded={open} onClick={() => toggleRow(f.id)} className={`${rowGrid} w-full px-4 py-4 text-left transition-colors hover:bg-gray-50 sm:px-5`}>
                      <span className="flex min-w-0 items-center gap-3">
                        <FreelancerAvatar freelancer={f} className="h-11 w-11 rounded-full text-base" />
                        <span className="min-w-0">
                          <span className="block truncate text-base font-bold text-ink">{f.nickname || f.name}</span>
                          {f.nickname && <span className="block truncate text-sm text-gray-500">{f.name}</span>}
                        </span>
                      </span>

                      <span className="hidden grid-cols-12 gap-1 xl:grid">
                        {row.months.map((m, i) => {
                          const value = basisAmount(m, basis)
                          return (
                            <span
                              key={i}
                              style={value > 0 ? heat(value / cellMax) : undefined}
                              className={`flex h-9 items-center justify-center rounded-lg text-[0.6875rem] font-semibold tabular-nums ${value > 0 ? '' : 'bg-gray-50'} ${month !== null && month !== i ? 'opacity-30' : ''}`}
                            >
                              {value > 0 ? whole(value) : ''}
                            </span>
                          )
                        })}
                      </span>

                      <span className="text-right">
                        <span className="block text-lg font-bold text-ink tabular-nums">{formatCurrency(basisAmount(shownOf(row), basis))}</span>
                        <span className="block text-sm text-gray-500">{shownOf(row).count} รายการ</span>
                      </span>
                      <ChevronDownIcon className={`h-5 w-5 text-gray-400 transition-transform ${open ? 'rotate-180' : ''}`} />

                      {/* จอเล็ก: แท่งย่อ 12 เดือนแทนตารางตัวเลข */}
                      <span aria-hidden className="col-span-full mt-3 grid h-8 grid-cols-12 items-end gap-1 xl:hidden">
                        {row.months.map((m, i) => {
                          const value = basisAmount(m, basis)
                          return <span key={i} style={{ height: value > 0 ? `${Math.max(12, (value / cellMax) * 100)}%` : '3px' }} className={`rounded-sm ${value > 0 ? 'bg-brand' : 'bg-gray-200'} ${month !== null && month !== i ? 'opacity-25' : ''}`} />
                        })}
                      </span>
                    </button>

                    {open && (
                      <div className="space-y-6 border-t border-gray-200 bg-gray-50 px-4 py-5 sm:px-5 xl:pl-19">
                        {months.map((g) => (
                          <div key={g.key}>
                            <div className="flex items-baseline justify-between gap-4 pb-2">
                              <h3 className="font-bold text-ink">{thaiMonthYearLabel(g.year, g.month)}</h3>
                              <p className="font-bold text-ink tabular-nums">{formatCurrency(basisAmount(g, basis))}</p>
                            </div>
                            <ul className="divide-y divide-gray-200 border-t border-gray-300">
                              {g.entries.map((e) => (
                                <li key={e.payment.id} className="grid gap-x-6 gap-y-1 py-3 sm:grid-cols-[minmax(0,1fr)_auto]">
                                  <div className="min-w-0">
                                    <p className="font-semibold text-ink">{e.jobTitle}</p>
                                    <p className="text-sm text-gray-500">
                                      {[
                                        e.payment.position,
                                        e.payment.workDates?.length ? formatDateRuns(dateRuns([...e.payment.workDates].sort()), { shortYear: true }) : '',
                                        e.payment.paidAt ? `โอน ${formatThaiDay(e.payment.paidAt)}` : '',
                                      ].filter(Boolean).join(' · ')}
                                    </p>
                                  </div>
                                  <div className="sm:text-right">
                                    <p className="font-semibold text-ink tabular-nums">{formatCurrency(basisAmount(e, basis))}</p>
                                    <p className="text-sm text-gray-500 tabular-nums">
                                      ค่าจ้าง {formatCurrency(e.gross)} · ภาษี {formatCurrency(e.tax)}
                                      {e.expense > 0 && ` · ค่าใช้จ่าย ${formatCurrency(e.expense)}`}
                                    </p>
                                  </div>
                                </li>
                              ))}
                            </ul>
                          </div>
                        ))}
                      </div>
                    )}
                  </li>
                )
              })}
            </ul>
          </div>
        )}
      </section>
    </div>
  )
}
