import { Fragment, type ReactNode } from 'react'
import Link from 'next/link'

/** ลิงก์จาก AI: เปิดได้เฉพาะหน้าในระบบและ http(s) */
function safeHref(href: string): string | null {
  if (/^\/(?![/\\])/.test(href)) return href
  return /^https?:\/\//i.test(href) ? href : null
}

function inline(text: string): ReactNode[] {
  const out: ReactNode[] = []
  const re = /\*\*(.+?)\*\*|`([^`]+)`|\[([^\]]+)\]\(([^)\s]+)\)/g
  let last = 0
  for (const m of text.matchAll(re)) {
    if (m.index > last) out.push(text.slice(last, m.index))
    const key = m.index
    if (m[1] !== undefined) out.push(<strong key={key} className="font-semibold text-gray-900">{inline(m[1])}</strong>)
    else if (m[2] !== undefined) out.push(<code key={key} className="rounded-md bg-gray-100 px-1.5 py-0.5 text-[0.9em] text-gray-800">{m[2]}</code>)
    else {
      const href = safeHref(m[4])
      const cls = 'font-medium text-brand underline decoration-brand/30 underline-offset-4 hover:decoration-brand'
      if (!href) out.push(m[3])
      else if (href.startsWith('/')) out.push(<Link key={key} href={href} className={cls}>{m[3]}</Link>)
      else out.push(<a key={key} href={href} target="_blank" rel="noopener noreferrer" className={cls}>{m[3]}</a>)
    }
    last = m.index + m[0].length
  }
  if (last < text.length) out.push(text.slice(last))
  return out
}

const cells = (line: string) => line.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim())
const isDivider = (line?: string) => !!line && line.includes('-') && line.includes('|') && /^[\s|:-]+$/.test(line)
const ITEM = /^(\s*)(?:[-*•]|(\d+)[.)])\s+(.*)$/
const HEADING = /^#{1,6}\s+(.*)$/
const FENCE = /^\s*```/
const RULE = /^\s*(?:-{3,}|\*{3,})\s*$/

/** ข้อความของผู้ช่วย: Markdown ส่วนที่ใช้จริง (หัวข้อ รายการ ตาราง ตัวหนา ลิงก์) — สร้างเป็น element ไม่ใช้ HTML ดิบ */
export default function AgentText({ text }: { text: string }) {
  const lines = text.split('\n')
  const blocks: ReactNode[] = []
  let i = 0
  while (i < lines.length) {
    const line = lines[i]
    const key = i
    if (!line.trim()) { i++; continue }
    if (FENCE.test(line)) {
      const body: string[] = []
      for (i++; i < lines.length && !FENCE.test(lines[i]); i++) body.push(lines[i])
      i++
      blocks.push(<pre key={key} className="overflow-x-auto whitespace-pre-wrap rounded-2xl bg-gray-50 p-4 text-sm">{body.join('\n')}</pre>)
      continue
    }
    if (RULE.test(line)) { blocks.push(<hr key={key} className="border-gray-200" />); i++; continue }
    const heading = line.match(HEADING)
    if (heading) { blocks.push(<h3 key={key} className="pt-1 text-lg font-bold text-gray-900">{inline(heading[1])}</h3>); i++; continue }
    if (line.includes('|') && isDivider(lines[i + 1])) {
      const head = cells(line)
      const rows: string[][] = []
      for (i += 2; i < lines.length && lines[i].includes('|'); i++) rows.push(cells(lines[i]))
      blocks.push(
        <div key={key} className="overflow-x-auto rounded-2xl border border-gray-200">
          <table className="w-full text-left text-sm">
            <thead className="bg-gray-50 text-gray-500">
              <tr>{head.map((c, k) => <th key={k} className="whitespace-nowrap px-4 py-2.5 font-medium">{inline(c)}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {rows.map((r, n) => <tr key={n}>{head.map((_, k) => <td key={k} className="min-w-28 px-4 py-3 align-top tabular-nums">{inline(r[k] ?? '')}</td>)}</tr>)}
            </tbody>
          </table>
        </div>,
      )
      continue
    }
    if (ITEM.test(line)) {
      const items: { depth: number; mark: string; text: string }[] = []
      for (; i < lines.length; i++) {
        const m = lines[i].match(ITEM)
        if (!m) break
        items.push({ depth: Math.min(2, Math.floor(m[1].length / 2)), mark: m[2] ? `${m[2]}.` : '', text: m[3] })
      }
      blocks.push(
        <ul key={key} className="space-y-1.5">
          {items.map((it, n) => (
            <li key={n} className="flex gap-2.5" style={{ marginLeft: `${it.depth * 1.75}rem` }}>
              {it.mark
                ? <span className="min-w-5 shrink-0 font-semibold tabular-nums text-gray-500">{it.mark}</span>
                : <span className="mt-[0.7em] h-1.5 w-1.5 shrink-0 rounded-full bg-gray-300" aria-hidden />}
              <span className="min-w-0">{inline(it.text)}</span>
            </li>
          ))}
        </ul>,
      )
      continue
    }
    const para: string[] = [line]
    for (i++; i < lines.length; i++) {
      const l = lines[i]
      if (!l.trim() || ITEM.test(l) || HEADING.test(l) || FENCE.test(l) || RULE.test(l) || (l.includes('|') && isDivider(lines[i + 1]))) break
      para.push(l)
    }
    blocks.push(<p key={key}>{para.map((l, n) => <Fragment key={n}>{n > 0 && <br />}{inline(l.replace(/^>\s?/, ''))}</Fragment>)}</p>)
  }
  return <div className="space-y-3.5 break-words text-base leading-relaxed text-gray-700">{blocks}</div>
}
