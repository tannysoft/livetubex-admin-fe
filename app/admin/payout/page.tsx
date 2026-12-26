'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { CheckCircleIcon, PhotoIcon, XMarkIcon } from '@heroicons/react/24/outline'
import Modal from '@/components/ui/Modal'
import { getOpenPayments, getJobsByIds, getFreelancers, markPaymentPaid, sendPayoutNotification } from '@/lib/firebase-utils'
import { syncExpenseFromPayment } from '@/lib/accounting/payment-expense-bridge'
import { uploadPayoutSlip } from '@/lib/firebase-storage'
import type { Freelancer, Job, Payment } from '@/lib/types'
import { PAYMENT_TAX_DECIMALS, paymentTax, paymentPayout, formatCurrency } from '@/lib/utils'
import { SkeletonCard } from '@/components/ui/Skeleton'
import FormCheckbox from '@/components/ui/FormCheckbox'
import LoadFailed from '@/components/ui/LoadFailed'
import CopyButton from '@/components/ui/CopyButton'
import BankMark from '@/components/admin/BankMark'
import FreelancerAvatar from '@/components/admin/FreelancerAvatar'
import { bankInfo } from '@/lib/banks'
import { dateRuns, formatDateRuns } from '@/lib/job-dates'

interface FreelancerGroup {
  freelancer: Freelancer
  payments: Payment[]
  totalNet: number
}

/** ยอดไว้วางในแอปธนาคาร — ไม่มีลูกน้ำ ไม่มี ฿ */
const plainAmount = (n: number) => String(Math.round(n * 100) / 100)

/** บัญชีปลายทาง + ยอด = ของที่ต้องใช้ตอนโอน อยู่ด้วยกันและคัดลอกได้ทั้งคู่ · พื้นอมสีธนาคาร */
function TransferBlock({ freelancer, amount, label }: { freelancer: Freelancer; amount: number; label: string }) {
  const bank = bankInfo(freelancer.bankName)
  return (
    <div className="rounded-2xl py-1 pl-4 pr-2" style={{ backgroundColor: `color-mix(in srgb, ${bank.color} 8%, #fff)` }}>
      <div className="flex items-center gap-2 py-2.5">
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-2 text-sm text-gray-700">
            <BankMark bankName={freelancer.bankName} />
            <span className="min-w-0 truncate">{bank.label}</span>
          </p>
          <p className="mt-1.5 break-all text-xl font-semibold leading-tight tabular-nums text-gray-900">{freelancer.bankAccount || 'ไม่มีเลขบัญชี'}</p>
        </div>
        <CopyButton text={(freelancer.bankAccount ?? '').replace(/\D/g, '')} label={`คัดลอกเลขบัญชี ${freelancer.name}`} />
      </div>
      <div className="flex items-center gap-2 border-t border-black/10 py-2.5">
        <div className="min-w-0 flex-1">
          <p className="text-sm text-gray-700">{label}</p>
          <p className="text-3xl font-bold leading-tight tabular-nums text-gray-900">{formatCurrency(amount)}</p>
        </div>
        <CopyButton text={plainAmount(amount)} label={`คัดลอกยอดโอน ${freelancer.name}`} />
      </div>
    </div>
  )
}

/** เกินนี้พับไว้ — คนที่มีหลายงานไม่ดันการ์ดทั้งแถวให้สูงตาม */
const VISIBLE_ITEMS = 2

