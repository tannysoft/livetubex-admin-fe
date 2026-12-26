'use client'

import { useEffect, useMemo, useState } from 'react'
import { CameraIcon, CheckCircleIcon, XMarkIcon } from '@heroicons/react/24/outline'
import Modal from '@/components/ui/Modal'
import FormListbox from '@/components/ui/FormListbox'
import JobSelect from '@/components/ui/JobSelect'
import FormCheckbox from '@/components/ui/FormCheckbox'
import WorkDatePicker from '@/components/payments/WorkDatePicker'
import QueueAmountInput, { queueTotal } from '@/components/payments/QueueAmountInput'
import { createPayment } from '@/lib/firebase-utils'
import { uploadExpenseSlip } from '@/lib/firebase-storage'
import { dateRuns, formatDateRuns, jobDays } from '@/lib/job-dates'
import { formatCurrency, isClaimableJob } from '@/lib/utils'
import type { Freelancer, Job, Payment, Position } from '@/lib/types'

interface ClaimProps {
  freelancer: Freelancer
  /** uid ของ Firebase Auth: Storage rules ให้เขียนสลิปได้เฉพาะโฟลเดอร์ของ uid ตัวเอง */
  lineUserId: string
  jobs: Job[]
  payments: Payment[]
  positions: Position[]
  /** งานที่เลือกไว้ให้แล้ว (จาก ?claim=) */
  initialJobId?: string
  notice?: string
  onSubmitted: () => void
}

/** งานที่คนนี้ขอเบิกได้ตอนนี้: เปิดให้เบิกแล้ว และยังไม่มีคำขอที่ค้างหรือจ่ายแล้ว */
export function claimableJobs(jobs: Job[], payments: Payment[]): Job[] {
  const taken = new Set(payments.filter((p) => p.status !== 'rejected').map((p) => p.jobId).filter(Boolean))
  return jobs.filter((j) => isClaimableJob(j) && !taken.has(j.id))
}

/** ฟอร์มขอเบิกเงินของทีมงาน (LIFF) เปิดใหม่ทุกครั้งเริ่มจากฟอร์มเปล่า เพราะ Modal ถอดเนื้อหาออกตอนปิด */
export default function ClaimSheet({ isOpen, onClose, ...props }: ClaimProps & { isOpen: boolean; onClose: () => void }) {
  return (
    <Modal isOpen={isOpen} onClose={onClose} title="ขอเบิกเงิน" size="md">
      <ClaimForm {...props} onClose={onClose} />
    </Modal>
  )
}

