'use client'

import { TrashIcon } from '@heroicons/react/24/outline'
import type { AgentChat } from '@/lib/system-agent/history'
import { formatDate } from '@/lib/utils'

const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`

function groupChats(chats: AgentChat[]) {
  const now = new Date()
  const today = dayKey(now)
  const yesterday = dayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1))
  const groups = [{ label: 'วันนี้', items: [] as AgentChat[] }, { label: 'เมื่อวาน', items: [] as AgentChat[] }, { label: 'ก่อนหน้านี้', items: [] as AgentChat[] }]
  for (const c of chats) {
    const k = dayKey(new Date(c.updatedAt))
    groups[k === today ? 0 : k === yesterday ? 1 : 2].items.push(c)
  }
  return groups.filter((g) => g.items.length)
}

function when(iso: string, older: boolean) {
  const d = new Date(iso)
  if (!older) return d.toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' })
  const pad = (n: number) => String(n).padStart(2, '0')
  return formatDate(`${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`)
}

export default function ChatHistory({ chats, activeId, disabled, onOpen, onDelete }: {
  chats: AgentChat[]; activeId: string | null; disabled: boolean; onOpen: (c: AgentChat) => void; onDelete: (c: AgentChat) => void
}) {
  if (!chats.length) return <p className="px-3 py-6 text-sm text-gray-500">ยังไม่มีแชทเก่า</p>
  return (
    <div className="space-y-5">
      {groupChats(chats).map((g) => (
        <section key={g.label}>
          <h2 className="px-3 pb-1 text-sm font-medium text-gray-500">{g.label}</h2>
          <ul className="space-y-0.5">
            {g.items.map((c) => {
              const active = c.id === activeId
              return (
                <li key={c.id} className={`group flex items-center rounded-xl ${active ? 'bg-gray-100' : 'hover:bg-gray-50'}`}>
                  <button type="button" onClick={() => onOpen(c)} disabled={disabled} aria-current={active || undefined} className="min-w-0 flex-1 px-3 py-2.5 text-left disabled:cursor-not-allowed disabled:opacity-60">
                    <span className={`block truncate text-base ${active ? 'font-semibold text-gray-900' : 'text-gray-700'}`}>{c.title}</span>
                    <span className="block text-xs tabular-nums text-gray-500">{when(c.updatedAt, g.label === 'ก่อนหน้านี้')}</span>
                  </button>
                  <button type="button" onClick={() => onDelete(c)} disabled={disabled} aria-label={`ลบแชท ${c.title}`} className="mr-1 flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-gray-400 hover:text-red-600 focus-visible:opacity-100 disabled:hidden lg:opacity-0 lg:group-hover:opacity-100">
                    <TrashIcon className="h-4 w-4" />
                  </button>
                </li>
              )
            })}
          </ul>
        </section>
      ))}
    </div>
  )
}
