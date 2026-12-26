'use client'

import FreelancerAvatar from '@/components/admin/FreelancerAvatar'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { addDays, differenceInCalendarDays, format, parseISO } from 'date-fns'
import { ArrowRightIcon, PlusIcon } from '@heroicons/react/24/outline'
import JobDateBlock from '@/components/admin/JobDateBlock'
import { JobStatusDot, PaymentStatusDot } from '@/components/ui/StatusDot'
import { Skeleton } from '@/components/ui/Skeleton'
import { getFreelancers, getJobsWithBudget, getLatestPayments, getOpenPayments, getPayments, getUpcomingJobs } from '@/lib/firebase-utils'
import type { Freelancer, Job, Payment } from '@/lib/types'
import { formatCurrency, paymentPayout } from '@/lib/utils'
import { formatDateRuns, formatJobDates, jobDateRuns } from '@/lib/job-dates'
import { isPastJob, needsBilling } from '@/lib/job-todo'
import { round2 } from '@/lib/accounting/calc'
import { useAuth } from '@/lib/auth-context'
import { canAccessPath } from '@/lib/roles'

const sumPayout = (list: Payment[]) => round2(list.reduce((s, p) => s + paymentPayout(p), 0))

/** งานค้าง 1 ขั้น — ตัวเลขใหญ่ ทั้งช่องกดได้ พาไปหน้าที่กรองไว้แล้ว */
function TodoStep({ title, count, unit, amount, amountLabel, action, href }: {
  title: string
  count: number | undefined // undefined = กำลังโหลด
  unit: string
  amount: number
  amountLabel: string
  action: string
  href: string | null
}) {
  const loading = count === undefined
  const tone = !loading && count > 0 ? 'text-gray-900' : 'text-gray-300'
  const money = <>{amountLabel} <span className="font-semibold tabular-nums text-gray-900">{formatCurrency(amount)}</span></>
  const body = (
    <>
      {/* มือถือ: แถวเดียว — ชื่อ+ยอดซ้าย จำนวนขวา */}
      <div className="flex min-h-11 items-center gap-3 sm:hidden">
        <div className="min-w-0 flex-1">
          <p className="font-medium leading-snug text-gray-900">{title}</p>
          {loading ? <Skeleton className="mt-1 h-4 w-28 rounded" /> : <p className="text-sm text-gray-600">{money}</p>}
        </div>
        {loading ? <Skeleton className="h-8 w-16 rounded-lg" /> : (
          <p className={`shrink-0 text-3xl font-bold leading-none tabular-nums ${tone}`}>
            {count}<span className="ml-1.5 inline-block w-11 text-sm font-medium text-gray-500">{unit}</span>
          </p>
        )}
        {href && <ArrowRightIcon className="h-4 w-4 shrink-0 text-gray-500" aria-hidden />}
      </div>

      <div className="hidden sm:block">
        <p className="font-medium text-gray-900">{title}</p>
        {loading ? <Skeleton className="mt-2 h-24 w-40 rounded-lg" /> : <><p className={`mt-2 text-6xl font-bold leading-none tabular-nums ${tone}`}>
          {count}<span className="ml-2 text-base font-medium text-gray-500">{unit}</span>
        </p>
        <p className="mt-3 text-sm text-gray-600">{money}</p></>}
        {href && !loading && (
          <p className="mt-4 flex items-center gap-1.5 text-sm font-semibold text-gray-900 group-hover:text-brand">
            {count > 0 ? action : 'ไม่มีค้าง'} <ArrowRightIcon className="h-4 w-4 transition-transform group-hover:translate-x-1" />
          </p>
        )}
      </div>
    </>
  )
  const cls = 'group block py-2.5 active:bg-gray-50 sm:px-6 sm:py-1 sm:first:pl-0 sm:active:bg-transparent'
  return href ? <Link href={href} className={cls}>{body}</Link> : <div className={cls}>{body}</div>
}

const WINDOW_DAYS = 14
const dayDiff = (from: string, to: string) => differenceInCalendarDays(parseISO(to), parseISO(from))

