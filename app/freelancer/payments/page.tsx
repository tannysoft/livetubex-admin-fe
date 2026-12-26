'use client'

import { useState } from 'react'
import { PlusIcon } from '@heroicons/react/24/outline'
import BankMark from '@/components/admin/BankMark'
import ClaimSheet from '@/components/liff/ClaimSheet'
import LiffShell from '@/components/liff/LiffShell'
import { LiffError, LiffLoading } from '@/components/liff/LiffScreen'
import PaymentItem from '@/components/liff/PaymentItem'
import { useLiffFreelancer } from '@/components/liff/useLiffFreelancer'
import CelebrationOverlay from '@/components/ui/CelebrationOverlay'
import Modal from '@/components/ui/Modal'
import { SkeletonImage } from '@/components/ui/Skeleton'
import { getStorageDownloadUrl } from '@/lib/firebase-storage'
import { formatThaiDay } from '@/lib/job-dates'
import { formatCurrency, paymentPayout } from '@/lib/utils'
import type { Payment } from '@/lib/types'

/** รวมรายการที่โอนพร้อมกัน: สลิปเดียวกัน หรือ (ไม่มีสลิป) วันโอนเดียวกัน ใหม่ → เก่า */
function transferRounds(payments: Payment[]) {
  const rounds = new Map<string, { key: string; slipPath?: string; paidAt?: string; items: Payment[] }>()
  for (const p of payments) {
    const key = p.payoutSlipPath || `day:${formatThaiDay(p.paidAt)}`
    const round = rounds.get(key) ?? { key, slipPath: p.payoutSlipPath, paidAt: p.paidAt, items: [] }
    round.items.push(p)
    rounds.set(key, round)
  }
  return [...rounds.values()].sort((a, b) => (b.paidAt ?? '').localeCompare(a.paidAt ?? ''))
}

export default function FreelancerPaymentsPage() {
  const { state, error, data, reloadPayments } = useLiffFreelancer()
  const [claimOpen, setClaimOpen] = useState(false)
  const [slip, setSlip] = useState<{ url: string; titles: string[] } | null>(null)
  const [celebrate, setCelebrate] = useState(false)

  if (state === 'loading') return <LiffLoading />
  if (state === 'error' || !data) return <LiffError message={error} />

  const { freelancer, payments } = data
  const jobsById = new Map(data.jobs.map((j) => [j.id, j]))
  const titleOf = (p: Payment) => jobsById.get(p.jobId ?? '')?.title ?? p.workDescription ?? ''
  const open = payments.filter((p) => p.status !== 'paid')
  const rounds = transferRounds(payments.filter((p) => p.status === 'paid'))

  return (
    <LiffShell
      title="การเบิก"
      action={
        <button type="button" onClick={() => setClaimOpen(true)} className="btn btn-primary h-11">
          <PlusIcon className="h-5 w-5" /> ขอเบิก
        </button>
      }
    >
      <main className="px-4 pt-5">
        <section aria-label="บัญชีรับเงิน" className="flex items-center gap-3 rounded-3xl border border-gray-200 bg-white px-5 py-4">
          <BankMark bankName={freelancer.bankName} />
          <div className="min-w-0">
            <p className="font-bold text-ink tabular-nums">{freelancer.bankAccount || 'ยังไม่ได้ใส่เลขบัญชี'}</p>
            <p className="truncate text-sm text-gray-600">{freelancer.bankName}</p>
          </div>
        </section>

        {payments.length === 0 && (
          <p className="mt-6 rounded-3xl border border-dashed border-gray-300 px-5 py-10 text-center text-sm text-gray-600">ยังไม่มีประวัติการเบิก</p>
        )}

        {open.length > 0 && (
          <section className="mt-8">
            <h2 className="text-lg font-bold text-ink">ยังไม่ได้โอน</h2>
            <ul className="mt-2 divide-y divide-gray-200 rounded-3xl border border-gray-200 bg-white px-5">
              {open.map((p) => <PaymentItem key={p.id} payment={p} title={titleOf(p)} cycle={jobsById.get(p.jobId ?? '')?.paymentCycle} />)}
            </ul>
          </section>
        )}

        {rounds.length > 0 && (
          <section className="mt-8">
            <h2 className="text-lg font-bold text-ink">โอนแล้ว</h2>
            <div className="mt-2 space-y-3">
              {rounds.map((round) => (
                <article key={round.key} className="overflow-hidden rounded-3xl border border-gray-200 bg-white">
                  <header className="flex items-center justify-between gap-3 border-b border-gray-200 px-5 py-4">
                    <div>
                      <h3 className="text-sm text-gray-600">{formatThaiDay(round.paidAt) || 'ไม่ระบุวันโอน'}</h3>
                      <p className="text-xl font-bold text-ink tabular-nums">{formatCurrency(round.items.reduce((sum, p) => sum + paymentPayout(p), 0))}</p>
                    </div>
                    {round.slipPath && (
                      <SlipButton
                        path={round.slipPath}
                        onOpen={(url) => { setSlip({ url, titles: round.items.map(titleOf).filter(Boolean) }); setCelebrate(true) }}
                      />
                    )}
                  </header>
                  <ul className="divide-y divide-gray-200 px-5">
                    {round.items.map((p) => <PaymentItem key={p.id} payment={p} title={titleOf(p)} hideStatus />)}
                  </ul>
                </article>
              ))}
            </div>
          </section>
        )}
      </main>

      <ClaimSheet isOpen={claimOpen} onClose={() => setClaimOpen(false)} {...data} onSubmitted={() => { reloadPayments().catch(() => { /* ส่งสำเร็จแล้ว */ }) }} />

      <Modal isOpen={!!slip} onClose={() => setSlip(null)} title="สลิปการโอนเงิน" size="md">
        {slip && (
          <div className="space-y-4">
            <SkeletonImage src={slip.url} alt="สลิปการโอนเงิน" />
            {slip.titles.length > 0 && (
              <div>
                <p className="font-semibold text-ink">โอนรอบนี้</p>
                <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-gray-600">
                  {slip.titles.map((t, i) => <li key={i}>{t}</li>)}
                </ul>
              </div>
            )}
          </div>
        )}
      </Modal>
      {celebrate && <CelebrationOverlay onDone={() => setCelebrate(false)} />}
    </LiffShell>
  )
}

function SlipButton({ path, onOpen }: { path: string; onOpen: (url: string) => void }) {
  const [state, setState] = useState<'idle' | 'loading' | 'error'>('idle')
  return (
    <button
      type="button"
      disabled={state === 'loading'}
      onClick={async () => {
        setState('loading')
        try {
          onOpen(await getStorageDownloadUrl(path))
          setState('idle')
        } catch {
          setState('error')
        }
      }}
      className={`btn btn-line h-11 shrink-0 ${state === 'error' ? 'text-red-600' : ''}`}
    >
      {state === 'loading' ? 'กำลังโหลด...' : state === 'error' ? 'โหลดไม่ได้ ลองอีกครั้ง' : 'ดูสลิป'}
    </button>
  )
}
