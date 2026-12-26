'use client'

import { useEffect, useMemo, useState } from 'react'
import { UserGroupIcon } from '@heroicons/react/24/outline'
import { getFreelancers, getLineMessageLogs } from '@/lib/firebase-utils'
import type { Freelancer, LineMessageLog } from '@/lib/types'
import { thaiMonthYearLabel } from '@/lib/utils'
import { Skeleton } from '@/components/ui/Skeleton'
import FormListbox from '@/components/ui/FormListbox'
import CountTabs from '@/components/ui/CountTabs'
import FreelancerAvatar from '@/components/admin/FreelancerAvatar'

const FREE_LIMIT = 300
const WARN_AT = 200
const DANGER_AT = 280

type Kind = NonNullable<LineMessageLog['kind']>
type Filter = 'all' | Kind

const KINDS: { value: Kind; label: string; bar: string }[] = [
  { value: 'payout', label: 'แจ้งโอนเงิน', bar: 'bg-brand' },
  { value: 'job', label: 'รายละเอียดงาน', bar: 'bg-ink' },
  { value: 'job_done', label: 'งานเสร็จ เบิกเงินได้', bar: 'bg-gray-500' },
  { value: 'plan', label: 'แผนอุปกรณ์', bar: 'bg-gray-300' },
]

const kindOf = (log: LineMessageLog): Kind => log.kind ?? 'payout'
const isGroup = (log: LineMessageLog) => log.target === 'group'

function subjectOf(log: LineMessageLog): string {
  const kind = kindOf(log)
  if (kind === 'payout') return `${log.paymentCount} งาน`
  return (kind === 'plan' ? log.planTitle : log.jobTitle) || 'ไม่มีชื่อ'
}

