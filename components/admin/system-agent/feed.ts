import { appendTrace } from '@/lib/equipment/agent'
import { WRITE_TOOLS, type ToolOutcome } from '@/lib/system-agent/tools'
import { dateRuns, formatDateRuns } from '@/lib/job-dates'
import { formatCurrency, formatDate, jobStatusLabel } from '@/lib/utils'

/** แถวที่โชว์ในหน้าแชท (บทสนทนาจริงที่ส่ง API อยู่ใน messages ของหน้า) */
export type FeedEntry =
  | { kind: 'user'; text: string }
  | { kind: 'thinking'; text: string }
  | { kind: 'text'; text: string }
  | {
    kind: 'tool'; id: string; name: string; input: Record<string, unknown>
    status: 'awaiting' | 'running' | 'done' | 'error' | 'declined'
    result?: string; link?: ToolOutcome['link']; progress?: string; trace?: ReturnType<typeof appendTrace>
  }
  | { kind: 'error'; text: string }

export type ToolEntry = Extract<FeedEntry, { kind: 'tool' }>
export type StepEntry = ToolEntry | Extract<FeedEntry, { kind: 'thinking' }>

/** ขั้นค้นข้อมูล/ความคิดที่ติดกัน รวมเป็นก้อนเดียว ไม่ให้กลบคำตอบ */
export type FeedBlock = { kind: 'steps'; key: number; steps: StepEntry[] } | { kind: 'entry'; key: number; entry: Exclude<FeedEntry, { kind: 'thinking' }> }

export function groupFeed(feed: FeedEntry[]): FeedBlock[] {
  const blocks: FeedBlock[] = []
  feed.forEach((entry, i) => {
    if (entry.kind === 'thinking' || (entry.kind === 'tool' && !WRITE_TOOLS.has(entry.name))) {
      const last = blocks[blocks.length - 1]
      if (last?.kind === 'steps') last.steps.push(entry)
      else blocks.push({ kind: 'steps', key: i, steps: [entry] })
    } else if (entry.kind !== 'text' || entry.text.trim()) {
      blocks.push({ kind: 'entry', key: i, entry })
    }
  })
  return blocks
}

export const TOOL_LABELS: Record<string, string> = {
  list_jobs: 'ค้นหางาน', get_job: 'ดูรายละเอียดงาน', list_accounting_statuses: 'ดูสถานะบัญชี', list_calendar: 'ดูปฏิทิน',
  list_plans: 'ค้นหาแผน', get_plan: 'ดูแผน', search_equipment: 'ค้นสต็อก', list_freelancers: 'ค้นหา Freelancer',
  create_job: 'สร้างงาน', update_job: 'แก้ไขงาน', set_job_accounting_status: 'ตั้งสถานะบัญชี', add_calendar_note: 'เพิ่มโน้ตปฏิทิน',
  create_plan: 'สร้างแผน', run_equipment_agent: 'จัดอุปกรณ์และวาดผัง', send_job_details: 'ส่งรายละเอียดงานทาง LINE',
}

/** id → ชื่อ จากผลค้นหาในแชทนี้ — การ์ดอนุมัติต้องบอกได้ว่ากำลังแก้งานไหน/ส่งหาใคร */
export function namesFromFeed(feed: FeedEntry[]): Map<string, string> {
  const names = new Map<string, string>()
  const visit = (v: unknown) => {
    if (Array.isArray(v)) { v.forEach(visit); return }
    if (!v || typeof v !== 'object') return
    const o = v as Record<string, unknown>
    const id = o.id ?? o.jobId ?? o.planId
    const name = o.title ?? o.name ?? o.label ?? o.created
    if (typeof id === 'string' && typeof name === 'string' && name) names.set(id, name)
    Object.values(o).forEach(visit)
  }
  for (const e of feed) {
    if (e.kind !== 'tool' || e.status !== 'done' || !e.result) continue
    try { visit(JSON.parse(e.result)) } catch { /* ผลที่ถูกตัดหรือเป็นข้อความ */ }
    // แก้ชื่องานแล้ว → การ์ดถัดไปใช้ชื่อใหม่
    if (e.name === 'update_job' && typeof e.input.jobId === 'string' && typeof e.input.title === 'string' && e.input.title) names.set(e.input.jobId, e.input.title)
  }
  return names
}

