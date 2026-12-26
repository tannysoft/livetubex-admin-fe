'use client'

import { useState } from 'react'
import Link from 'next/link'
import { ArrowUpRightIcon, CheckIcon, ChevronDownIcon, ExclamationTriangleIcon, MagnifyingGlassIcon, XMarkIcon } from '@heroicons/react/24/outline'
import AgentText from './AgentText'
import { TOOL_LABELS, actionRows, groupFeed, namesFromFeed, type FeedEntry, type StepEntry, type ToolEntry } from './feed'

type Decide = (id: string, ok: boolean) => void

export default function AgentFeed({ feed, running, onDecide }: { feed: FeedEntry[]; running: boolean; onDecide: Decide }) {
  const blocks = groupFeed(feed)
  const names = namesFromFeed(feed)
  const last = feed[feed.length - 1]
  // ขั้นที่กำลังทำบอกสถานะในตัวเองแล้ว ไม่ต้องขึ้น "กำลังคิด" ซ้ำ
  const waiting = running && blocks[blocks.length - 1]?.kind !== 'steps' && last?.kind !== 'text' && !(last?.kind === 'tool' && (last.status === 'awaiting' || last.status === 'running'))
  return (
    <div className="space-y-6">
      {blocks.map((b, i) => {
        if (b.kind === 'steps') return <Steps key={b.key} steps={b.steps} active={running && i === blocks.length - 1} />
        const e = b.entry
        if (e.kind === 'user') {
          return (
            <div key={b.key} className="flex justify-end">
              <p className="max-w-[88%] whitespace-pre-wrap break-words rounded-3xl rounded-br-lg bg-ink px-5 py-3 text-base leading-relaxed text-white sm:max-w-[75%]">{e.text}</p>
            </div>
          )
        }
        if (e.kind === 'text') return <AgentText key={b.key} text={e.text} />
        if (e.kind === 'error') {
          const stopped = e.text === 'หยุดแล้ว'
          return (
            <p key={b.key} role="status" className={`flex items-start gap-2.5 rounded-2xl px-4 py-3 text-sm ${stopped ? 'bg-gray-100 text-gray-600' : 'bg-red-50 text-red-700'}`}>
              {!stopped && <ExclamationTriangleIcon className="mt-0.5 h-4 w-4 shrink-0" />}
              <span className="min-w-0 break-words">{e.text}</span>
            </p>
          )
        }
        return <ActionCard key={b.key} entry={e} names={names} onDecide={onDecide} />
      })}
      {waiting && <p className="text-shimmer w-fit text-sm font-medium">กำลังคิด…</p>}
    </div>
  )
}

