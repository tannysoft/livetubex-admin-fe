'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { BanknotesIcon, CheckCircleIcon, PhotoIcon, XMarkIcon } from '@heroicons/react/24/outline'
import Modal from '@/components/ui/Modal'
import { getPayments, getJobs, getFreelancers, markPaymentPaid, sendPayoutNotification } from '@/lib/firebase-utils'
import { syncExpenseFromPayment } from '@/lib/accounting/payment-expense-bridge'
import { uploadPayoutSlip } from '@/lib/firebase-storage'
import type { Freelancer, Job, Payment } from '@/lib/types'
import { PAYMENT_TAX_DECIMALS, paymentTax, paymentPayout, formatCurrency, formatDate } from '@/lib/utils'
import { SkeletonCard } from '@/components/ui/Skeleton'
import FormCheckbox from '@/components/ui/FormCheckbox'

interface FreelancerGroup {
  freelancer: Freelancer
  payments: Payment[]
  totalNet: number
}

export default function PayoutPage() {
  const [payments, setPayments] = useState<Payment[]>([])
  const [jobs, setJobs] = useState<Job[]>([])
  const [freelancers, setFreelancers] = useState<Freelancer[]>([])
  const [loading, setLoading] = useState(true)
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
    if (!silent) setLoading(true)
    try {
      const [data, jobData, freelancerData] = await Promise.all([
        getPayments(), getJobs(), getFreelancers(),
      ])
      setPayments(data)
      setJobs(jobData)
      setFreelancers(freelancerData)
    } finally {
      if (!silent) setLoading(false)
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

      <div>
        <h1 className="text-3xl font-bold text-gray-900 sm:text-4xl">เตรียมจ่ายเงิน</h1>
        <p className="text-gray-500 mt-1">รายการที่อนุมัติแล้วและรอโอนเงิน</p>
      </div>

      {!loading && groups.length > 0 && (
        <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-5 rounded-3xl bg-ink px-6 py-6 text-white">
          <div>
            <p className="text-sm text-white/70">ยอดโอนรวม</p>
            <p className="mt-1 text-4xl font-bold leading-none tabular-nums sm:text-5xl">{formatCurrency(grandTotal)}</p>
          </div>
          <div>
            <p className="text-sm text-white/70">รายการรอโอน</p>
            <p className="mt-0.5 text-xl font-bold">
              {selectedCount} รายการ · {selectedPeople} คน
            </p>
            {selectedCount < allCount && <p className="text-xs text-white/60 mt-0.5">เลือกไว้ {selectedCount} จาก {allCount} รายการ</p>}
          </div>
        </div>
      )}

      {loading ? (
        <div className="space-y-4">
          {[1, 2, 3].map((i) => <SkeletonCard key={i} />)}
        </div>
      ) : groups.length === 0 ? (
        <div className="card p-16 text-center">
          <CheckCircleIcon className="w-12 h-12 text-green-400 mx-auto mb-3" />
          <p className="text-gray-500 font-medium">ไม่มีรายการรอโอนเงิน</p>
          <p className="text-sm text-gray-400 mt-1">ทุกรายการที่อนุมัติแล้วได้รับการโอนเงินแล้ว</p>
        </div>
      ) : (
        <div className="space-y-4">
          {groups.map(({ freelancer, payments: pmts, totalNet: allNet }) => {
            const split = pmts.length > 1
            const chosen = pmts.filter((p) => !skipped.has(p.id))
            const totalNet = chosen.reduce((s, p) => s + netOf(p), 0)
            const partial = chosen.length < pmts.length
            return (
            <div key={freelancer.id} className="card overflow-hidden">
              <div className="flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center">
                <div className="flex items-center gap-3">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-ink">
                    <span className="text-base font-bold text-white">{(freelancer.nickname || freelancer.firstName || freelancer.name).slice(0, 1)}</span>
                  </div>
                  <div>
                    <p className="text-lg font-bold leading-snug text-gray-900">{freelancer.name}</p>
                    <p className="text-sm tabular-nums text-gray-500">{freelancer.bankName} · {freelancer.bankAccount}</p>
                  </div>
                </div>
                <div className="flex items-center justify-between gap-5">
                  <div className="sm:text-right">
                    <p className="text-xs text-gray-500 whitespace-nowrap">{partial ? `โอนรอบนี้ ${chosen.length}/${pmts.length}` : 'ยอดโอนรวม'}</p>
                    <p className="whitespace-nowrap text-2xl font-bold leading-tight tabular-nums text-gray-900">{formatCurrency(totalNet)}</p>
                  </div>
                  <button
                    onClick={() => openConfirm({ freelancer, payments: pmts, totalNet: allNet })}
                    disabled={chosen.length === 0}
                    className="btn btn-primary shrink-0"
                  >
                    <BanknotesIcon className="w-4 h-4" />
                    {partial ? `โอนแล้ว (${chosen.length})` : 'โอนแล้ว'}
                  </button>
                </div>
              </div>

              {split && (
                <div className="px-5 pb-3 flex items-center justify-between gap-3">
                  <FormCheckbox
                    size="sm"
                    align="center"
                    checked={!partial}
                    onChange={(on) => setSkipped((s) => { const n = new Set(s); for (const p of pmts) { if (on) n.delete(p.id); else n.add(p.id) } return n })}
                    label={<span className="text-xs text-gray-600">เลือกทั้งหมด — เอาติ๊กออกเพื่อแบ่งโอน (ที่ไม่ติ๊กรอโอนรอบหน้า)</span>}
                  />
                </div>
              )}
              <div className="mx-2 mb-2 divide-y divide-gray-100 rounded-2xl bg-white">
                {pmts.map((p) => {
                  const job = p.jobId ? jobsMap.get(p.jobId) : undefined
                  const { tax, net } = paymentTax(p)
                  const transferTotal = paymentPayout(p)
                  return (
                    <div
                      key={p.id}
                      onClick={split ? () => toggleSkip(p.id) : undefined}
                      className={`px-4 py-3.5 grid ${split ? 'grid-cols-[auto_1fr_auto] cursor-pointer hover:bg-gray-50/80' : 'grid-cols-[1fr_auto]'} gap-4 items-start ${split && skipped.has(p.id) ? 'opacity-50' : ''}`}
                    >
                      {split && (
                        <span onClick={(e) => e.stopPropagation()} className="pt-0.5">
                          <FormCheckbox size="sm" checked={!skipped.has(p.id)} onChange={() => toggleSkip(p.id)} />
                        </span>
                      )}
                      <div>
                        <p className="text-sm font-medium text-gray-800">{job?.title ?? '-'}</p>
                        <div className="flex flex-wrap gap-x-3 mt-0.5">
                          {p.position && (
                            <span className="text-xs font-medium text-gray-700">{p.position}</span>
                          )}
                          {p.workDates && p.workDates.length > 0 && (
                            <span className="text-xs text-gray-400">{p.workDates.map((d) => formatDate(d)).join(', ')}</span>
                          )}
                        </div>
                      </div>
                      <div className="text-right">
                        <p className="text-sm font-semibold tabular-nums text-gray-900">{formatCurrency(p.amount)}</p>
                        {p.expenseAmount && (
                          <p className="text-xs text-gray-600">+{formatCurrency(p.expenseAmount)} ค่าใช้จ่าย</p>
                        )}
                        <p className="text-xs tabular-nums text-gray-500">
                          ภาษี {formatCurrency(tax)} · โอน{' '}
                          <span className="font-medium text-gray-900">{formatCurrency(transferTotal)}</span>
                        </p>
                      </div>
                    </div>
                  )
                })}
              </div>

              {pmts.length > 1 && (
                <div className="flex justify-end px-6 pb-4 pt-1">
                  <p className="text-sm text-gray-500 whitespace-nowrap">
                    {partial ? 'โอนรอบนี้ ' : 'รวมโอน '}<span className="font-bold text-gray-900 tabular-nums">{formatCurrency(totalNet)}</span>
                    {/* ยอดคงค้างอยู่บรรทัดเดียวกับยอดรวมด้านล่าง ไม่ให้หัวการ์ดสูงขึ้น */}
                    {partial && <span className="text-gray-400"> · คงค้าง <span className="tabular-nums">{formatCurrency(allNet - totalNet)}</span></span>}
                  </p>
                </div>
              )}
            </div>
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
            <div className="rounded-2xl bg-ink p-5 space-y-2 text-sm text-white">
              <div className="flex justify-between gap-4">
                <span className="shrink-0 text-white/70">Freelancer</span>
                <span className="font-medium">{confirmGroup.freelancer.name}</span>
              </div>
              <div className="flex justify-between gap-4">
                <span className="shrink-0 text-white/70">บัญชี</span>
                <span className="text-right font-medium tabular-nums">{confirmGroup.freelancer.bankName} {confirmGroup.freelancer.bankAccount}</span>
              </div>
              <div className="flex justify-between gap-4">
                <span className="shrink-0 text-white/70">จำนวนรายการ</span>
                <span className="font-medium">{confirmGroup.payments.length} รายการ</span>
              </div>
              <div className="flex items-baseline justify-between border-t border-white/20 pt-3">
                <span className="shrink-0 text-white/70">ยอดโอนรวม</span>
                <span className="text-3xl font-bold tabular-nums">{formatCurrency(confirmGroup.totalNet)}</span>
              </div>
            </div>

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
