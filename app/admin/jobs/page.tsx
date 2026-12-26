'use client'

import { Fragment, Suspense, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import {
  PlusIcon,
  PaperAirplaneIcon,
  CheckBadgeIcon,
  PencilIcon,
  TrashIcon,
  MagnifyingGlassIcon,
  EyeIcon,
  EyeSlashIcon,
  MapPinIcon,
  CalendarDaysIcon,
} from '@heroicons/react/24/outline'
import ConfirmDialog from '@/components/ui/ConfirmDialog'
import FormListbox from '@/components/ui/FormListbox'
import FormDatePicker from '@/components/ui/FormDatePicker'
import { format, startOfMonth } from 'date-fns'
import { JobStatusDot } from '@/components/ui/StatusDot'
import JobDateBlock from '@/components/admin/JobDateBlock'
import {
  getJobsWithBudget,
  getUpcomingJobsWithBudget,
  updateJob,
  deleteJob,
} from '@/lib/firebase-utils'
import type { Job } from '@/lib/types'
import { THAI_MONTHS, formatCurrency, paymentCycleLabel, thaiMonthYearLabel, thaiYear } from '@/lib/utils'
import { jobDays } from '@/lib/job-dates'
import { Skeleton } from '@/components/ui/Skeleton'
import { getCalendarEntries, googleCalendarUrl, setGoogleAdded } from '@/lib/calendar'
import { getAccountingStatuses, setJobAccountingStatus, type AccountingStatusDef } from '@/lib/job-accounting'
import AccountingStatusMenu from '@/components/admin/AccountingStatusMenu'
import AccountingStatusManager from '@/components/admin/AccountingStatusManager'
import SendJobModal from '@/components/admin/SendJobModal'
import { GoogleAddedBadge } from '@/components/admin/GoogleCalendarButton'
import { safeMapUrl } from '@/lib/job-map'
import { isPastJob, needsBilling } from '@/lib/job-todo'
import ActionMenu from '@/components/ui/ActionMenu'
import CountTabs from '@/components/ui/CountTabs'
import LoadFailed from '@/components/ui/LoadFailed'

type DateMode = 'all' | 'month' | 'range'
type View = 'upcoming' | 'past' | 'all'

/** ค่าพิเศษของตัวกรองบัญชี (id สถานะจริงมาจาก settings — ใส่ __ กันชน) */
const ACCT_ALL = '__all'
const ACCT_TODO = '__todo'

export default function JobsPage() {
  // useSearchParams ใน static export ต้องอยู่ใต้ Suspense
  return <Suspense fallback={null}><JobsContent /></Suspense>
}

function JobsContent() {
  const params = useSearchParams()
  const [jobs, setJobs] = useState<Job[]>([])
  // full = งานครบทุกงานแล้ว · ก่อนหน้านั้นมีแค่งานที่จะถึง
  const [full, setFull] = useState(false)
  const [failed, setFailed] = useState(false)
  const loadSeq = useRef(0)
  // ที่แก้/ลบระหว่างรอรายการเต็ม (ซึ่งอาจอ่านก่อนแก้) → ทาทับอีกครั้งตอนมาถึง · null = ลบแล้ว
  const edits = useRef(new Map<string, Partial<Job> | null>())
  const withEdits = (list: Job[]) => list.flatMap((j) => {
    const e = edits.current.get(j.id)
    return e === null ? [] : [{ ...j, ...e }]
  })
  const patchJob = (id: string, patch: Partial<Job> | null) => {
    edits.current.set(id, patch && { ...edits.current.get(id), ...patch })
    setJobs(withEdits)
  }
  const [search, setSearch] = useState('')
  // กรองวันงาน — ตั้งต้น = ทั้งหมด (เหมือนเดิม)
  const today = new Date()
  const [dateMode, setDateMode] = useState<DateMode>('all')
  const [fMonth, setFMonth] = useState(today.getMonth() + 1)
  const [fYear, setFYear] = useState(today.getFullYear())
  const [rangeFrom, setRangeFrom] = useState(() => format(startOfMonth(today), 'yyyy-MM-dd'))
  const [rangeTo, setRangeTo] = useState('')

  const [deleteJobId, setDeleteJobId] = useState<string | null>(null)
  const [sendJob, setSendJob] = useState<Job | null>(null)
  const [doneJob, setDoneJob] = useState<Job | null>(null)
  // jobId → เวลาที่กดลง Google Calendar (ป้าย) — อ่านจากปฏิทินงาน โหลดไม่ได้ก็แค่ไม่มีป้าย
  const [googleAdded, setGoogleAddedMap] = useState<Map<string, string>>(new Map())
  const markGoogle = (jobId: string, at: string | undefined) => setGoogleAddedMap((m) => {
    const n = new Map(m)
    if (at) n.set(jobId, at); else n.delete(jobId)
    return n
  })

  // สถานะทางบัญชี — รายการ/สีแก้ได้ (settings/jobAccounting) · ค่าของงานอยู่ใน jobFinance (มากับ getJobsWithBudget)
  const [acctStatuses, setAcctStatuses] = useState<AccountingStatusDef[]>([])
  const [acctFilter, setAcctFilter] = useState(params.get('acct') === 'todo' ? ACCT_TODO : ACCT_ALL) // '' = ไม่ระบุ
  const [view, setView] = useState<View>(params.get('view') === 'past' ? 'past' : params.get('view') === 'upcoming' ? 'upcoming' : 'all')
  const [managing, setManaging] = useState(false)
  useEffect(() => {
    getAccountingStatuses().then(setAcctStatuses).catch((e) => console.error(e))
  }, [])
  const acctOf = (j: Job) => (j.accountingStatus && acctStatuses.some((s) => s.id === j.accountingStatus) ? j.accountingStatus : '')
  const acctUsage = new Map<string, number>()
  for (const j of jobs) acctUsage.set(acctOf(j), (acctUsage.get(acctOf(j)) ?? 0) + 1)

  const handleAccountingStatus = async (job: Job, id: string) => {
    const prev = job.accountingStatus
    patchJob(job.id, { accountingStatus: id || undefined })
    try {
      await setJobAccountingStatus(job.id, id)
    } catch (e) {
      console.error(e)
      patchJob(job.id, { accountingStatus: prev })
    }
  }

  useEffect(() => {
    getCalendarEntries()
      .then((list) => setGoogleAddedMap(new Map(list.filter((e) => e.jobId && e.googleAddedAt).map((e) => [e.jobId!, e.googleAddedAt!]))))
      .catch(() => {})
  }, [])

  const loadJobs = async () => {
    const seq = ++loadSeq.current
    setFailed(false)
    try {
      // งานที่จะถึงก่อน (น้อย เร็ว) แล้วรายการเต็มตามมา
      const next = await getUpcomingJobsWithBudget(format(new Date(), 'yyyy-MM-dd'))
      if (seq !== loadSeq.current) return
      setJobs(withEdits(next))
      const all = await getJobsWithBudget()
      if (seq !== loadSeq.current) return
      setJobs(withEdits(all))
      setFull(true)
    } catch (e) {
      console.error(e)
      if (seq === loadSeq.current) setFailed(true)
    }
  }

  useEffect(() => {
    loadJobs()
  }, [])

  const handleDelete = async (id: string) => {
    await deleteJob(id)
    patchJob(id, null)
  }

  // toggle แสดง/ซ่อนใน LIFF (default = true ถ้าไม่เคยตั้งค่า)
  const handleToggleShowInLiff = async (job: Job) => {
    const current = job.showInLiff !== false  // undefined → treated as true
    const next = !current
    // optimistic update
    patchJob(job.id, { showInLiff: next })
    try {
      await updateJob(job.id, { showInLiff: next })
    } catch {
      // rollback ถ้า error
      patchJob(job.id, { showInLiff: current })
    }
  }

  // ช่วงที่กรอง (รวม 2 ปลาย) — null = ไม่กรอง · เลือกกลับด้านก็สลับให้
  const dateRange: [string, string] | null = (() => {
    if (dateMode === 'all') return null
    if (dateMode === 'month') {
      const ym = `${fYear}-${String(fMonth).padStart(2, '0')}`
      return [`${ym}-01`, `${ym}-31`]
    }
    const a = rangeFrom || '0000-01-01'
    const b = rangeTo || '9999-12-31'
    return a <= b ? [a, b] : [b, a]
  })()
  // งานหลายวัน/เว้นวัน: มีวันทำงานจริงวันใดวันหนึ่งในช่วง = ผ่าน · งานไม่มีวัน = ไม่ผ่านเมื่อกรองวัน
  const inDateRange = (j: Job) => !dateRange || (!!j.date && jobDays(j).some((d) => d >= dateRange[0] && d <= dateRange[1]))
  const years = [...new Set([today.getFullYear(), ...jobs.map((j) => Number(j.date?.slice(0, 4))).filter((y) => y > 2000)])].sort((a, b) => b - a)

  const todayStr = format(today, 'yyyy-MM-dd')
  const q = search.trim().toLowerCase()
  const matchAcct = (j: Job) =>
    acctFilter === ACCT_ALL || (acctFilter === ACCT_TODO ? needsBilling(j, todayStr) : acctOf(j) === acctFilter)
  // ผ่านตัวกรองแล้ว แต่ยังไม่แยกแท็บ — จำนวนบนแท็บจึงตรงกับที่เห็นเสมอ
  const matched = jobs.filter((j) =>
    matchAcct(j) && inDateRange(j) &&
    [j.title, j.location, j.clientName, j.docNumber ?? ''].some((t) => t.toLowerCase().includes(q)))
  // วันที่ใช้เรียง/จัดเดือน = วันเริ่ม · งานที่ยังดำเนินอยู่นับเป็นวันนี้ จะได้ไม่แยกเดือนเดิมเป็น 2 ช่วง · ไม่ระบุวัน = ไกลสุด
  const sortDay = (j: Job) => (!j.date ? '9999' : !isPastJob(j, todayStr) && j.date < todayStr ? todayStr : j.date)
  const byDay = (a: Job, b: Job) => sortDay(a).localeCompare(sortDay(b)) || (a.date || '').localeCompare(b.date || '')
  const past = matched.filter((j) => isPastJob(j, todayStr)).sort((a, b) => byDay(b, a))
  const upcoming = matched.filter((j) => !isPastJob(j, todayStr)).sort(byDay)
  // "ทั้งหมด" = ทิศเดียว ใหม่สุดไปเก่าสุด · "ที่จะถึง" = ใกล้ถึงก่อน
  const visible = view === 'past' ? past : view === 'upcoming' ? upcoming : [...upcoming].reverse().concat(past)
  // จุดที่งานเริ่มเป็น "จบแล้ว" ในแท็บทั้งหมด — คั่นด้วยเส้นบอกวันนี้
  const firstPastId = view === 'all' && upcoming.length > 0 ? past[0]?.id : undefined
  const filtering = !!q || dateMode !== 'all' || acctFilter !== ACCT_ALL
  const clearFilters = () => { setSearch(''); setDateMode('all'); setAcctFilter(ACCT_ALL) }

  const n = (count: number) => (full ? ` (${count})` : '')
  const acctOptions = [
    { value: ACCT_ALL, label: 'บัญชี: ทั้งหมด' },
    { value: ACCT_TODO, label: `จบแล้ว รอวางบิล${n(jobs.filter((j) => needsBilling(j, todayStr)).length)}` },
    ...acctStatuses.map((st) => ({ value: st.id, label: `${st.label}${n(acctUsage.get(st.id) ?? 0)}` })),
    ...((acctUsage.get('') ?? 0) > 0 ? [{ value: '', label: `ไม่ระบุ (${acctUsage.get('')})` }] : []),
  ]

  // แบ่งตามเดือนตามลำดับที่เรียงไว้แล้ว
  const months: { key: string; jobs: Job[] }[] = []
  for (const j of visible) {
    const key = j.date ? sortDay(j).slice(0, 7) : ''
    const last = months[months.length - 1]
    if (last && last.key === key) last.jobs.push(j)
    else months.push({ key, jobs: [j] })
  }
  const monthTitle = (key: string) => (key ? thaiMonthYearLabel(Number(key.slice(0, 4)), Number(key.slice(5, 7))) : 'ยังไม่ระบุวัน')

  return (
    <div className="space-y-4 sm:space-y-6">
      <div className="flex items-end justify-between gap-4">
        <h1 className="text-3xl font-bold text-gray-900 sm:text-4xl">งานถ่ายทอดสด</h1>
        <Link
          href="/admin/jobs/new"
          className="btn btn-primary shrink-0"
        >
          <PlusIcon className="h-4 w-4" /> เพิ่มงาน
        </Link>
      </div>

      <CountTabs
        label="ช่วงเวลาของงาน"
        value={view}
        onChange={setView}
        tabs={[
          { value: 'all', label: 'ทั้งหมด', count: full ? matched.length : undefined },
          { value: 'upcoming', label: 'ที่จะถึง', count: full ? upcoming.length : undefined },
          { value: 'past', label: 'จบแล้ว', count: full ? past.length : undefined },
        ]}
      />

      {/* ตัวกรอง */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:w-auto sm:min-w-60 sm:flex-1">
          <MagnifyingGlassIcon className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="ค้นหางาน"
            placeholder="ค้นหาชื่องาน สถานที่ ลูกค้า เลขเอกสาร"
            className="field pl-9 pr-3"
          />
        </div>
        <FormListbox
          value={dateMode}
          onChange={(v) => setDateMode(v as DateMode)}
          options={[{ value: 'all', label: 'วันงาน: ทั้งหมด' }, { value: 'month', label: 'รายเดือน' }, { value: 'range', label: 'ช่วงวันที่' }]}
          buttonClassName="w-40"
        />
        <FormListbox value={acctFilter} onChange={setAcctFilter} options={acctOptions} placeholder="ไม่ระบุ" buttonClassName="w-44" optionsClassName="min-w-60" />
        {dateMode === 'month' && (
          <>
            <FormListbox
              value={String(fMonth)}
              onChange={(v) => setFMonth(Number(v))}
              options={THAI_MONTHS.map((m, i) => ({ value: String(i + 1), label: m }))}
              buttonClassName="w-36"
            />
            <FormListbox
              value={String(fYear)}
              onChange={(v) => setFYear(Number(v))}
              options={years.map((y) => ({ value: String(y), label: String(thaiYear(y)) }))}
              buttonClassName="w-24"
            />
          </>
        )}
        {dateMode === 'range' && (
          <>
            <FormDatePicker value={rangeFrom} onChange={setRangeFrom} placeholder="ตั้งแต่วันที่" allowClear buttonClassName="w-44" />
            <span className="text-sm text-gray-500">ถึง</span>
            <FormDatePicker value={rangeTo} onChange={setRangeTo} placeholder="ถึงวันที่" allowClear buttonClassName="w-44" />
          </>
        )}
        {filtering && <button onClick={clearFilters} className="px-2 py-2 text-sm font-medium text-brand hover:underline">ล้างตัวกรอง</button>}
      </div>

      {/* รายการงาน แบ่งตามเดือน — จอเล็กซ้อนลง ไม่ต้องเลื่อนแนวนอน */}
      {full && visible.length === 0 ? (
        <div className="border-t-2 border-gray-900 py-16 text-center text-gray-500">
          <p className="text-lg font-semibold text-gray-900">ไม่พบงาน</p>
          {filtering
            ? <button onClick={clearFilters} className="mt-1 text-sm font-medium text-brand hover:underline">ล้างตัวกรอง</button>
            : <p className="mt-1 text-sm">กด “เพิ่มงาน” เพื่อเริ่ม</p>}
        </div>
      ) : months.map((month, mi) => (
        <section key={`${month.key}-${mi}`} className="!mt-6 lg:!mt-8">
          <div className="flex items-baseline justify-between border-b-2 border-gray-900 pb-1.5">
            <h2 className="text-xl font-bold text-gray-900">{monthTitle(month.key)}</h2>
            <p className="text-sm text-gray-600">{month.jobs.length} งาน</p>
          </div>
          <ul className="divide-y divide-gray-200">
            {month.jobs.map((job) => {
              const showing = job.showInLiff !== false
              const ended = isPastJob(job, todayStr) || job.status === 'completed'
              const cancelled = job.status === 'cancelled'
              const mapUrl = safeMapUrl(job.mapUrl)
              return (
                <Fragment key={job.id}>
                {job.id === firstPastId && (
                  <li className="pointer-events-none relative -mt-[11px] flex h-5 items-center first:mt-1.5 !border-y-0 text-sm font-semibold text-brand">
                    <span aria-hidden className="h-px flex-1 bg-brand" /><span className="bg-white px-3">วันนี้ · ด้านล่างจบแล้ว</span><span aria-hidden className="h-px flex-1 bg-brand" />
                  </li>
                )}
                <li className="relative grid grid-cols-[4.25rem_minmax(0,1fr)_auto] gap-x-4 py-4 transition-colors hover:bg-gray-50/70 lg:grid-cols-[6rem_minmax(0,1fr)_170px_120px_180px] lg:gap-x-5 lg:py-3">
                  <div className={cancelled ? 'opacity-50' : ''}><JobDateBlock job={job} /></div>

                  <div className={`col-span-2 min-w-0 pr-10 lg:col-span-1 lg:pr-0 ${cancelled ? 'opacity-60' : ''}`}>
                    <Link href={`/admin/jobs/new?id=${job.id}`} className="line-clamp-2 text-base font-semibold leading-snug text-gray-900 transition-colors hover:text-brand">
                      {job.title}
                    </Link>
                    {/* มือถือ: ลูกค้า + สถานที่อยู่บรรทัดเดียวกัน ยาวเกินค่อยขึ้นบรรทัดใหม่ */}
                    <div className="mt-0.5 flex flex-wrap gap-x-2 text-sm lg:block">
                    <p className="text-gray-600">{job.clientName || 'ไม่ระบุลูกค้า'}{job.docNumber && ` · ${job.docNumber}`}</p>
                    <div className={`min-w-0 text-gray-500 ${!mapUrl && !job.location ? 'max-lg:hidden' : ''}`}>
                      {mapUrl ? (
                        <a href={mapUrl} target="_blank" rel="noopener noreferrer" title="เปิด Google Maps" className="inline-flex max-w-full items-start gap-1 hover:text-brand">
                          <MapPinIcon className="mt-0.5 h-4 w-4 shrink-0" /><span className="line-clamp-2">{job.location || 'แผนที่'}</span>
                        </a>
                      ) : <span className="inline-flex max-w-full items-start gap-1">{job.location && <MapPinIcon className="mt-0.5 h-4 w-4 shrink-0" />}<span className="line-clamp-2">{job.location || 'ไม่ระบุสถานที่'}</span></span>}
                    </div>
                    </div>
                    {!showing && <p className="mt-1 flex items-center gap-1 text-sm text-gray-500"><EyeSlashIcon className="h-4 w-4" /> ซ่อนจากทีมงาน</p>}
                  </div>

                  {/* มือถือ: ซ้าย = สถานะ/ยอดเงิน, ขวา = สถานะบัญชี/ปุ่ม ชิดขอบเดียวกันทุกแถว */}
                  <div className="col-span-2 col-start-2 mt-2.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 lg:col-span-1 lg:col-start-auto lg:mt-0.5 lg:flex-col lg:items-start lg:justify-start">
                    <span className="flex items-center gap-1.5">
                      <JobStatusDot status={job.status} />
                      {/* มือถือ: ไอคอนอย่างเดียว ไม่ให้แถวล้นเมื่อชื่อสถานะบัญชียาว */}
                      {googleAdded.get(job.id) && <CalendarDaysIcon role="img" aria-label="ลง Google Calendar แล้ว" className="h-4 w-4 shrink-0 text-green-600 lg:hidden" />}
                      <span className="max-lg:hidden"><GoogleAddedBadge addedAt={googleAdded.get(job.id)} /></span>
                    </span>
                    <AccountingStatusMenu
                      statuses={acctStatuses}
                      value={acctOf(job)}
                      onChange={(id) => handleAccountingStatus(job, id)}
                      onManage={() => setManaging(true)}
                    />
                  </div>

                  <div className="col-start-2 mt-2.5 min-w-0 self-center lg:col-start-auto lg:mt-0 lg:self-start lg:text-right">
                    <p className={`text-base font-bold leading-tight tabular-nums lg:text-lg ${job.budget ? 'text-gray-900' : 'text-gray-400'}`}>{formatCurrency(job.budget ?? 0)}</p>
                    {job.paymentCycle && <p className="text-xs leading-tight text-gray-500"><span className="lg:hidden">{paymentCycleLabel(job.paymentCycle, true)}</span><span className="max-lg:hidden">{paymentCycleLabel(job.paymentCycle)}</span></p>}
                  </div>

                  <div className="mt-2.5 flex items-center justify-end gap-1 self-center lg:mt-0 lg:self-start">
                    {cancelled ? <span /> : (
                      <button
                        onClick={() => (ended ? setDoneJob(job) : setSendJob(job))}
                        title={ended ? 'แจ้งทีมงานให้เบิกเงินทาง LINE' : 'ส่งรายละเอียดงานให้ทีมงานทาง LINE'}
                        className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg border border-gray-200 bg-white px-3 text-sm font-medium text-gray-700 transition-colors hover:border-brand hover:text-brand"
                      >
                        {ended ? <CheckBadgeIcon className="h-4 w-4" /> : <PaperAirplaneIcon className="h-4 w-4" />}
                        {ended ? 'แจ้งเบิกเงิน' : 'ส่งรายละเอียด'}
                      </button>
                    )}
                    <div className="absolute -right-2 top-2.5 lg:static">
                      <ActionMenu
                        label={`คำสั่งเพิ่มเติมของ ${job.title}`}
                        items={[
                          { label: 'แก้ไขงาน', icon: PencilIcon, href: `/admin/jobs/new?id=${job.id}` },
                          ...(ended || cancelled ? [{ label: 'ส่งรายละเอียดทาง LINE', icon: PaperAirplaneIcon, onClick: () => setSendJob(job) }] : []),
                          ...(!ended && !cancelled ? [{ label: 'งานเสร็จแล้ว แจ้งเบิกเงิน', icon: CheckBadgeIcon, onClick: () => setDoneJob(job) }] : []),
                          ...(job.date ? [{
                            label: googleAdded.get(job.id) ? 'เปิด Google Calendar อีกครั้ง' : 'เพิ่มลง Google Calendar',
                            icon: CalendarDaysIcon, href: googleCalendarUrl(job), external: true,
                            onClick: () => { setGoogleAdded(job.id, true).then((at) => markGoogle(job.id, at)).catch((e) => console.error(e)) },
                          }] : []),
                          { label: showing ? 'ซ่อนจากทีมงาน' : 'แสดงให้ทีมงานเห็น', icon: showing ? EyeSlashIcon : EyeIcon, onClick: () => handleToggleShowInLiff(job) },
                          { label: 'ลบงาน', icon: TrashIcon, danger: true, onClick: () => setDeleteJobId(job.id) },
                        ]}
                      />
                    </div>
                  </div>
                </li>
                </Fragment>
              )
            })}
          </ul>
        </section>
      ))}

      {/* ยังมาไม่ครบ — บอกท้ายรายการ ไม่ให้เข้าใจว่ามีเท่านี้ */}
      {failed ? (
        <LoadFailed onRetry={() => loadJobs()} label={jobs.length ? 'โหลดงานที่เหลือไม่สำเร็จ' : undefined} />
      ) : !full && (
        <div aria-label="กำลังโหลดงาน" className="!mt-6 space-y-6 border-t-2 border-gray-900 pt-5">
          {Array.from({ length: visible.length ? 2 : 5 }).map((_, i) => (
            <div key={i} className="flex gap-6"><Skeleton className="h-10 w-16 rounded-md" /><div className="flex-1 space-y-2"><Skeleton className="h-4 w-2/3 rounded-md" /><Skeleton className="h-3 w-1/3 rounded-md" /></div></div>
          ))}
        </div>
      )}

      {/* จำนวนงานต่อสถานะต้องครบก่อน (ใช้เตือนตอนลบสถานะ) */}
      {managing && full && (
        <AccountingStatusManager
          statuses={acctStatuses}
          usage={acctUsage}
          onClose={() => setManaging(false)}
          onSaved={(list) => {
            setAcctStatuses(list)
            if (acctFilter && !acctFilter.startsWith('__') && !list.some((x) => x.id === acctFilter)) setAcctFilter(ACCT_ALL)
            setManaging(false)
          }}
        />
      )}

      {sendJob && <SendJobModal job={sendJob} onClose={() => setSendJob(null)} />}
      {doneJob && (
        <SendJobModal
          mode="completed"
          job={doneJob}
          onClose={() => setDoneJob(null)}
          onJobChanged={(patch) => patchJob(doneJob.id, patch)}
        />
      )}

      {/* Delete Dialog */}
      <ConfirmDialog
        isOpen={!!deleteJobId}
        onClose={() => setDeleteJobId(null)}
        onConfirm={() => deleteJobId && handleDelete(deleteJobId)}
        title="ลบงาน"
        message="ต้องการลบงานนี้ใช่หรือไม่? ข้อมูลจะถูกลบถาวร"
        confirmLabel="ลบ"
        danger
      />

    </div>
  )
}

