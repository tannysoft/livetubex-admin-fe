'use client'

import { useMemo, useState } from 'react'
import FormDatePicker from '@/components/ui/FormDatePicker'
import QueueAmountInput, { queueTotal } from '@/components/payments/QueueAmountInput'
import WorkDatePicker from '@/components/payments/WorkDatePicker'
import { calcTax, formatCurrency, paymentTaxDecimals } from '@/lib/utils'
import { dateRuns, formatDateRuns, jobDays } from '@/lib/job-dates'
import type { Job, Payment } from '@/lib/types'

/** ค่าที่แอดมินแก้ตอนอนุมัติ — ว่าง = อนุมัติตามที่ขอ */
export type ApproveChanges = Partial<Pick<Payment, 'workDates' | 'queueCount' | 'ratePerQueue' | 'amount'>>

/**
 * คิว × ราคาตั้งต้นของใบเบิก — ยอดรวมต้องเท่า amount เสมอ
 * ยอดเคยถูกแก้ (ไม่เท่าคิว × ราคาที่ขอ) = คงจำนวนคิว คิดราคาต่อคิวจากยอดจริง · ข้อมูลเก่าไม่มีคิว = ตั้งจากจำนวนวัน
 */
export function paymentQueues(p: Payment): { queues: number; rate: number } {
  if (p.queueCount && p.ratePerQueue && Math.abs(p.queueCount * p.ratePerQueue - p.amount) < 0.01) {
    return { queues: p.queueCount, rate: p.ratePerQueue }
  }
  const days = p.workDates?.length ?? 0
  const queues = p.queueCount || (days > 1 && p.amount % days === 0 ? days : 1)
  return { queues, rate: Math.round((p.amount / queues) * 100) / 100 }
}

const datesText = (days: string[]) => formatDateRuns(dateRuns(days))