export type ActionRow = { key: string; label: string; value: string; long?: boolean; unknown?: boolean }

const FIELD_LABELS: Record<string, string> = {
  title: 'ชื่อ', dates: 'วันงาน', date: 'วันที่', endDate: 'ถึงวันที่', location: 'สถานที่', mapUrl: 'แผนที่', clientName: 'ลูกค้า',
  docNumber: 'เลขที่เอกสาร', status: 'สถานะ', budget: 'ราคาขาย', accountingStatus: 'สถานะบัญชี', videoFormat: 'ระบบภาพ',
  color: 'สี', description: 'รายละเอียด', notes: 'หมายเหตุ', note: 'รายละเอียด', instruction: 'คำสั่ง', message: 'ข้อความ',
}
const LONG_FIELDS = new Set(['description', 'notes', 'note', 'instruction', 'message'])
const isDay = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)

/** รายละเอียดของสิ่งที่จะทำ เป็นแถว "ป้าย: ค่า" ภาษาคน — field ที่ไม่รู้จักยังโชว์ ไม่ซ่อนจากคนอนุมัติ */
export function actionRows(name: string, input: Record<string, unknown>, names: Map<string, string>): ActionRow[] {
  const rows: ActionRow[] = []
  const idRow = (key: string, label: string) => {
    const id = input[key]
    if (typeof id !== 'string' || !id) return
    const found = names.get(id)
    rows.push({ key, label, value: found ?? `ไม่ทราบชื่อ (รหัส ${id})`, unknown: !found })
  }
  idRow('jobId', 'งาน')
  idRow('planId', 'แผน')
  if (Array.isArray(input.freelancerIds)) {
    const ids = input.freelancerIds.map(String)
    rows.push({
      key: 'freelancerIds', label: `ผู้รับ ${ids.length} คน`,
      value: ids.map((id) => names.get(id) ?? `ไม่ทราบชื่อ (รหัส ${id})`).join(', '), unknown: ids.some((id) => !names.has(id)),
    })
  }
  const range = isDay(input.date) && isDay(input.endDate) && input.endDate > input.date
  const shown = new Set(['jobId', 'planId', 'freelancerIds'])
  if (range) shown.add('endDate')
  const keys = [...Object.keys(FIELD_LABELS), ...Object.keys(input).filter((k) => !(k in FIELD_LABELS))]
  for (const key of keys) {
    const v = input[key]
    if (shown.has(key) || v === undefined || v === null) continue
    let value: string
    if (key === 'dates' && Array.isArray(v)) {
      const days = v.filter(isDay).sort()
      if (!v.length) value = 'ไม่ใช้วันงานแบบเว้นวัน'
      else value = days.length === v.length ? formatDateRuns(dateRuns(days)) : v.map(String).join(', ')
    }
    else if (key === 'date' && range) value = `${formatDate(input.date as string)} – ${formatDate(input.endDate as string)}`
    else if (key === 'endDate' && v === '') value = 'งานวันเดียว'
    else if (v === '') {
      if (name !== 'update_job' && name !== 'set_job_accounting_status') continue
      value = key === 'status' ? 'ไม่ระบุ' : 'ลบออก'
    }
    else if (isDay(v)) value = formatDate(v)
    else if (key === 'budget' && typeof v === 'number') value = formatCurrency(v)
    else if (key === 'status' && name !== 'set_job_accounting_status') value = jobStatusLabel(String(v))
    else if (key === 'status' || key === 'accountingStatus') value = names.get(String(v)) ?? String(v)
    else if (key === 'staged') value = v ? 'จัดของก่อน แล้ววาดผัง' : 'ทำรอบเดียว'
    else value = typeof v === 'object' ? JSON.stringify(v) : String(v)
    const label = key === 'staged' ? 'วิธีทำ' : key === 'title' && name === 'update_job' ? 'ชื่อใหม่' : FIELD_LABELS[key] ?? key
    rows.push({ key, label, value, long: LONG_FIELDS.has(key) })
  }
  return rows
}
