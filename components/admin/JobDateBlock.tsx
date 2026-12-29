import type { Job } from '@/lib/types'
import { formatJobDates, jobDateRuns } from '@/lib/job-dates'
import { THAI_MONTHS_SHORT } from '@/lib/utils'

const WEEKDAYS = ['อา.', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.']
const WEEKDAYS_FULL = ['อาทิตย์', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัสฯ', 'ศุกร์', 'เสาร์']
const at = (d: string) => new Date(d + 'T00:00:00')

/**
 * วันงานตัวใหญ่ "22–23" + วันในสัปดาห์ · งานเว้นวัน/ข้ามเดือนบอกวันเต็มเป็นตัวเล็กแทน
 * month = บอกเดือนด้วย: เดือนกับวันแยกบรรทัด และวันใช้ชื่อเต็ม — ย่อคู่กันแล้วอ่านสับสน ("พ. พ.ย.")
 */
export default function JobDateBlock({ job, month = false }: { job: Pick<Job, 'date' | 'endDate' | 'dates'>; month?: boolean }) {
  const runs = jobDateRuns(job)
  if (!runs.length) return <p className="text-sm text-gray-500">ยังไม่ระบุวัน</p>
  const s = at(runs[0].start)
  const e = at(runs[0].end)
  const simple = runs.length === 1 && s.getMonth() === e.getMonth()
  const multi = runs[0].start !== runs[0].end
  const names = month ? WEEKDAYS_FULL : WEEKDAYS
  const weekday = `${names[s.getDay()]}${multi ? `–${names[e.getDay()]}` : ''}`
  return (
    <div title={formatJobDates(job)}>
      <p className="whitespace-nowrap text-2xl font-bold leading-none tabular-nums text-gray-900">
        {s.getDate()}{simple && multi && `–${e.getDate()}`}
      </p>
      {simple && month && <p className="mt-1 text-sm font-semibold leading-snug text-gray-900">{THAI_MONTHS_SHORT[s.getMonth()]}</p>}
      <p className={`text-sm leading-snug text-gray-500 ${simple && month ? '' : 'mt-1'}`}>
        {simple ? weekday : formatJobDates(job)}
      </p>
    </div>
  )
}