/** แผงเข้ม: งานถัดไป + แถบงาน 14 วันข้างหน้า */
function Schedule({ jobs, today, jobHref, calendarHref }: { jobs: Job[]; today: string; jobHref: (j: Job) => string | null; calendarHref: string | null }) {
  const next = jobs[0]
  const start = parseISO(today)
  const days = Array.from({ length: WINDOW_DAYS }, (_, i) => addDays(start, i))
  const rows = jobs.filter((j) => dayDiff(today, j.date) < WINDOW_DAYS)
  const shown = rows.slice(0, 5)
  if (!next) return <section className="rounded-2xl bg-ink px-6 py-14 text-center text-white/80">ยังไม่มีงานที่จะถึง</section>
  const wait = dayDiff(today, next.date)
  const href = jobHref(next)

  return (
    <section className="grid overflow-hidden rounded-2xl bg-ink text-white lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
      <div className="flex flex-col p-5 sm:p-7">
        <p className="text-sm text-white/75">งานถัดไป</p>
        <p className="mt-1 text-5xl font-bold leading-tight tabular-nums">{wait <= 0 ? 'วันนี้' : wait === 1 ? 'พรุ่งนี้' : `อีก ${wait} วัน`}</p>
        <h2 className="mt-5 text-xl font-semibold leading-snug text-balance">
          {href ? <Link href={href} className="underline-offset-4 hover:underline">{next.title}</Link> : next.title}
        </h2>
        <p className="mt-1 text-sm leading-relaxed text-white/75">{formatJobDates(next)}{next.location && <><br />{next.location}</>}</p>
      </div>

      <div className="min-w-0 border-t border-white/15 p-5 sm:p-7 lg:border-l lg:border-t-0">
        <div className="mb-4 flex items-baseline justify-between gap-3 text-sm">
          <p className="text-white/75">{WINDOW_DAYS} วันข้างหน้า</p>
          {calendarHref && <Link href={calendarHref} className="underline-offset-4 hover:underline">{rows.length > shown.length ? `อีก ${rows.length - shown.length} งานในปฏิทิน` : 'เปิดปฏิทิน'}</Link>}
        </div>
        <div className="grid grid-cols-[repeat(14,minmax(0,1fr))] border-b border-white/15 pb-2 text-center">
          {days.map((d, i) => (
            <div key={i} className={i === 0 ? 'font-bold text-white' : d.getDay() % 6 === 0 ? 'text-white/50' : 'text-white/80'}>
              <p className="text-xs">{WEEKDAYS[d.getDay()]}</p>
              <p className="text-sm tabular-nums">{d.getDate()}</p>
            </div>
          ))}
        </div>
        {shown.length === 0 && <p className="py-6 text-sm text-white/75">ว่างตลอด {WINDOW_DAYS} วัน</p>}
        <ul className="space-y-3 pt-4">
          {shown.map((job) => {
            const runs = jobDateRuns(job)
              .map((r) => ({ from: Math.max(0, dayDiff(today, r.start)), to: Math.min(WINDOW_DAYS - 1, dayDiff(today, r.end)) }))
              .filter((r) => r.to >= r.from)
            if (!runs.length) return null
            // ชื่อเริ่มตรงหัวแถบ · แถบอยู่ครึ่งหลังให้ชื่อชิดขวาแทน จะได้ไม่ล้น
            const late = runs[0].from >= WINDOW_DAYS / 2
            const to = jobHref(job)
            const title = <span className="block truncate" title={job.title}>{job.title}</span>
            return (
              <li key={job.id} className="grid grid-cols-[repeat(14,minmax(0,1fr))] gap-y-1">
                <div className={`row-start-1 min-w-0 text-sm ${late ? 'text-right' : ''}`} style={{ gridColumn: late ? `1 / ${runs[runs.length - 1].to + 2}` : `${runs[0].from + 1} / -1` }}>
                  {to ? <Link href={to} className="block underline-offset-4 hover:underline">{title}</Link> : title}
                </div>
                {runs.map((r) => <span key={r.from} className="row-start-2 mx-0.5 h-2 rounded-full bg-brand-light" style={{ gridColumn: `${r.from + 1} / ${r.to + 2}` }} />)}
              </li>
            )
          })}
        </ul>
      </div>
    </section>
  )
}

