'use client'

import FormCheckbox from '@/components/ui/FormCheckbox'
import { Suspense, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { usePathname, useSearchParams } from 'next/navigation'
import {
  ChevronLeftIcon, ChevronRightIcon, EllipsisHorizontalIcon, PlusIcon, VideoCameraIcon, PencilSquareIcon, TrashIcon, CheckIcon, MagnifyingGlassIcon, MapPinIcon,
} from '@heroicons/react/24/outline'
import SendJobModal from '@/components/admin/SendJobModal'
import GoogleCalendarButton, { GoogleAddedBadge } from '@/components/admin/GoogleCalendarButton'
import { JobStatusDot } from '@/components/ui/StatusDot'
import JobDateBlock from '@/components/admin/JobDateBlock'
import { jobSearchText, matchesJobQuery } from '@/components/ui/JobSelect'
import Modal from '@/components/ui/Modal'
import FormDatePicker from '@/components/ui/FormDatePicker'
import { Skeleton } from '@/components/ui/Skeleton'
import { getJobsWithBudget } from '@/lib/firebase-utils'
import { getAccountingStatuses, setJobAccountingStatus, type AccountingStatusDef } from '@/lib/job-accounting'
import AccountingStatusMenu, { AccountingPill } from '@/components/admin/AccountingStatusMenu'
import {
  CALENDAR_COLORS, addCalendarEntry, addJobToCalendar, deleteCalendarEntry, setGoogleAdded, getCalendarEntries, updateCalendarEntry,
} from '@/lib/calendar'
import { THAI_MONTHS, formatDate, jobStatusColor, jobStatusLabel, thaiYear } from '@/lib/utils'
import { formatJobDates, jobDateRuns } from '@/lib/job-dates'
import type { CalendarEntry, Job } from '@/lib/types'
import { safeMapUrl } from '@/lib/job-map'
import { useAuth } from '@/lib/auth-context'
import { canAccessPath } from '@/lib/roles'

const WEEKDAYS = ['อา.', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.']
const MAX_CHIPS = 3
/**
 * ระยะแถบงานในตาราง (ตัวแปร CSS เพราะจอเล็กกับจอใหญ่ต่างกัน)
 * มือถือ = ขีดสีบางไม่มีชื่อ (ช่องวันแคบเกินอ่าน) · จอใหญ่ = แถบมีชื่องาน
 */
const LANE_VARS = '[--lane-top:34px] [--lane-h:9px] [--bar-h:6px] sm:[--lane-top:38px] sm:[--lane-h:27px] sm:[--bar-h:24px]'
/** พื้นอ่อนจากสีของรายการ (--c) ตัวหนังสือเข้ม — อ่านออกทุกสีที่ตั้งไว้ */
const SOFT_BG = 'color-mix(in srgb, var(--c) 16%, #fff)'
const colorVar = (color?: string) => ({ ['--c' as string]: color ?? 'var(--brand)' })

interface Segment { item: Item; c0: number; c1: number; lane: number; contLeft: boolean; contRight: boolean }

/**
 * ตัดรายการเป็นท่อนละสัปดาห์แล้วจัดเลน — งานหลายวันเป็นแถบเดียวพาดข้ามช่องวัน (ขึ้นสัปดาห์ใหม่ = ท่อนใหม่)
 * เรียง: เริ่มก่อน → ยาวกว่า → งานก่อนโน้ต แล้วใส่เลนแรกที่ว่าง (แถบเดิมจึงอยู่เลนเดิมตลอดสัปดาห์)
 */
function weekSegments(week: string[], items: Item[]): Segment[] {
  const ws = week[0], we = week[6]
  const segs = items
    .filter((it) => it.start <= we && it.end >= ws)
    .map((it) => ({
      item: it,
      c0: it.start < ws ? 0 : week.indexOf(it.start),
      c1: it.end > we ? 6 : week.indexOf(it.end),
      lane: 0,
      contLeft: it.start < ws,
      contRight: it.end > we,
    }))
    .sort((a, b) => a.c0 - b.c0 || (b.c1 - b.c0) - (a.c1 - a.c0) || (a.item.job ? 0 : 1) - (b.item.job ? 0 : 1) || a.item.title.localeCompare(b.item.title))
  const laneEnd: number[] = []
  for (const sg of segs) {
    let l = laneEnd.findIndex((end) => end < sg.c0)
    if (l < 0) { l = laneEnd.length; laneEnd.push(sg.c1) } else laneEnd[l] = sg.c1
    sg.lane = l
  }
  return segs
}
const inputCls = 'field'

function ymd(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** รายการที่โชว์บนปฏิทิน — งานอ่านชื่อ/วันจาก jobs สด โน้ตใช้ค่าของตัวเอง */
interface Item {
  /** entry.id + ช่วงที่ — งานเว้นวัน (22–23, 25) = 1 รายการต่อช่วงวันติดกัน */
  key: string
  entry: CalendarEntry
  job?: Job
  title: string
  start: string
  end: string
  /** สีแถบ — undefined = สีแบรนด์ (งานที่ไม่ได้ตั้งสี) */
  color?: string
}

function toItems(entry: CalendarEntry, jobs: Map<string, Job>): Item[] {
  if (entry.type === 'job') {
    const job = entry.jobId ? jobs.get(entry.jobId) : undefined
    if (!job?.date) return [] // งานถูกลบ/ไม่มีวัน — ไม่โชว์บนตาราง (ยังลบออกได้จากรายการด้านล่าง)
    return jobDateRuns(job).map((r, i) => ({ key: `${entry.id}#${i}`, entry, job, title: job.title, start: r.start, end: r.end }))
  }
  if (!entry.date) return []
  return [{ key: entry.id, entry, title: entry.title || 'โน้ต', start: entry.date, end: entry.endDate && entry.endDate > entry.date ? entry.endDate : entry.date }]
}

type Editing =
  | { kind: 'note'; entry?: CalendarEntry; date: string }
  | { kind: 'job'; entry: CalendarEntry }

/**
 * ปฏิทินงาน — ดึงงานจาก "งานถ่ายทอดสด" มาวางบนปฏิทิน (เลือกเองว่างานไหนขึ้น) + โน้ตอิสระ
 * กดวันว่าง = เพิ่มโน้ตวันนั้น · กดรายการ = แก้โน้ต/เอาออก
 */
export default function CalendarPage() {
  return (
    <Suspense fallback={<Skeleton className="h-[480px] w-full rounded-xl" />}>
      <CalendarView />
    </Suspense>
  )
}

function CalendarView() {
  const today = ymd(new Date())
  // เดือนที่ดูอยู่อยู่ใน URL (?m=YYYY-MM) — เปิดงานแล้วย้อนกลับมาได้เดือนเดิม
  const pathname = usePathname()
  const monthParam = useSearchParams().get('m')
  const cursor = useMemo(() => {
    const hit = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(monthParam ?? '')
    if (hit) return { y: Number(hit[1]), m: Number(hit[2]) - 1 }
    const d = new Date()
    return { y: d.getFullYear(), m: d.getMonth() }
  }, [monthParam])
  const setCursor = (d: Date) => window.history.replaceState(null, '', `${pathname}?m=${ymd(d).slice(0, 7)}`)
  const { role } = useAuth()
  const [jobs, setJobs] = useState<Job[]>([])
  const [entries, setEntries] = useState<CalendarEntry[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [showPicker, setShowPicker] = useState(false)
  const [editing, setEditing] = useState<Editing | null>(null)
  const [dayOpen, setDayOpen] = useState<string | null>(null)
  const [sendJob, setSendJob] = useState<Job | null>(null)
  const [acctStatuses, setAcctStatuses] = useState<AccountingStatusDef[]>([])

  useEffect(() => {
    Promise.all([getJobsWithBudget(), getCalendarEntries(), getAccountingStatuses().catch(() => [])])
      .then(([j, e, st]) => { setJobs(j); setEntries(e); setAcctStatuses(st) })
      .catch((e) => { console.error(e); setError('โหลดปฏิทินไม่สำเร็จ') })
      .finally(() => setLoading(false))
  }, [])

  const jobById = useMemo(() => new Map(jobs.map((j) => [j.id, j])), [jobs])
  const items = useMemo(() => {
    const acct = new Map(acctStatuses.map((st) => [st.id, st.color]))
    return entries.flatMap((e) => toItems(e, jobById)).map((it) => ({
      ...it,
      // งาน = สีของสถานะบัญชี (ไม่ระบุ = สีแบรนด์) · โน้ต = สีที่เลือก
      color: it.job ? acct.get(it.job.accountingStatus ?? '') : it.entry.color ?? CALENDAR_COLORS[0].value,
    }))
  }, [entries, jobById, acctStatuses])

  const changeAccounting = async (job: Job, id: string) => {
    const prev = job.accountingStatus
    const put = (v: string | undefined) => setJobs((list) => list.map((j) => (j.id === job.id ? { ...j, accountingStatus: v } : j)))
    put(id || undefined)
    try { await setJobAccountingStatus(job.id, id) } catch (e) { console.error(e); put(prev) }
  }
  const orphans = entries.filter((e) => e.type === 'job' && !(e.jobId && jobById.get(e.jobId)?.date))

  // เฉพาะสัปดาห์ที่มีวันของเดือนนี้ (4–6 แถว) เริ่มวันอาทิตย์
  const first = new Date(cursor.y, cursor.m, 1)
  const gridStart = new Date(cursor.y, cursor.m, 1 - first.getDay())
  const days = Array.from({ length: 42 }, (_, i) => ymd(new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + i)))
  const monthKey = `${cursor.y}-${String(cursor.m + 1).padStart(2, '0')}`
  const weeks = Array.from({ length: 6 }, (_, w) => days.slice(w * 7, w * 7 + 7)).filter((week) => week.some((d) => d.slice(0, 7) === monthKey))
  const onDay = (day: string) => items
    .filter((it) => it.start <= day && day <= it.end)
    .sort((a, b) => (a.entry.type === b.entry.type ? a.start.localeCompare(b.start) : a.entry.type === 'job' ? -1 : 1))
  // รายการของเดือน — งานเว้นวันโชว์ครั้งเดียว (ช่วงแรกที่อยู่ในเดือนนี้)
  const monthItems = items
    .filter((it) => it.start.slice(0, 7) <= monthKey && it.end.slice(0, 7) >= monthKey)
    .filter((it, i, arr) => arr.findIndex((x) => x.entry.id === it.entry.id) === i)
    .sort((a, b) => a.start.localeCompare(b.start))

  const shift = (n: number) => setCursor(new Date(cursor.y, cursor.m + n, 1))

  const onSaved = (e: CalendarEntry) => setEntries((list) => (list.some((x) => x.id === e.id) ? list.map((x) => (x.id === e.id ? e : x)) : [...list, e]))
  const onRemoved = (id: string) => setEntries((list) => list.filter((x) => x.id !== id))
  /** งาน → หน้างานนั้น · โน้ต หรือ role ที่เข้าหน้างานไม่ได้ → เปิดหน้าต่างเหมือนเดิม */
  const jobHref = (it: Item) => (it.job && role && canAccessPath(role, '/admin/jobs/new') ? `/admin/jobs/new?id=${it.job.id}&from=calendar&m=${monthKey}` : undefined)
  const openItem = (it: Item) => setEditing(it.entry.type === 'job' ? { kind: 'job', entry: it.entry } : { kind: 'note', entry: it.entry, date: it.start })

  /** มือถือ: วันที่มีรายการ → เปิดรายการของวัน (ขีดสีกดไม่ถนัด) · นอกนั้น = เพิ่มโน้ต */
  const pressDay = (day: string) => {
    if (!window.matchMedia('(min-width: 640px)').matches && onDay(day).length > 0) setDayOpen(day)
    else setEditing({ kind: 'note', date: day })
  }

  return (
    <div className="space-y-5">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div className="max-sm:w-full">
          <p className="text-sm text-gray-500">ปฏิทินงาน</p>
          <div className="mt-0.5 flex items-center gap-x-4 max-sm:justify-between">
            <h1 className="whitespace-nowrap text-2xl font-bold text-gray-900 sm:min-w-[17rem] sm:text-4xl">{THAI_MONTHS[cursor.m]} <span className="font-normal text-gray-500">{thaiYear(cursor.y)}</span></h1>
            <div className="flex h-10 items-stretch overflow-hidden rounded-xl text-sm font-medium text-gray-700 ring-1 ring-inset ring-gray-200">
              <button onClick={() => shift(-1)} aria-label="เดือนก่อน" className="flex w-10 items-center justify-center hover:bg-gray-100"><ChevronLeftIcon className="h-5 w-5" /></button>
              <button onClick={() => setCursor(new Date())} className="border-x border-gray-200 px-3.5 hover:bg-gray-100">วันนี้</button>
              <button onClick={() => shift(1)} aria-label="เดือนถัดไป" className="flex w-10 items-center justify-center hover:bg-gray-100"><ChevronRightIcon className="h-5 w-5" /></button>
            </div>
          </div>
        </div>
        <div className="flex gap-2 max-sm:w-full max-sm:[&>button]:flex-1">
          <button onClick={() => setEditing({ kind: 'note', date: today })} className="btn btn-line">
            <PencilSquareIcon className="w-4 h-4" /> เพิ่มโน้ต
          </button>
          <button onClick={() => setShowPicker(true)} className="btn btn-primary">
            <PlusIcon className="w-4 h-4" /> เพิ่มงานลงปฏิทิน
          </button>
        </div>
      </div>

      {error && <p className="text-sm text-red-600">{error}</p>}

      {/* จอกว้าง: ตารางซ้าย รายการของเดือนขวา · จอเล็ก: ซ้อนลง */}
      <div className="gap-8 space-y-8 xl:grid xl:grid-cols-[minmax(0,1fr)_20rem] xl:items-start xl:space-y-0">
      <div>
        {loading ? (
          <Skeleton className="h-[420px] w-full rounded-2xl sm:h-[640px]" />
        ) : (
          <div className={`overflow-hidden rounded-2xl bg-white ring-1 ring-gray-200 max-sm:-mx-1 ${LANE_VARS}`}>
            <div className="grid grid-cols-7 border-b border-gray-200">
              {WEEKDAYS.map((w, i) => (
                <div key={w} className={`py-2.5 text-center text-xs font-semibold sm:px-3 sm:text-left sm:text-sm ${i === 0 || i === 6 ? 'bg-gray-50 text-gray-500' : 'text-gray-700'}`}>{w}</div>
              ))}
            </div>
            {weeks.map((week) => {
              const segs = weekSegments(week, items)
              return (
                <div key={week[0]} className="relative grid grid-cols-7 border-b border-gray-200 last:border-b-0">
                  {week.map((day, weekday) => {
                    const inMonth = day.slice(0, 7) === monthKey
                    const hidden = segs.filter((sg) => sg.lane >= MAX_CHIPS && sg.c0 <= weekday && weekday <= sg.c1).length
                    return (
                      <div
                        key={day}
                        onClick={() => pressDay(day)}
                        className={`group min-h-[68px] cursor-pointer border-r border-gray-100 p-1 transition-colors sm:min-h-[128px] sm:p-1.5 ${weekday === 6 ? 'border-r-0' : ''} ${day === today ? 'bg-brand-soft' : weekday === 0 || weekday === 6 ? 'bg-gray-50 hover:bg-gray-100' : 'hover:bg-gray-50'}`}
                      >
                        <div className="flex items-center justify-center sm:justify-between">
                          {/* ทุกวันกล่อง 7×7 เท่ากัน — วงกลมวันนี้ไม่ดันแถวให้สูงกว่าวันอื่น */}
                          <span className={`flex h-7 w-7 items-center justify-center rounded-full text-sm tabular-nums ${day === today ? 'bg-brand font-bold text-white' : inMonth ? 'font-medium text-gray-900' : 'text-gray-400'}`}>
                            {Number(day.slice(8))}
                          </span>
                          <PlusIcon className="mr-1 hidden h-4 w-4 text-gray-400 opacity-0 group-hover:opacity-100 sm:block" />
                        </div>
                        {/* ที่ว่างให้แถบงาน (วางทับด้วย absolute ด้านล่าง) */}
                        <div style={{ height: `calc(${Math.min(MAX_CHIPS, segs.reduce((m, sg) => (sg.c0 <= weekday && weekday <= sg.c1 ? Math.max(m, sg.lane + 1) : m), 0))} * var(--lane-h) + 4px)` }} />
                        {hidden > 0 && (
                          <button onClick={(e) => { e.stopPropagation(); setDayOpen(day) }} className="relative w-full text-center text-[11px] font-medium text-gray-600 hover:text-gray-900 sm:px-1.5 sm:text-left sm:text-xs">
                            +{hidden}<span className="max-sm:hidden"> รายการ</span>
                          </button>
                        )}
                      </div>
                    )
                  })}
                  {segs.filter((sg) => sg.lane < MAX_CHIPS).map((sg) => (
                    <SpanBar key={sg.item.key} seg={sg} href={jobHref(sg.item)} onClick={() => openItem(sg.item)} />
                  ))}
                </div>
              )
            })}
          </div>
        )}
        {/* ความหมายของสี — มือถือดูได้จากป้ายในรายการด้านล่าง */}
        <div className="mt-3 hidden flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-gray-600 sm:flex">
          {acctStatuses.map((st) => (
            <span key={st.id} className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full" style={{ background: st.color }} /> {st.label}</span>
          ))}
          <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-brand" /> งาน (ไม่ระบุบัญชี)</span>
          <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full" style={{ background: CALENDAR_COLORS[0].value }} /> โน้ต (เปลี่ยนสีได้)</span>
          <span className="inline-flex items-center gap-1"><CheckIcon className="h-3.5 w-3.5 stroke-[3] text-green-600" /> ลง Google แล้ว</span>
        </div>
      </div>

      {/* รายการของเดือน — อ่านง่ายบนมือถือที่ช่องวันเล็ก */}
      {!loading && (
        <div className="panel">
          <div className="flex items-baseline justify-between border-b border-gray-200 py-3">
            <h2 className="text-lg font-bold text-gray-900">รายการเดือนนี้</h2>
            <p className="text-sm text-gray-600">{monthItems.length} รายการ</p>
          </div>
          {monthItems.length === 0 ? (
            <p className="px-5 py-8 text-center text-sm text-gray-400">ยังไม่มีงานหรือโน้ตในเดือนนี้ — กด “เพิ่มงานลงปฏิทิน” หรือกดวันในปฏิทินเพื่อจดโน้ต</p>
          ) : (
            <ul className="divide-y divide-gray-200">
              {monthItems.map((it) => (
                <li key={it.entry.id} className="flex items-start transition-colors hover:bg-gray-50/70">
                  <ItemTarget href={jobHref(it)} onClick={() => openItem(it)} className="group grid min-w-0 flex-1 grid-cols-[4.25rem_minmax(0,1fr)] gap-x-3 py-3 text-left">
                    <div>
                      <JobDateBlock job={it.job ?? { date: it.start, endDate: it.end }} />
                      {it.entry.googleAddedAt && <CheckIcon role="img" aria-label="เพิ่มลง Google Calendar แล้ว" className="mt-1 h-4 w-4 stroke-[2.5] text-green-600" />}
                    </div>
                    {/* เส้นสี = สีเดียวกับแถบบนปฏิทิน */}
                    <div className="relative min-w-0 pl-3.5">
                      <span aria-hidden className="absolute inset-y-0.5 left-0 w-1 rounded-full" style={{ background: it.color ?? 'var(--brand)' }} />
                      <p className="line-clamp-2 text-base font-semibold leading-snug text-gray-900 transition-colors group-hover:text-brand">{it.title}</p>
                      {it.job?.location && <p className="mt-0.5 line-clamp-1 text-sm text-gray-500">{it.job.location}</p>}
                      {it.entry.note && <p className="mt-0.5 whitespace-pre-wrap text-sm text-gray-600">{it.entry.note}</p>}
                      {it.job && (
                        <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1">
                          <JobStatusDot status={it.job.status} />
                          {acctStatuses.length > 0 && <AccountingPill status={acctStatuses.find((st) => st.id === it.job!.accountingStatus)} />}
                        </div>
                      )}
                    </div>
                  </ItemTarget>
                  {jobHref(it) && (
                    <button onClick={() => openItem(it)} aria-label={`ตัวเลือกของ ${it.title}`} title="โน้ต ส่ง LINE และตัวเลือกอื่น" className="mt-1.5 shrink-0 rounded-lg p-2 text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-900">
                      <EllipsisHorizontalIcon className="h-5 w-5" />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
          {orphans.length > 0 && (
            <div className="px-5 py-3 border-t border-gray-100 text-xs text-gray-500 flex items-center gap-2 flex-wrap">
              งานที่ถูกลบหรือไม่มีวันที่ {orphans.length} รายการ
              <button
                onClick={async () => { for (const o of orphans) { await deleteCalendarEntry(o.id); onRemoved(o.id) } }}
                className="text-red-600 hover:underline"
              >
                เอาออกจากปฏิทิน
              </button>
            </div>
          )}
        </div>
      )}
      </div>

      {showPicker && (
        <JobPicker
          jobs={jobs}
          onCalendar={new Set(entries.filter((e) => e.type === 'job').map((e) => e.jobId!))}
          month={monthKey}
          onClose={() => setShowPicker(false)}
          onAdded={(list) => { setEntries((cur) => [...cur, ...list]); setShowPicker(false) }}
        />
      )}
      {editing && (
        <EntryModal
          key={editing.entry?.id ?? `new-${editing.kind === 'note' ? editing.date : ''}`}
          editing={editing}
          job={editing.kind === 'job' && editing.entry.jobId ? jobById.get(editing.entry.jobId) : undefined}
          onClose={() => setEditing(null)}
          onSaved={(e) => { onSaved(e); setEditing(null) }}
          onRemoved={(id) => { onRemoved(id); setEditing(null) }}
          statuses={acctStatuses}
          onAccounting={changeAccounting}
          onSend={(j) => { setEditing(null); setSendJob(j) }}
          onGoogle={(e, at) => {
            const next = { ...e }
            if (at) next.googleAddedAt = at; else delete next.googleAddedAt
            setEntries((list) => list.map((x) => (x.id === e.id ? next : x)))
            setEditing((cur) => (cur?.kind === 'job' && cur.entry.id === e.id ? { kind: 'job', entry: next } : cur))
          }}
        />
      )}
      {sendJob && <SendJobModal job={sendJob} onClose={() => setSendJob(null)} />}
      {dayOpen && (
        <Modal isOpen onClose={() => setDayOpen(null)} title={formatDate(dayOpen)} size="md">
          <div className="space-y-1.5">
            {onDay(dayOpen).map((it) => (
              <Chip key={it.key} item={it} href={jobHref(it)} onClick={() => { setDayOpen(null); openItem(it) }} />
            ))}
            <button onClick={() => { const d = dayOpen; setDayOpen(null); setEditing({ kind: 'note', date: d }) }} className="w-full mt-2 flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-dashed border-gray-300 text-sm text-gray-600 hover:border-brand hover:text-brand">
              <PlusIcon className="w-4 h-4" /> เพิ่มโน้ต
            </button>
          </div>
        </Modal>
      )}
    </div>
  )
}

/** ตัวกดของรายการ — มี href = ลิงก์ไปหน้างาน (เปิดแท็บใหม่ได้) ไม่มี = ปุ่มเปิดหน้าต่าง */
function ItemTarget({ href, onClick, className, title, children }: { href?: string; onClick: () => void; className: string; title?: string; children: React.ReactNode }) {
  return href
    ? <Link href={href} title={title} className={className}>{children}</Link>
    : <button type="button" onClick={onClick} title={title} className={className}>{children}</button>
}

/**
 * แถบบนตารางเดือน — ตำแหน่ง absolute ตามคอลัมน์/เลน · ต่อจากสัปดาห์ก่อน/ไปสัปดาห์หน้า = ขอบฝั่งนั้นไม่มน
 * กดแถบ = ไปหน้างาน · ปุ่ม ⋯ = หน้าต่างตัวเลือก (จอเล็กแถบแคบเกิน ใช้ ⋯ ในรายการใต้ปฏิทินแทน)
 */
function SpanBar({ seg, href, onClick }: { seg: Segment; href?: string; onClick: () => void }) {
  const { item, c0, c1, lane, contLeft, contRight } = seg
  const inset = 4
  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className={`group/bar absolute flex items-center overflow-hidden bg-[var(--c)] text-xs font-medium text-gray-900 max-sm:pointer-events-none sm:bg-[color-mix(in_srgb,var(--c)_16%,#fff)] sm:hover:bg-[color-mix(in_srgb,var(--c)_28%,#fff)] ${contLeft ? '' : 'rounded-l-md'} ${contRight ? '' : 'rounded-r-md'}`}
      style={{
        ...colorVar(item.color),
        height: 'var(--bar-h)',
        top: `calc(var(--lane-top) + ${lane} * var(--lane-h))`,
        left: `calc(${(c0 / 7) * 100}% + ${contLeft ? 0 : inset}px)`,
        width: `calc(${((c1 - c0 + 1) / 7) * 100}% - ${(contLeft ? 0 : inset) + (contRight ? 0 : inset)}px)`,
      }}
    >
      {!contLeft && <span aria-hidden className="h-full w-1 shrink-0 bg-[var(--c)]" />}
      <ItemTarget href={href} onClick={onClick} title={item.title} className="flex h-full min-w-0 flex-1 items-center gap-1 px-2 text-left max-sm:hidden">
        <span className="truncate">{item.title}</span>
        {item.entry.googleAddedAt && <CheckIcon className="ml-auto h-3.5 w-3.5 shrink-0 stroke-[3] text-green-700" aria-label="ลง Google Calendar แล้ว" />}
      </ItemTarget>
      {href && (
        <button type="button" onClick={onClick} aria-label={`ตัวเลือกของ ${item.title}`} title="โน้ต ส่ง LINE และตัวเลือกอื่น" className="absolute inset-y-0 right-0 hidden w-7 items-center justify-center bg-[color-mix(in_srgb,var(--c)_28%,#fff)] opacity-0 focus-visible:opacity-100 group-hover/bar:opacity-100 sm:flex [@media(hover:none)]:static [@media(hover:none)]:opacity-100">
          <EllipsisHorizontalIcon className="h-4 w-4" />
        </button>
      )}
    </div>
  )
}

/** แถวรายการในหน้าต่าง "+N รายการ" ของวัน — กด = ไปหน้างาน · ⋯ = หน้าต่างตัวเลือก */
function Chip({ item, href, onClick }: { item: Item; href?: string; onClick: () => void }) {
  return (
    <div className="flex items-center overflow-hidden rounded-xl text-sm font-medium text-gray-900" style={{ ...colorVar(item.color), background: SOFT_BG }}>
      <span aria-hidden className="w-1.5 shrink-0 self-stretch bg-[var(--c)]" />
      <ItemTarget href={href} onClick={onClick} title={item.title} className="flex-1 min-w-0 flex items-center gap-1.5 px-3 py-3 text-left">
        {item.job && <VideoCameraIcon className="w-4 h-4 shrink-0" />}
        <span className="truncate">{item.title}</span>
        {item.entry.googleAddedAt && <CheckIcon className="w-4 h-4 shrink-0 ml-auto stroke-[3] text-green-700" aria-label="ลง Google Calendar แล้ว" />}
      </ItemTarget>
      {href && (
        <button type="button" onClick={onClick} aria-label={`ตัวเลือกของ ${item.title}`} title="โน้ต ส่ง LINE และตัวเลือกอื่น" className="shrink-0 self-stretch px-2.5 hover:bg-black/10">
          <EllipsisHorizontalIcon className="w-5 h-5" />
        </button>
      )}
    </div>
  )
}

/** เลือกงานจาก jobs มาวางบนปฏิทิน — งานที่อยู่บนปฏิทินแล้วไม่โชว์ · เรียงงานเดือนที่ดูอยู่ก่อน */
function JobPicker({ jobs, onCalendar, month, onClose, onAdded }: {
  jobs: Job[]; onCalendar: Set<string>; month: string; onClose: () => void; onAdded: (e: CalendarEntry[]) => void
}) {
  const [q, setQ] = useState('')
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [saving, setSaving] = useState(false)
  const kw = q.trim().toLowerCase()
  const list = jobs
    .filter((j) => !onCalendar.has(j.id) && j.status !== 'cancelled')
    .filter((j) => !kw || matchesJobQuery(jobSearchText(j, true), kw))
    .sort((a, b) => {
      const am = (a.date ?? '').startsWith(month) ? 0 : 1
      const bm = (b.date ?? '').startsWith(month) ? 0 : 1
      return am - bm || (b.date ?? '').localeCompare(a.date ?? '')
    })
  const toggle = (id: string) => setPicked((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n })

  const add = async () => {
    setSaving(true)
    try {
      const added: CalendarEntry[] = []
      for (const id of picked) added.push(await addJobToCalendar(id))
      onAdded(added)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal isOpen onClose={onClose} title="เพิ่มงานจากรายการงานถ่ายทอดสด" size="lg">
      <div className="space-y-3">
        <label className="relative block">
          <MagnifyingGlassIcon className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นหาชื่องาน วันที่ สถานที่ หรือลูกค้า" className={`${inputCls} pl-9`} />
        </label>
        <ul className="max-h-[50vh] overflow-y-auto divide-y divide-gray-50 border border-gray-100 rounded-xl">
          {list.length === 0 && <li className="px-4 py-8 text-center text-sm text-gray-400">ไม่มีงานที่ยังไม่อยู่บนปฏิทิน</li>}
          {list.map((j) => (
            <li key={j.id}>
              <FormCheckbox
                size="sm"
                align="center"
                checked={picked.has(j.id)}
                onChange={() => toggle(j.id)}
                className="px-4 py-2.5 hover:bg-gray-50"
                label={<span className="flex items-start gap-3">
                <span className="flex-1 min-w-0">
                  <span className="block text-sm font-medium text-gray-900">{j.title}</span>
                  <span className="block text-xs text-gray-500">
                    {j.date ? formatJobDates(j) : 'ไม่มีวันที่'}
                    {j.location ? ` · ${j.location}` : ''}
                  </span>
                </span>
                <span className={`shrink-0 px-1.5 py-0.5 rounded text-[10px] font-medium ${jobStatusColor(j.status)}`}>{jobStatusLabel(j.status)}</span>
              </span>} />
            </li>
          ))}
        </ul>
        <div className="flex items-center justify-end gap-2">
          <span className="mr-auto text-xs text-gray-500">เลือก {picked.size} งาน</span>
          <button onClick={onClose} className="px-4 py-2 rounded-xl text-sm text-gray-600 hover:bg-gray-100">ยกเลิก</button>
          <button onClick={add} disabled={picked.size === 0 || saving} className="btn btn-primary">
            {saving ? 'กำลังเพิ่ม...' : 'เพิ่มลงปฏิทิน'}
          </button>
        </div>
      </div>
    </Modal>
  )
}

/** แก้โน้ต (ใหม่/เดิม) หรือแก้งานบนปฏิทิน (โน้ตของงาน + เอาออก) */
function EntryModal({ editing, job, onClose, onSaved, onRemoved, onGoogle, statuses, onAccounting, onSend }: {
  editing: Editing; job?: Job; onClose: () => void; onSaved: (e: CalendarEntry) => void; onRemoved: (id: string) => void
  onGoogle: (e: CalendarEntry, at: string | undefined) => void
  statuses: AccountingStatusDef[]
  onAccounting: (job: Job, statusId: string) => void
  onSend: (job: Job) => void
}) {
  const entry = editing.entry
  const isJob = editing.kind === 'job'
  const [title, setTitle] = useState(entry?.title ?? '')
  const [date, setDate] = useState(entry?.date ?? (editing.kind === 'note' ? editing.date : ''))
  const [endDate, setEndDate] = useState(entry?.endDate ?? '')
  const [note, setNote] = useState(entry?.note ?? '')
  const [color, setColor] = useState(entry?.color ?? CALENDAR_COLORS[0].value)
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState('')

  const save = async () => {
    if (!isJob && !title.trim()) { setErr('ใส่หัวข้อโน้ต'); return }
    if (!isJob && !date) { setErr('เลือกวันที่'); return }
    setSaving(true)
    try {
      const fields = isJob
        ? { note: note.trim() }
        : { title: title.trim(), date, endDate: endDate && endDate > date ? endDate : '', note: note.trim(), color }
      if (entry) {
        await updateCalendarEntry(entry.id, fields)
        const next = { ...entry, ...fields, updatedAt: new Date().toISOString() } as CalendarEntry
        for (const k of Object.keys(fields) as (keyof typeof fields)[]) if (!fields[k]) delete (next as unknown as Record<string, unknown>)[k]
        onSaved(next)
      } else {
        onSaved(await addCalendarEntry({ type: 'note', ...fields }))
      }
    } catch (e) {
      console.error(e)
      setErr('บันทึกไม่สำเร็จ')
    } finally {
      setSaving(false)
    }
  }

  const remove = async () => {
    if (!entry) return
    setSaving(true)
    try { await deleteCalendarEntry(entry.id); onRemoved(entry.id) } finally { setSaving(false) }
  }

  return (
    <Modal isOpen onClose={onClose} title={isJob ? 'งานบนปฏิทิน' : entry ? 'แก้โน้ต' : 'เพิ่มโน้ต'} size="md">
      <div className="space-y-4">
        {isJob ? (
          <div className="rounded-xl bg-gray-50 px-4 py-3 text-sm space-y-1">
            {job ? (
              <>
                <p className="font-semibold text-gray-900">{job.title}</p>
                <p className="text-gray-600">{formatJobDates(job)}{job.location ? ` · ${job.location}` : ''}{safeMapUrl(job.mapUrl) && <> · <a href={safeMapUrl(job.mapUrl)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-0.5 text-brand hover:underline"><MapPinIcon className="w-3.5 h-3.5" />แผนที่</a></>}</p>
                {job.clientName && <p className="text-gray-500 text-xs">ลูกค้า: {job.clientName}</p>}
                <div className="flex items-center gap-2 pt-1">
                  <span className={`px-1.5 py-0.5 rounded text-[10px] font-medium ${jobStatusColor(job.status)}`}>{jobStatusLabel(job.status)}</span>
                  <Link href={`/admin/jobs/new?id=${job.id}`} className="text-xs text-brand hover:underline">แก้ไขงาน</Link>
                  <button onClick={() => onSend(job)} className="text-xs text-brand hover:underline">ส่งให้ Freelancer</button>
                  {entry && <GoogleCalendarButton job={job} addedAt={entry.googleAddedAt} onChange={(at) => onGoogle(entry, at)} />}
                  {entry && <GoogleAddedBadge addedAt={entry.googleAddedAt} onRemove={() => setGoogleAdded(job.id, false).then(() => onGoogle(entry, undefined))} />}
                </div>
                {statuses.length > 0 && (
                  <div className="flex items-center gap-2 pt-1.5">
                    <span className="text-xs text-gray-500">สถานะบัญชี (= สีบนปฏิทิน)</span>
                    {/* เปลี่ยนแล้วบันทึกทันที (ไม่ต้องกดบันทึกของหน้าต่างนี้) */}
                    <AccountingStatusMenu statuses={statuses} value={job.accountingStatus} onChange={(id) => onAccounting(job, id)} />
                  </div>
                )}
                <p className="text-[11px] text-gray-400 pt-1">ชื่อ/วัน/สถานที่มาจากรายการงาน — กด “แก้ไขงาน” แล้วปฏิทินเปลี่ยนตาม</p>
              </>
            ) : <p className="text-gray-500">งานนี้ถูกลบหรือไม่มีวันที่แล้ว</p>}
          </div>
        ) : null}
        {!isJob && (
          <>
            <div>
              <label className="field-label">หัวข้อ <span className="req">*</span></label>
              <input autoFocus className={inputCls} value={title} onChange={(e) => { setTitle(e.target.value); setErr('') }} placeholder="เช่น ส่งของคืนร้านเช่า, ประชุมลูกค้า" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="field-label">วันที่ <span className="req">*</span></label>
                <FormDatePicker value={date} onChange={(v) => { setDate(v ?? ''); setErr('') }} />
              </div>
              <div>
                <label className="flex items-center justify-between text-sm font-medium text-gray-700 mb-1.5">
                  ถึงวันที่
                  {endDate && <button type="button" onClick={() => setEndDate('')} className="text-xs font-normal text-gray-400 hover:text-gray-700">ล้าง (วันเดียว)</button>}
                </label>
                <FormDatePicker value={endDate} onChange={(v) => setEndDate(v ?? '')} minDate={date || undefined} placeholder="วันเดียว" />
              </div>
            </div>
            <div>
              <label className="field-label">สี</label>
              <div className="flex gap-2">
                {CALENDAR_COLORS.map((c) => (
                  <button
                    key={c.value}
                    onClick={() => setColor(c.value)}
                    title={c.label}
                    className={`w-7 h-7 rounded-full ring-offset-2 ${color === c.value ? 'ring-2 ring-gray-900' : ''}`}
                    style={{ background: c.value }}
                  />
                ))}
              </div>
            </div>
          </>
        )}
        <div>
          <label className="field-label">{isJob ? 'โน้ตของงานนี้' : 'รายละเอียด'}</label>
          <textarea className={inputCls} rows={4} value={note} onChange={(e) => setNote(e.target.value)} placeholder={isJob ? 'เช่น เข้าโหลดของ 06:00, ติดต่อคุณ...' : ''} />
        </div>
        {err && <p className="text-sm text-red-600">{err}</p>}
        <div className="flex items-center gap-2">
          {entry && (
            <button onClick={remove} disabled={saving} className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-sm text-red-600 hover:bg-red-50 disabled:opacity-40">
              <TrashIcon className="w-4 h-4" /> {isJob ? 'เอาออกจากปฏิทิน' : 'ลบโน้ต'}
            </button>
          )}
          <div className="flex-1" />
          <button onClick={onClose} className="px-4 py-2 rounded-xl text-sm text-gray-600 hover:bg-gray-100">ยกเลิก</button>
          <button onClick={save} disabled={saving} className="btn btn-primary">
            {saving ? 'กำลังบันทึก...' : 'บันทึก'}
          </button>
        </div>
      </div>
    </Modal>
  )
}
