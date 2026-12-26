'use client'

import { Disclosure, DisclosureButton, DisclosurePanel } from '@headlessui/react'
import { ChevronDownIcon } from '@heroicons/react/24/outline'
import { dateRuns, formatDateRuns, formatThaiDay } from '@/lib/job-dates'
import { formatCurrency, paymentCycleLabel, paymentPayout, paymentTax } from '@/lib/utils'
import type { Payment } from '@/lib/types'

// สีบอกความหมายของสถานะ คำของฝั่งทีมงาน (อนุมัติแล้ว = รอโอน)
const STATUS: Record<string, { label: string; cls: string }> = {
  pending: { label: 'รออนุมัติ', cls: 'text-amber-700' },
  approved: { label: 'รอโอน', cls: 'text-blue-700' },
  paid: { label: 'โอนแล้ว', cls: 'text-green-700' },
  rejected: { label: 'ไม่อนุมัติ', cls: 'text-red-600' },
}

/** การเบิก 1 รายการใน LIFF: แตะเพื่อดูที่มาของยอด */
export default function PaymentItem({ payment: p, title, cycle, hideStatus }: {
  payment: Payment
  title: string
  /** รอบจ่ายของงาน (job.paymentCycle) */
  cycle?: string
  /** อยู่ในกลุ่มที่บอกสถานะไว้แล้ว */
  hideStatus?: boolean
}) {
  const status = STATUS[p.status] ?? { label: p.status, cls: 'text-gray-600' }
  const days = p.workDates?.length ? formatDateRuns(dateRuns([...p.workDates].sort()), { shortYear: true }) : ''
  const rejected = p.status === 'rejected'

  return (
    <Disclosure as="li" className="py-4">
      <DisclosureButton className="group flex w-full items-start gap-3 text-left">
        <span className="min-w-0 flex-1">
          <span className="line-clamp-2 font-semibold text-ink">{title || 'ไม่ระบุงาน'}</span>
          {days && <span className="mt-0.5 block text-sm text-gray-600">{days}</span>}
        </span>
        <span className="shrink-0 text-right">
          <span className={`block font-bold tabular-nums ${rejected ? 'text-gray-400 line-through' : 'text-ink'}`}>{formatCurrency(paymentPayout(p))}</span>
          {!hideStatus && <span className={`block text-sm font-semibold ${status.cls}`}>{status.label}</span>}
        </span>
        <ChevronDownIcon className="mt-0.5 h-5 w-5 shrink-0 text-gray-400 transition-transform group-data-open:rotate-180" />
      </DisclosureButton>

      {rejected && p.adminNotes && <p className="mt-2 text-sm text-pretty text-red-600">{p.adminNotes}</p>}

      <DisclosurePanel as="dl" className="mt-3 space-y-1.5 rounded-2xl bg-gray-50 px-4 py-3 text-sm">
        {p.position && <Line label="ตำแหน่ง">{p.position}</Line>}
        <Line label={p.queueCount && p.ratePerQueue && p.queueCount * p.ratePerQueue === p.amount ? `ค่าแรง ${p.queueCount} คิว × ${formatCurrency(p.ratePerQueue)}` : 'ค่าแรง'}>
          {formatCurrency(p.amount)}
        </Line>
        <Line label="หักภาษี 3%">−{formatCurrency(paymentTax(p).tax)}</Line>
        {!!p.expenseAmount && <Line label="ค่าใช้จ่ายคืนเต็ม">+{formatCurrency(p.expenseAmount)}</Line>}
        <Line label="ขอเบิกเมื่อ">{formatThaiDay(p.requestedAt)}</Line>
        {p.paidAt && <Line label="โอนเมื่อ">{formatThaiDay(p.paidAt)}</Line>}
        {cycle && p.status !== 'paid' && <Line label="รอบจ่าย">{paymentCycleLabel(cycle)}</Line>}
        {p.notes && <Line label="หมายเหตุ">{p.notes}</Line>}
        {p.adminNotes && !rejected && <Line label="จากแอดมิน">{p.adminNotes}</Line>}
      </DisclosurePanel>
    </Disclosure>
  )
}

function Line({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className="shrink-0 text-gray-600">{label}</dt>
      <dd className="min-w-0 text-right break-words text-ink tabular-nums">{children}</dd>
    </div>
  )
}