function ClaimForm({ freelancer, lineUserId, jobs, payments, positions, initialJobId = '', notice, onSubmitted, onClose }: ClaimProps & { onClose: () => void }) {
  const [jobId, setJobId] = useState(initialJobId)
  const [dates, setDates] = useState<string[]>([])
  const [position, setPosition] = useState(
    positions.some((p) => p.name === freelancer.position) ? freelancer.position ?? '' : '',
  )
  // null = จำนวนคิวตามวันที่เลือก · กด +/− หรือพิมพ์เองแล้วไม่เปลี่ยนตามวันอีก
  const [queuesOverride, setQueuesOverride] = useState<string | null>(null)
  const [rate, setRate] = useState(freelancer.ratePerQueue ? String(freelancer.ratePerQueue) : '')
  const [notes, setNotes] = useState('')
  const [hasExpense, setHasExpense] = useState(false)
  const [expense, setExpense] = useState('')
  const [slip, setSlip] = useState<File | null>(null)
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [sent, setSent] = useState(false)

  const slipUrl = useMemo(() => (slip ? URL.createObjectURL(slip) : ''), [slip])
  useEffect(() => () => { if (slipUrl) URL.revokeObjectURL(slipUrl) }, [slipUrl])

  const options = claimableJobs(jobs, payments)
  const job = jobs.find((j) => j.id === jobId)
  const days = job ? jobDays(job) : []
  const workDates = days.length === 1 ? days : dates
  const queues = queuesOverride ?? String(Math.max(1, workDates.length))

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    const total = queueTotal(queues, rate)
    const expenseAmount = parseFloat(expense)
    if (!job) return setError('กรุณาเลือกงาน')
    if (days.length > 1 && dates.length === 0) return setError('กรุณาเลือกวันที่ทำงานอย่างน้อย 1 วัน')
    if (!position) return setError('กรุณาเลือกตำแหน่ง')
    if (!(total.queues > 0)) return setError('กรุณากรอกจำนวนคิว')
    if (!(total.rate > 0)) return setError('กรุณากรอกราคาต่อคิว')
    if (hasExpense && !(expenseAmount > 0)) return setError('กรุณากรอกจำนวนค่าใช้จ่ายให้ถูกต้อง')
    if (hasExpense && !slip) return setError('กรุณาแนบรูปสลิปค่าใช้จ่าย')

    setError('')
    setSubmitting(true)
    try {
      const expenseSlipPath = hasExpense && slip ? await uploadExpenseSlip(lineUserId, slip) : undefined
      await createPayment({
        freelancerId: freelancer.id,
        jobId: job.id,
        amount: total.amount,
        queueCount: total.queues,
        ratePerQueue: total.rate,
        status: 'pending',
        workDates,
        position,
        notes: notes.trim() || undefined,
        expenseAmount: hasExpense ? expenseAmount : undefined,
        expenseSlipPath,
      }, freelancer.email)
      setSent(true)
      onSubmitted()
    } catch {
      setError('ส่งคำขอไม่สำเร็จ กรุณาลองใหม่')
    } finally {
      setSubmitting(false)
    }
  }

  if (sent) {
    return (
      <div className="py-6 text-center" role="status">
        <CheckCircleIcon className="mx-auto h-16 w-16 text-green-600" />
        <p className="mt-4 text-xl font-bold text-ink">ส่งคำขอแล้ว</p>
        <p className="mt-1 text-sm text-gray-600">แอดมินจะตรวจสอบและอนุมัติโดยเร็ว</p>
        <button type="button" onClick={onClose} className="btn btn-primary mt-8 h-12 w-full">เสร็จสิ้น</button>
      </div>
    )
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-5">
      {notice && <p className="rounded-2xl bg-amber-50 px-4 py-3 text-sm text-pretty text-amber-900">{notice}</p>}

      <div>
        <p className="field-label">งาน <span className="req">*</span></p>
        <JobSelect
          value={jobId}
          onChange={(v) => { setJobId(v); setDates([]); setQueuesOverride(null) }}
          jobs={options}
          showClient={false}
          placeholder={options.length ? 'เลือกงานที่ทำ' : 'ยังไม่มีงานที่เปิดให้เบิก'}
          disabled={options.length === 0}
        />
        {options.length === 0 && <p className="field-hint">งานจะขึ้นให้เลือกเมื่อถึงวันงานและแอดมินเปิดให้เบิก</p>}
      </div>

      {days.length > 0 && (
        <div>
          <p className="field-label">วันที่ทำงาน {days.length > 1 && <span className="req">*</span>}</p>
          {days.length === 1 ? (
            <p className="font-semibold text-ink">{formatDateRuns(dateRuns(days))}</p>
          ) : (
            <WorkDatePicker days={days} value={dates} onChange={(v) => { setDates(v); setError('') }} />
          )}
        </div>
      )}

      <div>
        <p className="field-label">ตำแหน่ง <span className="req">*</span></p>
        <FormListbox
          value={position}
          onChange={setPosition}
          options={positions.map((p) => ({ value: p.name, label: p.name }))}
          placeholder="เลือกตำแหน่งที่ทำ"
        />
      </div>

      <QueueAmountInput
        queues={queues}
        onQueues={setQueuesOverride}
        rate={rate}
        onRate={setRate}
        inputCls="field"
        labelCls="field-label"
        autoHint={queuesOverride === null && workDates.length > 1 ? `คิดจากวันที่เลือก ${workDates.length} วัน กด + หรือ − ได้ถ้าวันเดียวทำหลายคิว` : undefined}
      />

      <div className="rounded-2xl border border-gray-200 p-4">
        <FormCheckbox checked={hasExpense} onChange={setHasExpense} label="มีค่าใช้จ่ายที่ออกไปก่อน" />
        {hasExpense && (
          <div className="mt-4 space-y-4">
            <div>
              <label htmlFor="claim-expense" className="field-label">จำนวนเงิน (บาท) <span className="req">*</span></label>
              <input id="claim-expense" type="number" inputMode="decimal" min="0" step="any" value={expense} onChange={(e) => setExpense(e.target.value)} className="field tabular-nums" />
              <p className="field-hint">
                {parseFloat(expense) > 0 ? `ได้คืนเต็ม ${formatCurrency(parseFloat(expense))} ไม่หักภาษี` : 'ได้คืนเต็มจำนวน ไม่หักภาษี'}
              </p>
            </div>
            {slip ? (
              <div className="relative">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={slipUrl} alt="สลิปค่าใช้จ่ายที่แนบ" className="max-h-64 w-full rounded-2xl bg-gray-100 object-contain" />
                <button type="button" onClick={() => setSlip(null)} aria-label="ลบรูปสลิป" className="absolute top-2 right-2 grid h-10 w-10 place-items-center rounded-full bg-white text-ink shadow">
                  <XMarkIcon className="h-5 w-5" />
                </button>
              </div>
            ) : (
              <label className="flex h-24 cursor-pointer items-center justify-center gap-2 rounded-2xl border border-dashed border-gray-300 text-sm font-semibold text-ink focus-within:border-brand">
                <CameraIcon className="h-6 w-6" /> ถ่ายรูปสลิป
                <input type="file" accept="image/*" capture="environment" className="sr-only" onChange={(e) => setSlip(e.target.files?.[0] ?? null)} />
              </label>
            )}
          </div>
        )}
      </div>

      <div>
        <label htmlFor="claim-notes" className="field-label">หมายเหตุ</label>
        <textarea id="claim-notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} className="field" />
      </div>

      <div className="form-actions flex-col">
        {error && <p role="alert" className="field-error w-full">{error}</p>}
        <button type="submit" disabled={submitting} className="btn btn-primary h-12 w-full">
          {submitting ? 'กำลังส่ง...' : 'ส่งคำขอเบิก'}
        </button>
      </div>
    </form>
  )
}