export default function PayoutPage() {
  const [expanded, setExpanded] = useState<Set<string>>(new Set())
  const [payments, setPayments] = useState<Payment[]>([])
  const [jobs, setJobs] = useState<Job[]>([])
  const [freelancers, setFreelancers] = useState<Freelancer[]>([])
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)
  const loadSeq = useRef(0)
  const [confirmGroup, setConfirmGroup] = useState<FreelancerGroup | null>(null)
  const [paying, setPaying] = useState(false)
  const [slipFile, setSlipFile] = useState<File | null>(null)
  const [slipPreview, setSlipPreview] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  // แบ่งโอน: รายการที่เอาติ๊กออก = ยังไม่โอนรอบนี้ (ค่าเริ่มต้นติ๊กครบ) · อยู่ในหน่วยความจำ รีเฟรชแล้วกลับมาติ๊กครบ
  const [skipped, setSkipped] = useState<Set<string>>(new Set())
  const toggleSkip = (id: string) => setSkipped((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n })
  const netOf = (p: Payment) => paymentPayout(p)
  const [toast, setToast] = useState<{ msg: string; type: 'success' | 'warning' | 'error' } | null>(null)
  const lastToast = useRef(toast)
  if (toast) lastToast.current = toast

  const showToast = (msg: string, type: 'success' | 'warning' | 'error' = 'success') => {
    setToast({ msg, type })
    setTimeout(() => setToast(null), 3000)
  }

  const load = async (silent = false) => {
    const seq = ++loadSeq.current // รอบเก่าที่ตอบช้า ห้ามทับรอบใหม่
    if (!silent) { setLoading(true); setFailed(false) }
    try {
      // หน้านี้ใช้แค่ที่รอโอน — ไม่ต้องอ่านประวัติการเบิกกับงานทั้งหมด
      const [open, freelancerData] = await Promise.all([getOpenPayments(), getFreelancers()])
      const approved = open.filter((p) => p.status === 'approved').sort((a, b) => b.requestedAt.localeCompare(a.requestedAt))
      const jobData = await getJobsByIds(approved.map((p) => p.jobId ?? ''))
      if (seq !== loadSeq.current) return
      setPayments(approved)
      setJobs(jobData)
      setFreelancers(freelancerData)
      setFailed(false)
    } catch (e) {
      console.error(e)
      if (seq !== loadSeq.current) return
      if (silent) showToast('โหลดรายการล่าสุดไม่สำเร็จ กรุณารีเฟรชหน้า', 'error')
      else setFailed(true)
    } finally {
      if (seq === loadSeq.current) setLoading(false)
    }
  }

  useEffect(() => { load() }, [])

  const jobsMap = useMemo(() => new Map(jobs.map((j) => [j.id, j])), [jobs])
  const freelancersMap = useMemo(() => new Map(freelancers.map((f) => [f.id, f])), [freelancers])

  const groups: FreelancerGroup[] = useMemo(() => {
    const approved = payments.filter((p) => p.status === 'approved')
    const map = new Map<string, Payment[]>()
    for (const p of approved) {
      const arr = map.get(p.freelancerId) ?? []
      arr.push(p)
      map.set(p.freelancerId, arr)
    }
    return Array.from(map.entries())
      .map(([fid, pmts]) => {
        const freelancer = freelancersMap.get(fid)
        if (!freelancer) return null
        const totalNet = Math.round(pmts.reduce((sum, p) => sum + paymentPayout(p), 0) * 100) / 100
        return { freelancer, payments: pmts, totalNet }
      })
      .filter((g): g is FreelancerGroup => g !== null)
      .sort((a, b) => b.totalNet - a.totalNet)
  }, [payments, freelancersMap])

  // สรุปด้านบนนับเฉพาะรายการที่ติ๊ก (ที่เอาติ๊กออก = รอโอนรอบหน้า ไม่นับ)
  const selected = groups.map((g) => g.payments.filter((p) => !skipped.has(p.id)))
  const selectedCount = selected.reduce((s, list) => s + list.length, 0)
  const selectedPeople = selected.filter((list) => list.length > 0).length
  const grandTotal = selected.reduce((s, list) => s + list.reduce((t, p) => t + netOf(p), 0), 0)
  const allCount = groups.reduce((s, g) => s + g.payments.length, 0)

  const openConfirm = (group: FreelancerGroup) => {
    // โอนเฉพาะรายการที่ติ๊ก
    const pmts = group.payments.filter((p) => !skipped.has(p.id))
    if (!pmts.length) return
    setConfirmGroup({ ...group, payments: pmts, totalNet: pmts.reduce((s, p) => s + netOf(p), 0) })
    setSlipFile(null)
    setSlipPreview(null)
  }

  const handleSlipFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    setSlipFile(file)
    setSlipPreview(URL.createObjectURL(file))
  }

  const handlePayAll = async () => {
    if (!confirmGroup) return
    setPaying(true)
    try {
      let payoutSlipPath: string | undefined
      if (slipFile) {
        payoutSlipPath = await uploadPayoutSlip(confirmGroup.freelancer.id, slipFile)
      }
      await Promise.all(
        confirmGroup.payments.map((p) =>
          markPaymentPaid(p.id, p.freelancerId, p.amount, undefined, payoutSlipPath)
        )
      )
      const freelancerId = confirmGroup.freelancer.id
      const paymentIds = confirmGroup.payments.map((p) => p.id)
      const paidAtIso = new Date().toISOString()
      // auto-create expense entries (ค่าจ้างทีมงาน) — fire-and-forget
      Promise.all(
        confirmGroup.payments.map((p) =>
          syncExpenseFromPayment({ ...p, status: 'paid', paidAt: paidAtIso, taxDecimals: PAYMENT_TAX_DECIMALS })
        )
      ).catch((err) => console.error('syncExpenseFromPayment batch failed:', err))
      setConfirmGroup(null)
      // รายการที่เหลือของคนนี้ (ที่เอาติ๊กออกไว้) กลับมาติ๊กครบ พร้อมโอนรอบหน้า
      setSkipped((cur) => new Set([...cur].filter((id) => payments.find((x) => x.id === id)?.freelancerId !== freelancerId)))
      showToast(`โอนเงินให้ ${confirmGroup.freelancer.name} แล้ว`)
      load(true)
      // ส่งอีเมลแจ้ง freelancer (ไม่ block UI ถ้า fail)
      sendPayoutNotification(freelancerId, paymentIds, payoutSlipPath).catch((e) => {
        console.warn('sendPayoutNotification failed:', e)
      })
    } finally {
      setPaying(false)
    }
  }

  return (
    <div className="space-y-6">
      {/* Toast */}
      <div className={`fixed bottom-6 left-1/2 -translate-x-1/2 z-50 transition-all duration-300 ${toast ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-2 pointer-events-none'}`}>
        <div className={`text-white text-sm font-medium px-5 py-2.5 rounded-full shadow-lg ${lastToast.current?.type === 'success' ? 'bg-green-500' : lastToast.current?.type === 'warning' ? 'bg-yellow-500' : 'bg-red-500'}`}>
          {lastToast.current?.type === 'success' ? '✓' : lastToast.current?.type === 'warning' ? '↩' : '✕'} {lastToast.current?.msg}
        </div>
      </div>

      <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-4">
        <div>
          <h1 className="text-3xl font-bold text-gray-900 sm:text-4xl">เตรียมจ่ายเงิน</h1>
          <p className="text-gray-500 mt-1">รายการที่อนุมัติแล้วและรอโอนเงิน</p>
        </div>
        {!loading && groups.length > 0 && (
          <div className="sm:text-right">
            <p className="text-3xl font-bold leading-tight tabular-nums text-gray-900 sm:text-4xl">{formatCurrency(grandTotal)}</p>
            <p className="mt-1 text-gray-500">
              ต้องโอน {selectedPeople} คน · {selectedCount < allCount ? `เลือกไว้ ${selectedCount} จาก ${allCount}` : selectedCount} รายการ
            </p>
          </div>
        )}
      </div>

      {loading ? (
        <div className="space-y-4">
          {[1, 2, 3].map((i) => <SkeletonCard key={i} />)}
        </div>
      ) : failed ? (
        <LoadFailed onRetry={() => load()} />
      ) : groups.length === 0 ? (
        <div className="card p-16 text-center">
          <CheckCircleIcon className="w-12 h-12 text-green-400 mx-auto mb-3" />
          <p className="text-gray-500 font-medium">ไม่มีรายการรอโอนเงิน</p>
          <p className="text-sm text-gray-400 mt-1">ทุกรายการที่อนุมัติแล้วได้รับการโอนเงินแล้ว</p>
        </div>
      ) : (
        // subgrid 5 แถว (ชื่อ / บัญชี+ยอด / หัวรายการ / รายการ / ปุ่ม) — การ์ดแถวเดียวกันสูงเท่ากันและทุกส่วนตรงแนวกัน
        // ระยะห่างแนวตั้งใช้ mb ที่การ์ด เพราะ gap-y จะไปแทรกระหว่างแถวย่อยในการ์ดด้วย
        <div className="-mb-5 grid gap-x-5 lg:grid-cols-2 2xl:grid-cols-3">
          {groups.map(({ freelancer, payments: pmts, totalNet: allNet }) => {
            const split = pmts.length > 1
            const chosen = pmts.filter((p) => !skipped.has(p.id))
            const totalNet = chosen.reduce((s, p) => s + netOf(p), 0)
            const partial = chosen.length < pmts.length
            const open = expanded.has(freelancer.id)
            const hidden = pmts.slice(VISIBLE_ITEMS)
            const hiddenSkipped = hidden.filter((p) => skipped.has(p.id)).length
            return (
              <section key={freelancer.id} className="row-span-5 mb-5 grid grid-cols-1 grid-rows-subgrid rounded-3xl border border-gray-200 bg-white p-5">
                <div className="flex items-center gap-3.5">
                  <FreelancerAvatar freelancer={freelancer} className="h-14 w-14 rounded-2xl text-2xl" />
                  <div className="min-w-0">
                    <h2 className="text-xl font-bold leading-snug text-gray-900">{freelancer.nickname || freelancer.name}</h2>
                    {freelancer.nickname && <p className="text-sm text-gray-500">{freelancer.name}</p>}
                  </div>
                </div>

                <div className="mt-4">
                  <TransferBlock freelancer={freelancer} amount={totalNet} label={partial ? `โอนรอบนี้ ${chosen.length} จาก ${pmts.length} รายการ` : 'ยอดโอน'} />
                </div>

                {split ? (
                  <div className="mt-4 flex items-center justify-between gap-3">
                    <FormCheckbox
                      size="sm"
                      align="center"
                      checked={!partial}
                      onChange={(on) => setSkipped((s) => { const n = new Set(s); for (const p of pmts) { if (on) n.delete(p.id); else n.add(p.id) } return n })}
                      label={<span className="text-sm text-gray-700">เลือกทั้งหมด</span>}
                    />
                    <p className="text-right text-xs text-gray-500">
                      {partial ? <>รอโอนรอบหน้า <span className="font-semibold tabular-nums text-gray-700">{formatCurrency(allNet - totalNet)}</span></> : 'เอาติ๊กออกเพื่อแบ่งโอน'}
                    </p>
                  </div>
                ) : (
                  <p className="mt-4 self-center text-sm text-gray-700">1 รายการ</p>
                )}

                <div className="mt-1">
                  <ul className="divide-y divide-gray-100">
                    {(open ? pmts : pmts.slice(0, VISIBLE_ITEMS)).map((p) => {
                      const job = p.jobId ? jobsMap.get(p.jobId) : undefined
                      const { tax } = paymentTax(p)
                      const meta = [p.position, p.workDates?.length ? formatDateRuns(dateRuns(p.workDates)) : ''].filter(Boolean).join(' · ')
                      return (
                        <li
                          key={p.id}
                          onClick={split ? () => toggleSkip(p.id) : undefined}
                          className={`flex items-start gap-2.5 py-3 ${split ? 'cursor-pointer' : ''} ${split && skipped.has(p.id) ? 'opacity-50' : ''}`}
                        >
                          {split && (
                            <span onClick={(e) => e.stopPropagation()}>
                              <FormCheckbox size="sm" checked={!skipped.has(p.id)} onChange={() => toggleSkip(p.id)} />
                            </span>
                          )}
                          <div className="min-w-0 flex-1">
                            <div className="flex items-baseline justify-between gap-4">
                              <p className="min-w-0 text-sm font-semibold text-gray-900">{job?.title ?? '-'}</p>
                              {split && <p className="shrink-0 text-sm font-semibold tabular-nums text-gray-900">{formatCurrency(paymentPayout(p))}</p>}
                            </div>
                            {meta && <p className="mt-0.5 text-xs text-gray-500">{meta}</p>}
                            <p className="mt-1 flex flex-wrap gap-x-3 text-xs tabular-nums text-gray-600">
                              <span className="whitespace-nowrap">ค่าจ้าง {formatCurrency(p.amount)}</span>
                              <span className="whitespace-nowrap">หักภาษี {formatCurrency(tax)}</span>
                              {!!p.expenseAmount && <span className="whitespace-nowrap">บวกค่าใช้จ่าย {formatCurrency(p.expenseAmount)}</span>}
                            </p>
                          </div>
                        </li>
                      )
                    })}
                  </ul>
                  {hidden.length > 0 && (
                    <button
                      type="button"
                      aria-expanded={open}
                      onClick={() => setExpanded((e) => { const n = new Set(e); if (open) n.delete(freelancer.id); else n.add(freelancer.id); return n })}
                      className="w-full border-t border-gray-100 py-2.5 text-left text-sm font-semibold text-brand hover:text-brand-dark"
                    >
                      {open ? 'ย่อรายการ' : `ดูอีก ${hidden.length} รายการ${hiddenSkipped ? ` (ไม่ได้เลือก ${hiddenSkipped})` : ''}`}
                    </button>
                  )}
                </div>

                <button
                  onClick={() => openConfirm({ freelancer, payments: pmts, totalNet: allNet })}
                  disabled={chosen.length === 0}
                  className="btn btn-primary mt-2 w-full self-end"
                >
                  {partial ? `โอนแล้ว ${chosen.length} รายการ` : 'โอนแล้ว'}
                </button>
              </section>
            )
          })}
        </div>
      )}

      {/* Confirm + Slip Upload Modal */}
      <Modal
        isOpen={!!confirmGroup}
        onClose={() => setConfirmGroup(null)}
        title="ยืนยันการโอนเงิน"
        size="sm"
      >
        {confirmGroup && (
          <div className="space-y-4">
            {/* Summary */}
            <div className="flex items-center gap-3">
              <FreelancerAvatar freelancer={confirmGroup.freelancer} className="h-12 w-12 rounded-2xl text-xl" />
              <div className="min-w-0">
                <p className="font-bold leading-snug text-gray-900">{confirmGroup.freelancer.name}</p>
                <p className="text-sm text-gray-500">{confirmGroup.payments.length} รายการ</p>
              </div>
            </div>
            <TransferBlock freelancer={confirmGroup.freelancer} amount={confirmGroup.totalNet} label="ยอดโอน" />

            {/* Slip upload */}
            <div>
              <p className="text-sm font-medium text-gray-700 mb-2">แนบสลิปการโอนเงิน <span className="text-gray-400 font-normal">(ถ้ามี)</span></p>
              {slipPreview ? (
                <div className="relative">
                  <img src={slipPreview} alt="slip" className="w-full max-h-52 object-contain rounded-xl border border-gray-200 bg-gray-50" />
                  <button
                    type="button"
                    onClick={() => { setSlipFile(null); setSlipPreview(null) }}
                    className="absolute top-2 right-2 w-7 h-7 bg-white rounded-full shadow flex items-center justify-center text-gray-500 hover:text-red-500"
                  >
                    <XMarkIcon className="w-4 h-4" />
                  </button>
                </div>
              ) : (
                <label className="flex flex-col items-center justify-center gap-2 w-full h-24 border-2 border-dashed border-gray-200 rounded-xl cursor-pointer bg-gray-50 hover:bg-gray-100 transition-colors">
                  <PhotoIcon className="w-6 h-6 text-gray-400" />
                  <span className="text-xs text-gray-400">แตะเพื่อเลือกรูปสลิป</span>
                  <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={handleSlipFile} />
                </label>
              )}
            </div>

            <div className="form-actions">
              <button
                onClick={() => setConfirmGroup(null)}
                className="btn btn-quiet"
              >
                ยกเลิก
              </button>
              <button
                onClick={handlePayAll}
                disabled={paying}
                className="btn btn-primary"
              >
                {paying && <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />}
                ยืนยันโอนเงิน
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  )
}
