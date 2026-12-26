'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ArrowRightStartOnRectangleIcon, ChevronRightIcon, PlusIcon } from '@heroicons/react/24/outline'
import FreelancerAvatar from '@/components/admin/FreelancerAvatar'
import ClaimSheet, { claimableJobs } from '@/components/liff/ClaimSheet'
import LiffShell from '@/components/liff/LiffShell'
import { LiffError, LiffLoading, LiffLogin } from '@/components/liff/LiffScreen'
import PaymentItem from '@/components/liff/PaymentItem'
import { initLiff, isLiffLoggedIn, liffLogout, signInFirebaseWithLiff } from '@/lib/line-liff'
import { getFreelancerByLineId, getJobs, getPaymentsByFreelancer, getPositions, updateFreelancer } from '@/lib/firebase-utils'
import { uploadProfilePictureFromUrl } from '@/lib/firebase-storage'
import { monthlyTotals, toEarningsEntries } from '@/lib/earnings'
import { THAI_MONTHS, formatCurrency, isClaimableJob, paymentPayout } from '@/lib/utils'
import type { Freelancer, Job, Payment, Position } from '@/lib/types'

export default function FreelancerHomePage() {
  const router = useRouter()
  const [pageState, setPageState] = useState<'loading' | 'not-logged-in' | 'ready' | 'error'>('loading')
  const [errorMsg, setErrorMsg] = useState('')
  const [lineUserId, setLineUserId] = useState('')
  const [freelancer, setFreelancer] = useState<Freelancer | null>(null)
  const [jobs, setJobs] = useState<Job[]>([])
  const [payments, setPayments] = useState<Payment[]>([])
  const [positions, setPositions] = useState<Position[]>([])
  const [requestOpen, setRequestOpen] = useState(false)
  // มาจากลิงก์ ?claim= ใช้กับการเปิดฟอร์มครั้งแรกเท่านั้น
  const [claimJobId, setClaimJobId] = useState('')
  const [claimNotice, setClaimNotice] = useState('')

  useEffect(() => {
    async function init() {
      try {
        const liffReady = await initLiff()
        if (!liffReady) {
          setErrorMsg('ไม่สามารถโหลด LINE LIFF ในหน้านี้ได้ กรุณาเปิดจากลิงก์พอร์ทัล Freelancer')
          setPageState('error')
          return
        }
        const isLogin = await isLiffLoggedIn()
        if (!isLogin) { setPageState('not-logged-in'); return }

        const profile = await signInFirebaseWithLiff()
        setLineUserId(profile.userId)

        const f = await getFreelancerByLineId(profile.userId)
        if (!f) { router.replace('/freelancer/register'); return }

        // Sync รูป/ชื่อ LINE ล่าสุดเข้า Firestore ถ้าเปลี่ยน — LINE หมุน pictureUrl เป็นระยะ
        // ทำเงียบๆ (fire-and-forget) ไม่บล็อกหน้าจอแม้ update ล้มเหลว
        // กรณีรูปเปลี่ยน: ดาวน์โหลดจาก LINE → อัพโหลดเข้า Storage ของเรา (snapshot)
        // เพื่อให้ admin เห็นรูปจาก path คงที่ ไม่พึ่ง LINE CDN URL ที่หมุนเปลี่ยน
        const nextPicture = profile.pictureUrl ?? ''
        const nextDisplayName = profile.displayName ?? ''
        const pictureChanged = nextPicture !== (f.linePictureUrl ?? '')
        const patch: Partial<Freelancer> = {}
        if (pictureChanged) patch.linePictureUrl = nextPicture
        if (nextDisplayName && nextDisplayName !== (f.lineDisplayName ?? '')) patch.lineDisplayName = nextDisplayName

        if (pictureChanged && nextPicture) {
          // upload รูปใหม่เข้า Storage แล้ว save path
          uploadProfilePictureFromUrl(profile.userId, nextPicture)
            .then((profileImagePath) => {
              return updateFreelancer(f.id, { ...patch, profileImagePath })
            })
            .catch(() => {
              // ถ้า upload Storage ล้มเหลว (เช่น CORS) ก็ยังบันทึก linePictureUrl ใหม่ไว้
              if (Object.keys(patch).length > 0) {
                updateFreelancer(f.id, patch).catch(() => { /* silent */ })
              }
            })
          Object.assign(f, patch)
        } else if (Object.keys(patch).length > 0) {
          updateFreelancer(f.id, patch).catch(() => { /* silent */ })
          Object.assign(f, patch)
        } else if (!f.profileImagePath && nextPicture) {
          // backfill: freelancer เก่าที่ยังไม่มี profileImagePath ใน Storage
          uploadProfilePictureFromUrl(profile.userId, nextPicture)
            .then((profileImagePath) => updateFreelancer(f.id, { profileImagePath }))
            .catch(() => { /* silent */ })
        }

        setFreelancer(f)
        const [j, p, pos] = await Promise.all([getJobs(), getPaymentsByFreelancer(f.id), getPositions()])
        setJobs(j)
        setPayments(p)
        setPositions(pos)
        // อ่านหลัง liff.init — LIFF redirect รอบสองพา query (?claim=) มาครบแล้ว
        const claim = new URLSearchParams(window.location.search).get('claim')
        if (claim) {
          const job = j.find((x) => x.id === claim)
          const selectable = !!job && isClaimableJob(job) && !p.some((x) => x.jobId === claim && x.status !== 'rejected')
          setClaimJobId(selectable ? claim : '')
          if (!selectable) setClaimNotice(job ? `งาน "${job.title}" ขอเบิกไปแล้ว หรือยังไม่ถึงวันงาน/ยังไม่เปิดให้เบิก` : 'ไม่พบงานที่ลิงก์ระบุ')
          setRequestOpen(true)
        }
        setPageState('ready')
      } catch (err: unknown) {
        setErrorMsg(err instanceof Error ? err.message : 'เกิดข้อผิดพลาด')
        setPageState('error')
      }
    }
    init()
  }, [router])

  if (pageState === 'loading') return <LiffLoading />
  if (pageState === 'not-logged-in') return <LiffLogin />
  if (pageState === 'error' || !freelancer) return <LiffError message={errorMsg} />

  const jobTitles = new Map(jobs.map((j) => [j.id, j.title]))
  const waiting = payments.filter((p) => p.status === 'pending' || p.status === 'approved')
  const approvedCount = waiting.filter((p) => p.status === 'approved').length
  const claimable = claimableJobs(jobs, payments)
  const now = new Date()
  const year = monthlyTotals(toEarningsEntries(payments, () => ''), now.getFullYear())
  const latest = [...payments].sort((a, b) => b.requestedAt.localeCompare(a.requestedAt)).slice(0, 4)

  const closeClaim = () => {
    setRequestOpen(false)
    setClaimJobId('')
    setClaimNotice('')
  }

  return (
    <LiffShell>
      <header className="flex items-center gap-3 px-4 pt-6">
        <FreelancerAvatar freelancer={freelancer} className="h-12 w-12 rounded-full text-lg" />
        <h1 className="min-w-0 flex-1 truncate text-xl font-bold text-ink">
          สวัสดี {freelancer.nickname || freelancer.firstName || freelancer.name}
        </h1>
        <button type="button" onClick={() => liffLogout()} aria-label="ออกจากระบบ" className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-gray-500 hover:bg-gray-100">
          <ArrowRightStartOnRectangleIcon className="h-6 w-6" />
        </button>
      </header>

      <main className="px-4">
        <section className="mt-5 rounded-3xl border border-gray-200 bg-white p-5">
          <p className="text-sm text-gray-600">รอรับเงิน</p>
          <p className="mt-1 text-4xl font-bold text-ink tabular-nums">
            {formatCurrency(waiting.reduce((sum, p) => sum + paymentPayout(p), 0))}
          </p>
          <p className="mt-1 text-sm text-gray-600">
            {waiting.length === 0
              ? 'ไม่มีรายการค้าง'
              : [
                  approvedCount > 0 && `รอโอน ${approvedCount} รายการ`,
                  waiting.length > approvedCount && `รออนุมัติ ${waiting.length - approvedCount} รายการ`,
                ].filter(Boolean).join(', ')}
          </p>
          <button type="button" onClick={() => setRequestOpen(true)} className="btn btn-primary mt-5 h-12 w-full text-base">
            <PlusIcon className="h-5 w-5" /> ขอเบิกเงิน
          </button>
          {claimable.length > 0 && <p className="mt-2 text-center text-sm text-gray-600">มี {claimable.length} งานที่เบิกได้</p>}
        </section>

        <Link href="/freelancer/earnings" className="mt-3 grid grid-cols-[1fr_1fr_auto] items-center gap-3 rounded-3xl border border-gray-200 bg-white px-5 py-4">
          <span>
            <span className="block text-sm text-gray-600">โอนแล้ว{THAI_MONTHS[now.getMonth()]}</span>
            <span className="block text-lg font-bold text-ink tabular-nums">{formatCurrency(year[now.getMonth()].payout)}</span>
          </span>
          <span>
            <span className="block text-sm text-gray-600">ทั้งปี {now.getFullYear() + 543}</span>
            <span className="block text-lg font-bold text-ink tabular-nums">{formatCurrency(year.reduce((sum, m) => sum + m.payout, 0))}</span>
          </span>
          <ChevronRightIcon className="h-5 w-5 text-gray-400" />
        </Link>

        <div className="mt-8 flex items-center justify-between">
          <h2 className="text-lg font-bold text-ink">ล่าสุด</h2>
          {payments.length > latest.length && (
            <Link href="/freelancer/payments" className="py-2 text-sm font-semibold text-brand">ดูทั้งหมด</Link>
          )}
        </div>
        {latest.length === 0 ? (
          <p className="mt-2 rounded-3xl border border-dashed border-gray-300 px-5 py-8 text-center text-sm text-gray-600">
            ยังไม่เคยขอเบิก รายการจะขึ้นที่นี่หลังส่งคำขอแรก
          </p>
        ) : (
          <ul className="mt-2 divide-y divide-gray-200 rounded-3xl border border-gray-200 bg-white px-5">
            {latest.map((p) => (
              <PaymentItem key={p.id} payment={p} title={jobTitles.get(p.jobId ?? '') ?? p.workDescription ?? ''} />
            ))}
          </ul>
        )}
      </main>

      <ClaimSheet
        isOpen={requestOpen}
        onClose={closeClaim}
        freelancer={freelancer}
        lineUserId={lineUserId}
        jobs={jobs}
        payments={payments}
        positions={positions}
        initialJobId={claimJobId}
        notice={claimNotice}
        onSubmitted={() => { getPaymentsByFreelancer(freelancer.id).then(setPayments).catch(() => { /* ส่งสำเร็จแล้ว รายการจะมาตอนเปิดหน้าใหม่ */ }) }}
      />
    </LiffShell>
  )
}