const WEEKDAYS = ['อา.', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.']

function Panel({ title, href, empty, children }: { title: string; href: string | null; empty: string | null; children: React.ReactNode }) {
  return (
    <section className="min-w-0">
      <div className="flex items-baseline justify-between border-b-2 border-gray-900 pb-2">
        <h2 className="text-xl font-bold text-gray-900">{title}</h2>
        {href && <Link href={href} className="text-sm font-medium text-gray-600 underline-offset-4 hover:text-brand hover:underline">ดูทั้งหมด</Link>}
      </div>
      {empty ? <p className="py-10 text-sm text-gray-500">{empty}</p> : <div className="divide-y divide-gray-200">{children}</div>}
    </section>
  )
}

/** แถวในรายการ — กดได้เมื่อ role มีสิทธิ์เข้าหน้าปลายทาง */
function Row({ href, children }: { href: string | null; children: React.ReactNode }) {
  const cls = 'flex items-start gap-4 py-3.5'
  return href ? <Link href={href} className={`${cls} transition-colors hover:bg-gray-50`}>{children}</Link> : <div className={cls}>{children}</div>
}

const RowsSkeleton = () => (
  <div className="space-y-3 py-3.5">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-12 w-full rounded-lg" />)}</div>
)

export default function AdminDashboard() {
  const { role } = useAuth()
  // null = ยังโหลดอยู่ — แต่ละส่วนขึ้นทันทีที่ข้อมูลของตัวเองมา ไม่รอทั้งหน้า
  const [upcomingJobs, setUpcomingJobs] = useState<Job[] | null>(null)
  const [open, setOpen] = useState<Payment[] | null>(null)
  const [latest, setLatest] = useState<Payment[] | null>(null)
  const [freelancers, setFreelancers] = useState<Freelancer[] | null>(null)
  const [jobs, setJobs] = useState<Job[] | null>(null)
  const [payments, setPayments] = useState<Payment[] | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    Promise.all([
      getUpcomingJobs(format(new Date(), 'yyyy-MM-dd')).then(setUpcomingJobs),
      getOpenPayments().then(setOpen),
      getLatestPayments(5).then(setLatest),
      getFreelancers().then(setFreelancers),
    ])
      // ทั้ง collection (งานค้างวางบิล + ยอดสะสม) โหลดทีหลัง ไม่แย่งเน็ตกับของที่ต้องเห็นก่อน
      .then(() => Promise.all([getJobsWithBudget().then(setJobs), getPayments().then(setPayments)]))
      .catch((err) => { console.error(err); setFailed(true) })
  }, [])

  // โหลดไม่สำเร็จต้องบอก — ไม่งั้นการ์ดขึ้น 0 เหมือนไม่มีงานค้าง
  if (failed) {
    return (
      <div className="rounded-2xl border border-gray-200 bg-white px-5 py-16 text-center">
        <p className="font-semibold text-gray-900">โหลดข้อมูลไม่สำเร็จ</p>
        <button onClick={() => window.location.reload()} className="mt-3 text-sm font-medium text-brand hover:underline">ลองใหม่</button>
      </div>
    )
  }

  const to = (href: string) => (role && canAccessPath(role, href.split('?')[0]) ? href : null)
  const today = format(new Date(), 'yyyy-MM-dd')
  const pending = open?.filter((p) => p.status === 'pending')
  const approved = open?.filter((p) => p.status === 'approved')
  const unbilled = jobs?.filter((j) => needsBilling(j, today))
  const upcoming = upcomingJobs
    ?.filter((j) => j.date && !isPastJob(j, today) && j.status !== 'cancelled')
    .sort((a, b) => a.date.localeCompare(b.date))
  const jobsMap = new Map([...(upcomingJobs ?? []), ...(jobs ?? [])].map((j) => [j.id, j]))
  const freelancersMap = new Map((freelancers ?? []).map((f) => [f.id, f]))

  return (
    <div className="space-y-6 sm:space-y-10">
      <div className="flex items-end justify-between gap-4">
        <div>
          <p className="text-sm text-gray-600">{formatDateRuns([{ start: today, end: today }])}</p>
          <h1 className="text-3xl font-bold text-gray-900 sm:text-4xl">ภาพรวม</h1>
        </div>
        {to('/admin/jobs/new') && (
          <Link href="/admin/jobs/new" className="btn btn-primary shrink-0">
            <PlusIcon className="h-4 w-4" /> เพิ่มงาน
          </Link>
        )}
      </div>

      {!upcoming ? <Skeleton className="h-72 w-full rounded-2xl" /> : <Schedule jobs={upcoming} today={today} jobHref={(j) => to('/admin/jobs/new') && `/admin/jobs/new?id=${j.id}`} calendarHref={to('/admin/calendar')} />}

      <section>
        <h2 className="text-xl font-bold text-gray-900 max-sm:border-b-2 max-sm:border-gray-900 max-sm:pb-2 sm:mb-5">ต้องทำตอนนี้</h2>
        <div className="grid divide-y divide-gray-200 sm:grid-cols-3 sm:divide-x sm:divide-y-0">
          <TodoStep title="คำขอเบิกรออนุมัติ" count={pending?.length} unit="รายการ" amountLabel="ยอดโอน" amount={sumPayout(pending ?? [])} action="ตรวจและอนุมัติ" href={to('/admin/payments?status=pending')} />
          <TodoStep title="อนุมัติแล้ว รอโอน" count={approved?.length} unit="รายการ" amountLabel="ยอดโอน" amount={sumPayout(approved ?? [])} action="ไปจ่ายเงิน" href={to('/admin/payout')} />
          <TodoStep title="งานจบแล้ว รอวางบิล" count={unbilled?.length} unit="งาน" amountLabel="ราคาขาย" amount={round2((unbilled ?? []).reduce((s, j) => s + (j.budget ?? 0), 0))} action="ดูงานที่ค้าง" href={to('/admin/jobs?view=past&acct=todo')} />
        </div>
      </section>

      <div className="grid items-start gap-7 sm:gap-10 lg:grid-cols-2">
        <Panel title="งานที่จะถึง" href={to('/admin/jobs')} empty={upcoming?.length === 0 ? 'ยังไม่มีงานที่จะถึง' : null}>
          {!upcoming && <RowsSkeleton />}
          {upcoming?.slice(0, 5).map((job) => (
            <Row key={job.id} href={to('/admin/jobs/new') && `/admin/jobs/new?id=${job.id}`}>
              <div className="w-20 shrink-0"><JobDateBlock job={job} month /></div>
              <div className="min-w-0 flex-1">
                <p className="line-clamp-2 font-semibold leading-snug text-gray-900">{job.title}</p>
                {job.location && <p className="mt-0.5 truncate text-sm text-gray-500">{job.location}</p>}
              </div>
              <span className="shrink-0 pt-0.5"><JobStatusDot status={job.status} /></span>
            </Row>
          ))}
        </Panel>

        <Panel title="คำขอเบิกล่าสุด" href={to('/admin/payments?status=all')} empty={latest?.length === 0 ? 'ยังไม่มีการเบิกจ่าย' : null}>
          {!(latest && freelancers) && <RowsSkeleton />}
          {freelancers && latest?.map((p) => (
            <Row key={p.id} href={to(`/admin/payments?status=${p.status}`)}>
              {freelancersMap.has(p.freelancerId) && <FreelancerAvatar freelancer={freelancersMap.get(p.freelancerId)!} className="h-10 w-10 rounded-full text-base" />}
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold text-gray-900">{freelancersMap.get(p.freelancerId)?.name ?? p.freelancerName ?? '-'}</p>
                <p className="mt-0.5 truncate text-sm text-gray-500">{(p.jobId ? jobsMap.get(p.jobId)?.title : undefined) ?? p.workDescription ?? (jobs ? '-' : '…')}</p>
              </div>
              <div className="shrink-0 text-right">
                <p className="font-bold tabular-nums text-gray-900">{formatCurrency(paymentPayout(p))}</p>
                <PaymentStatusDot status={p.status} />
              </div>
            </Row>
          ))}
        </Panel>
      </div>

      {jobs && payments && freelancers && <p className="text-sm text-gray-500">
        งานทั้งหมด {jobs.length} งาน · ทีมงาน {freelancers.length} คน · โอนแล้วสะสม {formatCurrency(sumPayout(payments.filter((p) => p.status === 'paid')))}
      </p>}
    </div>
  )
}