function monthOptions() {
  const now = new Date()
  return Array.from({ length: 12 }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1)
    return {
      value: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`,
      label: thaiMonthYearLabel(d.getFullYear(), d.getMonth() + 1),
    }
  })
}

const dayLabel = (iso: string) => new Date(iso).toLocaleDateString('th-TH', { weekday: 'long', day: 'numeric', month: 'long' })
const timeLabel = (iso: string) => new Date(iso).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' })

/** รายการเรียงใหม่ → เก่ามาแล้ว จับกลุ่มตามวันโดยคงลำดับเดิม */
function groupByDay(logs: LineMessageLog[]) {
  const days: { label: string; logs: LineMessageLog[] }[] = []
  for (const log of logs) {
    const label = dayLabel(log.sentAt)
    const last = days[days.length - 1]
    if (last?.label === label) last.logs.push(log)
    else days.push({ label, logs: [log] })
  }
  return days
}

export default function LineMessagesPage() {
  const months = useMemo(() => monthOptions(), [])
  const [month, setMonth] = useState(() => months[0].value)
  // ผลคู่กับเดือน — เดือนไม่ตรง = กำลังโหลด
  const [result, setResult] = useState<{ month: string; logs: LineMessageLog[]; error?: boolean } | null>(null)
  const [people, setPeople] = useState<Map<string, Freelancer>>(new Map())
  const [filter, setFilter] = useState<Filter>('all')

  useEffect(() => {
    let alive = true
    getLineMessageLogs(month)
      .then((logs) => { if (alive) setResult({ month, logs }) })
      .catch(() => { if (alive) setResult({ month, logs: [], error: true }) })
    return () => { alive = false }
  }, [month])

  // ใช้แค่รูป — โหลดไม่ได้ก็ยังมีชื่อจาก log
  useEffect(() => {
    getFreelancers().then((list) => setPeople(new Map(list.map((f) => [f.id, f])))).catch(() => {})
  }, [])

  const loading = result?.month !== month
  const logs = loading ? [] : result.logs
  const failed = !loading && !!result.error
  const used = logs.length
  const counts = KINDS.map((k) => ({ ...k, count: logs.filter((l) => kindOf(l) === k.value).length }))
  const groupCount = logs.filter(isGroup).length
  const shown = filter === 'all' ? logs : logs.filter((l) => kindOf(l) === filter)
  const days = groupByDay(shown)
  const base = Math.max(FREE_LIMIT, used)

  return (
    <div className="space-y-8">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-3xl font-bold text-gray-900 sm:text-4xl">ข้อความ LINE ที่ส่ง</h1>
          <p className="mt-1 text-gray-500">ส่งถึงใคร เรื่องอะไร และใช้โควตาฟรีไปเท่าไร</p>
        </div>
        <div className="sm:w-52"><FormListbox value={month} onChange={(m) => { setMonth(m); setFilter('all') }} options={months} /></div>
      </header>

      {failed ? (
        <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">โหลดรายการไม่สำเร็จ ลองเลือกเดือนอีกครั้งหรือรีเฟรชหน้า</p>
      ) : loading ? (
        <div className="space-y-4" aria-label="กำลังโหลด">
          <Skeleton className="h-40 w-full rounded-2xl" />
          <Skeleton className="h-20 w-full rounded-xl" />
          <Skeleton className="h-72 w-full rounded-2xl" />
        </div>
      ) : (
        <>
          <section className="card p-5 sm:p-7" aria-label="โควตาข้อความ">
            <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-3">
              <p className="text-gray-900">
                <span className="text-5xl font-bold leading-none tabular-nums sm:text-6xl">{used}</span>
                <span className="ml-2 text-lg text-gray-500">จาก {FREE_LIMIT} ข้อความฟรี</span>
              </p>
              <p className={`text-lg font-bold ${used >= DANGER_AT ? 'text-red-600' : used >= WARN_AT ? 'text-amber-700' : 'text-gray-900'}`}>
                {used > FREE_LIMIT ? `เกินโควตา ${used - FREE_LIMIT} ข้อความ` : used === FREE_LIMIT ? 'ใช้ครบโควตาแล้ว' : `เหลือ ${FREE_LIMIT - used} ข้อความ`}
              </p>
            </div>
            <div className="mt-5 flex h-4 gap-0.5 overflow-hidden rounded-full bg-white ring-1 ring-inset ring-gray-200" aria-hidden>
              {counts.filter((k) => k.count > 0).map((k) => (
                <span key={k.value} className={k.bar} style={{ width: `${(k.count / base) * 100}%` }} />
              ))}
            </div>
            <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm text-gray-600">
              {counts.map((k) => (
                <li key={k.value} className="flex items-center gap-2"><span className={`h-2.5 w-2.5 rounded-full ${k.bar}`} aria-hidden />{k.label}</li>
              ))}
            </ul>
            {groupCount > 0 && (
              <p className="mt-4 border-t border-gray-200 pt-4 text-sm text-gray-600">
                มีข้อความเข้ากลุ่ม {groupCount} ครั้ง LINE คิดโควตากลุ่มตามจำนวนสมาชิก ยอดใช้จริงจึงสูงกว่าตัวเลขนี้ได้
              </p>
            )}
          </section>

          <section className="space-y-5" aria-label="รายการที่ส่ง">
            <CountTabs<Filter>
              label="กรองตามประเภทข้อความ"
              value={filter}
              onChange={setFilter}
              tabs={[{ value: 'all', label: 'ทั้งหมด', count: used }, ...counts.map(({ value, label, count }) => ({ value, label, count }))]}
            />
            {shown.length === 0 ? (
              <p className="py-16 text-center text-gray-500">{used === 0 ? 'เดือนนี้ยังไม่ได้ส่งข้อความ LINE' : 'เดือนนี้ไม่มีข้อความประเภทนี้'}</p>
            ) : days.map((day) => (
              <div key={day.label} className="lg:grid lg:grid-cols-[13rem_minmax(0,1fr)] lg:gap-8 lg:border-t lg:border-gray-200 lg:pt-4">
                <h2 className="pb-2 font-bold text-gray-900 lg:pt-3">
                  {day.label}
                  <span className="ml-2 text-sm font-normal text-gray-500 lg:ml-0 lg:block">{day.logs.length} ข้อความ</span>
                </h2>
                <ul className="divide-y divide-gray-100 border-t border-gray-200 lg:border-0">
                  {day.logs.map((log) => {
                    const person = isGroup(log) ? undefined : people.get(log.freelancerId)
                    const kind = KINDS.find((k) => k.value === kindOf(log))
                    return (
                      <li key={log.id} className="grid grid-cols-[2.75rem_minmax(0,1fr)_auto] items-center gap-x-3 py-3 md:grid-cols-[2.75rem_minmax(0,1fr)_minmax(0,1.4fr)_auto] md:gap-x-5">
                        {person ? (
                          <FreelancerAvatar freelancer={person} className="h-11 w-11 rounded-full" />
                        ) : (
                          <span className="flex h-11 w-11 items-center justify-center rounded-full bg-gray-100 font-bold text-gray-600">
                            {isGroup(log) ? <UserGroupIcon className="h-5 w-5" aria-hidden /> : log.freelancerName.trim().replace(/^[เแโใไ]/, '').slice(0, 1)}
                          </span>
                        )}
                        <span className="min-w-0">
                          <span className="block truncate font-bold text-gray-900" title={log.freelancerName}>{log.freelancerName || 'ไม่ทราบชื่อ'}</span>
                          {isGroup(log) && <span className="block text-sm text-gray-500">กลุ่ม LINE</span>}
                        </span>
                        <span className="min-w-0 max-md:col-start-2 max-md:row-start-2">
                          <span className="flex items-center gap-2 text-sm text-gray-600"><span className={`h-2 w-2 shrink-0 rounded-full ${kind?.bar ?? 'bg-gray-300'}`} aria-hidden />{kind?.label ?? 'ข้อความอื่น'}</span>
                          <span className="block break-words text-gray-900">{subjectOf(log)}</span>
                        </span>
                        <time dateTime={log.sentAt} className="self-start pt-0.5 text-sm tabular-nums text-gray-500 md:self-center md:pt-0">{timeLabel(log.sentAt)} น.</time>
                      </li>
                    )
                  })}
                </ul>
              </div>
            ))}
          </section>
        </>
      )}
    </div>
  )
}