export default function ApprovePaymentForm({ payment, job, saving, onCancel, onApprove }: {
  payment: Payment
  job?: Job
  saving: boolean
  onCancel: () => void
  onApprove: (changes: ApproveChanges, adminNotes: string) => void
}) {
  const initial = useMemo(() => {
    const fromJob = job ? jobDays(job) : []
    const dates = payment.workDates?.length ? [...payment.workDates].sort() : fromJob.length === 1 ? fromJob : []
    const { queues, rate } = paymentQueues(payment)
    // คิวเท่าจำนวนวัน = ให้คิวขยับตามวันที่เลือก · ขอมาไม่เท่า (เช่น วันเดียว 2 คิว) = ล็อกตามที่ขอ
    return { fromJob, dates, queues: String(queues), rate: String(rate), auto: queues === Math.max(1, dates.length) }
  }, [payment, job])

  const [dates, setDates] = useState(initial.dates)
  const [extraDays, setExtraDays] = useState<string[]>([])
  const [queuesOverride, setQueuesOverride] = useState<string | null>(initial.auto ? null : initial.queues)
  const [rate, setRate] = useState(initial.rate)
  const [notes, setNotes] = useState('')
  const [error, setError] = useState('')

  const options = useMemo(
    () => [...new Set([...initial.fromJob, ...initial.dates, ...extraDays])].sort(),
    [initial, extraDays],
  )
  const queues = queuesOverride ?? String(Math.max(1, dates.length))
  const datesChanged = dates.join() !== initial.dates.join()
  const amountChanged = queues !== initial.queues || rate !== initial.rate
  // ไม่แตะคิว/ราคา = ใช้ยอดเดิมตรงๆ (กันเศษจากการหารราคาต่อคิว)
  const amount = amountChanged ? queueTotal(queues, rate).amount : payment.amount
  const { tax, net } = calcTax(amount, paymentTaxDecimals(payment))
  const expense = payment.expenseAmount ?? 0
  const edited = datesChanged || amountChanged

  const reset = () => {
    setDates(initial.dates)
    setExtraDays([])
    setQueuesOverride(initial.auto ? null : initial.queues)
    setRate(initial.rate)
    setError('')
  }

  const submit = () => {
    if (dates.length === 0 && initial.dates.length > 0) return setError('เลือกวันที่ทำงานอย่างน้อย 1 วัน')
    if (!(amount > 0)) return setError('กรอกจำนวนคิวและราคาต่อคิวให้มากกว่า 0')
    onApprove({
      ...(datesChanged ? { workDates: dates } : {}),
      ...(amountChanged ? { queueCount: Number(queues), ratePerQueue: Number(rate), amount } : {}),
    }, notes)
  }

  return (
    <div className="space-y-5">
      <section>
        <div className="mb-1.5 flex items-baseline justify-between gap-3">
          <p className="field-label !mb-0">วันที่ทำงาน</p>
          <span className="text-xs text-gray-500">{dates.length > 0 ? `${dates.length} วัน` : 'ยังไม่ได้เลือกวัน'}</span>
        </div>
        <WorkDatePicker days={options} value={dates} disabled={saving} onChange={(v) => { setDates(v); setError('') }} />
        <div className="mt-2">
          <FormDatePicker
            value=""
            placeholder="เพิ่มวันอื่น เช่น วันเซ็ตอัป"
            disabled={saving}
            onChange={(v) => {
              if (!v) return
              setExtraDays((prev) => [...new Set([...prev, v])])
              setDates((prev) => [...new Set([...prev, v])].sort())
              setError('')
            }}
          />
        </div>
      </section>

      <QueueAmountInput
        queues={queues}
        onQueues={(v) => { setQueuesOverride(v); setError('') }}
        rate={rate}
        onRate={(v) => { setRate(v); setError('') }}
        autoHint={queuesOverride === null && options.length > 1 ? 'จำนวนคิวขยับตามวันที่เลือก กด + / − เพื่อตั้งเอง' : undefined}
        inputCls="field [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
        labelCls="field-label"
        showTotal={false}
      />

      <div className="card p-4">
        <dl className="space-y-1.5 text-sm tabular-nums">
          <div className="flex justify-between gap-4">
            <dt className="text-gray-500">ค่าจ้าง</dt>
            <dd className="text-gray-900">
              {amount !== payment.amount && <span className="mr-2 text-gray-400 line-through">{formatCurrency(payment.amount)}</span>}
              {formatCurrency(amount)}
            </dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="text-gray-500">หักภาษี 3%</dt>
            <dd className="text-gray-900">−{formatCurrency(tax)}</dd>
          </div>
          {expense > 0 && (
            <div className="flex justify-between gap-4">
              <dt className="text-gray-500">ค่าใช้จ่ายเพิ่มเติม</dt>
              <dd className="text-gray-900">+{formatCurrency(expense)}</dd>
            </div>
          )}
        </dl>
        <div className="mt-3 flex items-end justify-between gap-4 border-t border-gray-200 pt-3">
          <span className="text-sm font-medium text-gray-900">ยอดโอน</span>
          <span className="text-2xl font-bold leading-none tabular-nums text-gray-900">{formatCurrency(net + expense)}</span>
        </div>
        {edited && (
          <div className="mt-3 flex items-start justify-between gap-3 text-xs text-gray-500">
            <p>
              ที่ขอมา {initial.dates.length > 0 ? `${datesText(initial.dates)} · ` : ''}
              {Number(initial.queues).toLocaleString('th-TH')} คิว × {formatCurrency(Number(initial.rate))}
            </p>
            <button type="button" onClick={reset} className="shrink-0 font-medium text-brand hover:underline">คืนค่าเดิม</button>
          </div>
        )}
      </div>

      <div>
        <label className="field-label" htmlFor="approve-notes">หมายเหตุถึงทีมงาน</label>
        <textarea id="approve-notes" value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} className="field" placeholder={edited ? 'เช่น เหตุผลที่ปรับคิวหรือวัน' : 'ไม่ใส่ก็ได้'} />
      </div>

      {error && <p role="alert" className="field-error">{error}</p>}
      <div className="form-actions">
        <button type="button" onClick={onCancel} className="btn btn-quiet">ยกเลิก</button>
        <button type="button" onClick={submit} disabled={saving} className="btn btn-primary">
          {saving && <span className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />}
          {edited ? 'ปรับแล้วอนุมัติ' : 'อนุมัติ'}
        </button>
      </div>
    </div>
  )
}