function Steps({ steps, active }: { steps: StepEntry[]; active: boolean }) {
  const [open, setOpen] = useState(false)
  const tools = steps.filter((s): s is ToolEntry => s.kind === 'tool')
  const current = tools.find((t) => t.status === 'running')
  const failed = tools.filter((t) => t.status === 'error').length
  const links = tools.flatMap((t) => (t.link ? [t.link] : []))
  const title = current ? `กำลัง${TOOL_LABELS[current.name] ?? current.name}…`
    : active ? 'กำลังคิด…'
      : tools.length ? `ค้นข้อมูล ${tools.length} ขั้น${failed ? ` · ไม่สำเร็จ ${failed}` : ''}` : 'ดูวิธีคิด'
  return (
    <div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="-ml-2 inline-flex min-h-9 items-center gap-2 rounded-full px-2 text-sm text-gray-500 hover:bg-gray-100 hover:text-gray-800">
          <MagnifyingGlassIcon className="h-4 w-4 shrink-0" />
          <span className={current || active ? 'text-shimmer font-medium' : ''}>{title}</span>
          <ChevronDownIcon className={`h-3.5 w-3.5 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />
        </button>
        {links.map((l) => <Link key={l.href} href={l.href} className="inline-flex min-h-9 items-center gap-1 text-sm font-medium text-brand hover:underline">{l.label}<ArrowUpRightIcon className="h-3.5 w-3.5" /></Link>)}
      </div>
      {open && (
        <ol className="mt-2 space-y-3 border-l border-gray-200 pl-4">
          {steps.map((s, i) => (
            <li key={i} className="text-sm text-gray-500">
              {s.kind === 'thinking' ? <p className="whitespace-pre-wrap break-words leading-relaxed">{s.text}</p> : <ReadStep step={s} />}
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}

function ReadStep({ step }: { step: ToolEntry }) {
  const [open, setOpen] = useState(false)
  const query = typeof step.input.query === 'string' ? step.input.query : ''
  return (
    <>
      <p className="flex flex-wrap items-center gap-x-2 text-gray-700">
        <span className="font-medium">{TOOL_LABELS[step.name] ?? step.name}</span>
        {query && <span>“{query}”</span>}
        {step.status === 'error' && <span className="text-red-600">ไม่สำเร็จ</span>}
        {step.result && <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="text-gray-500 underline decoration-gray-300 underline-offset-4 hover:text-gray-900">{open ? 'ซ่อนผล' : 'ดูผล'}</button>}
      </p>
      {open && step.result && <pre className="mt-2 max-h-60 overflow-auto whitespace-pre-wrap break-all rounded-xl bg-gray-50 p-3 text-xs text-gray-600">{prettyJson(step.result)}</pre>}
    </>
  )
}

/** งานที่เขียนข้อมูล: ตอนรออนุมัติโชว์ครบ พอเสร็จย่อเหลือบรรทัดเดียว กดดูรายละเอียดได้ */
function ActionCard({ entry, names, onDecide }: { entry: ToolEntry; names: Map<string, string>; onDecide: Decide }) {
  const [open, setOpen] = useState(false)
  const rows = actionRows(entry.name, entry.input, names)
  const label = TOOL_LABELS[entry.name] ?? entry.name
  const awaiting = entry.status === 'awaiting'
  const toLine = entry.name === 'send_job_details'
  const headline = names.get(String(entry.input.jobId ?? entry.input.planId ?? '')) ?? (typeof entry.input.title === 'string' ? entry.input.title : '')

  const details = (
    <dl className="divide-y divide-gray-100">
      {rows.map((r) => (
        <div key={r.key} className={r.long ? 'py-3' : 'grid grid-cols-[6.5rem_minmax(0,1fr)] gap-3 py-2.5 sm:grid-cols-[8rem_minmax(0,1fr)]'}>
          <dt className="text-sm text-gray-500">{r.label}</dt>
          <dd className={`whitespace-pre-wrap break-words text-base ${r.long ? 'mt-1 text-gray-700' : 'font-medium tabular-nums'} ${r.unknown ? 'text-amber-700' : 'text-gray-900'}`}>{r.value}</dd>
        </div>
      ))}
    </dl>
  )

  if (awaiting) {
    return (
      <section aria-label={`รออนุมัติ: ${label}`} className="panel overflow-hidden rounded-2xl bg-white shadow-[0_12px_32px_-16px_rgb(0_0_0/0.25)] ring-1 ring-gray-200">
        <div className="px-5 pt-5 sm:px-6">
          <p className="text-sm text-gray-500">รอคุณอนุมัติ</p>
          <h3 className="mt-0.5 text-xl font-bold text-gray-900">{label}</h3>
          <div className="mt-3">{details}</div>
        </div>
        <div className="flex flex-col gap-3 bg-gray-50 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <p className="text-sm text-gray-600">{toLine ? 'ส่งแล้วเรียกคืนไม่ได้' : entry.name === 'run_equipment_agent' ? 'ใช้เวลาหลายนาที ย้อนกลับได้จาก Revision' : 'ยังไม่มีอะไรเปลี่ยนจนกว่าจะอนุมัติ'}</p>
          <div className="grid shrink-0 grid-cols-2 gap-2 sm:flex">
            <button type="button" onClick={() => onDecide(entry.id, false)} className="btn btn-line">ไม่อนุมัติ</button>
            <button type="button" onClick={() => onDecide(entry.id, true)} className="btn btn-primary">{toLine ? 'อนุมัติและส่ง' : 'อนุมัติ'}</button>
          </div>
        </div>
      </section>
    )
  }

  const status = entry.status === 'done' ? 'เรียบร้อย' : entry.status === 'running' ? (entry.progress ?? 'กำลังทำ…') : entry.status === 'declined' ? 'ไม่อนุมัติ' : 'ไม่สำเร็จ'
  const lastTrace = entry.trace?.filter((t) => t.kind === 'tool').slice(-1)[0]
  return (
    <section className="rounded-2xl border border-gray-200 bg-white px-4 py-3">
      <div className="flex items-center gap-3">
        <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${entry.status === 'done' ? 'bg-green-100 text-green-700' : entry.status === 'error' ? 'bg-red-100 text-red-700' : 'bg-gray-100 text-gray-500'}`}>
          {entry.status === 'done' ? <CheckIcon className="h-4 w-4" /> : entry.status === 'running' ? <span className="h-4 w-4 animate-spin rounded-full border-2 border-gray-400 border-t-transparent" /> : <XMarkIcon className="h-4 w-4" />}
        </span>
        <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="min-w-0 flex-1 text-left">
          <span className="block break-words font-semibold text-gray-900">{label}{headline && <span className="font-normal text-gray-600"> · {headline}</span>}</span>
          <span className={`flex items-center gap-1 text-sm ${entry.status === 'error' ? 'text-red-600' : 'text-gray-500'}`}>{status}<ChevronDownIcon className={`h-3.5 w-3.5 transition-transform ${open ? 'rotate-180' : ''}`} /></span>
        </button>
        {entry.status === 'done' && entry.link && (
          <Link href={entry.link.href} className="btn btn-quiet shrink-0">{entry.link.label}</Link>
        )}
      </div>
      {entry.status === 'running' && lastTrace?.kind === 'tool' && <p className="mt-2 truncate pl-11 text-sm text-gray-500">{lastTrace.name} {lastTrace.detail}</p>}
      {entry.status === 'error' && entry.result && <p className="mt-2 break-words pl-11 text-sm text-red-600">{entry.result}</p>}
      {open && <div className="mt-2 border-t border-gray-100 pt-1 sm:pl-11">{details}</div>}
    </section>
  )
}

function prettyJson(s: string): string {
  try { return JSON.stringify(JSON.parse(s), null, 1) } catch { return s }
}
