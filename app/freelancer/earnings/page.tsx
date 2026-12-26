'use client'

import { useState } from 'react'
import LiffShell from '@/components/liff/LiffShell'
import { LiffError, LiffLoading } from '@/components/liff/LiffScreen'
import PaymentItem from '@/components/liff/PaymentItem'
import { useLiffFreelancer } from '@/components/liff/useLiffFreelancer'
import { earningsYears, groupByMonth, monthlyTotals, sumEarnings, toEarningsEntries } from '@/lib/earnings'
import { THAI_MONTHS, THAI_MONTHS_SHORT, formatCurrency } from '@/lib/utils'

export default function FreelancerEarningsPage() {
  const { state, error, data } = useLiffFreelancer()
  const [pickedYear, setPickedYear] = useState<number | null>(null)
  const [pickedMonth, setPickedMonth] = useState<number | null>(null)

  if (state === 'loading') return <LiffLoading />
  if (state === 'error' || !data) return <LiffError message={error} />

  const titles = new Map(data.jobs.map((j) => [j.id, j.title]))
  const entries = toEarningsEntries(data.payments, (p) => titles.get(p.jobId ?? '') ?? p.workDescription ?? 'ไม่ระบุงาน')
  const years = earningsYears(entries)
  const thisYear = new Date().getFullYear()
  // ปีนี้ยังไม่มีรายได้ → เปิดปีล่าสุดที่มี
  const year = pickedYear ?? (years.includes(thisYear) ? thisYear : years[0] ?? thisYear)
  const bars = monthlyTotals(entries, year)
  const max = Math.max(...bars.map((m) => m.payout), 1)
  const months = groupByMonth(entries, year)
  const total = sumEarnings(months)
  const shown = pickedMonth ? months.filter((m) => m.month === pickedMonth) : months

  return (
    <LiffShell title="รายได้">
      <main className="px-4 pt-3">
        {years.length > 1 && (
          <div role="group" aria-label="เลือกปี" className="flex gap-2 overflow-x-auto pb-2">
            {years.map((y) => (
              <button
                key={y}
                type="button"
                aria-pressed={y === year}
                onClick={() => { setPickedYear(y); setPickedMonth(null) }}
                className={`h-11 shrink-0 rounded-full px-5 text-sm font-semibold tabular-nums ${y === year ? 'bg-ink text-white' : 'border border-gray-200 bg-white text-gray-600'}`}
              >
                {y + 543}
              </button>
            ))}
          </div>
        )}

        <section className="mt-2 rounded-3xl border border-gray-200 bg-white p-5">
          <p className="text-sm text-gray-600">ได้รับทั้งปี {year + 543}</p>
          <p className="mt-1 text-4xl font-bold text-ink tabular-nums">{formatCurrency(total.payout)}</p>

          <div className="mt-5 grid grid-cols-12 gap-1">
            {bars.map((m, i) => {
              const on = pickedMonth === i + 1
              return (
                <button
                  key={i}
                  type="button"
                  disabled={m.count === 0}
                  aria-pressed={on}
                  aria-label={`${THAI_MONTHS[i]} ${formatCurrency(m.payout)}`}
                  onClick={() => setPickedMonth(on ? null : i + 1)}
                  className="flex flex-col items-center"
                >
                  <span className="flex h-28 w-full items-end">
                    <span
                      className={`block w-full rounded-md ${m.count === 0 ? 'bg-gray-200' : pickedMonth && !on ? 'bg-brand-tint' : 'bg-brand'}`}
                      style={{ height: m.count === 0 ? 3 : `${Math.max(6, (m.payout / max) * 100)}%` }}
                    />
                  </span>
                  <span className={`mt-1.5 text-[10px] whitespace-nowrap ${on ? 'font-bold text-ink' : 'text-gray-600'}`}>{THAI_MONTHS_SHORT[i]}</span>
                </button>
              )
            })}
          </div>

          <dl className="mt-5 space-y-1.5 border-t border-gray-200 pt-4 text-sm">
            <div className="flex justify-between"><dt className="text-gray-600">ค่าแรง</dt><dd className="font-semibold text-ink tabular-nums">{formatCurrency(total.gross)}</dd></div>
            <div className="flex justify-between"><dt className="text-gray-600">หักภาษี 3%</dt><dd className="font-semibold text-ink tabular-nums">−{formatCurrency(total.tax)}</dd></div>
            {total.expense > 0 && <div className="flex justify-between"><dt className="text-gray-600">ค่าใช้จ่ายคืนเต็ม</dt><dd className="font-semibold text-ink tabular-nums">+{formatCurrency(total.expense)}</dd></div>}
          </dl>
        </section>

        {months.length === 0 && (
          <p className="mt-6 rounded-3xl border border-dashed border-gray-300 px-5 py-10 text-center text-sm text-gray-600">ยังไม่มีรายได้ที่โอนแล้วในปี {year + 543}</p>
        )}

        {pickedMonth && (
          <button type="button" onClick={() => setPickedMonth(null)} className="mt-6 py-2 text-sm font-semibold text-brand">ดูทุกเดือน</button>
        )}

        {shown.map((m) => (
          <section key={m.key} className="mt-6">
            <div className="flex items-baseline justify-between gap-3">
              <h2 className="text-lg font-bold text-ink">{THAI_MONTHS[m.month - 1]}</h2>
              <p className="font-bold text-ink tabular-nums">{formatCurrency(m.payout)}</p>
            </div>
            <ul className="mt-2 divide-y divide-gray-200 rounded-3xl border border-gray-200 bg-white px-5">
              {m.entries.map((e) => <PaymentItem key={e.payment.id} payment={e.payment} title={e.jobTitle} hideStatus />)}
            </ul>
          </section>
        ))}

        {months.length > 0 && <p className="mt-6 text-center text-sm text-gray-600">นับตามวันที่โอนเงินจริง</p>}
      </main>
    </LiffShell>
  )
}
