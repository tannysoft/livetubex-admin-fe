'use client'

import { useEffect, useRef, useState } from 'react'
import { ClockIcon, PlusIcon } from '@heroicons/react/24/outline'
import Modal from '@/components/ui/Modal'
import ConfirmDialog from '@/components/ui/ConfirmDialog'
import AgentFeed from '@/components/admin/system-agent/AgentFeed'
import ChatHistory from '@/components/admin/system-agent/ChatHistory'
import Composer from '@/components/admin/system-agent/Composer'
import type { FeedEntry } from '@/components/admin/system-agent/feed'
import { useBrand } from '@/components/BrandProvider'
import { useAuth } from '@/lib/auth-context'
import { getAgentSettings, type AgentEffort } from '@/lib/equipment/agent-settings'
import { appendTrace } from '@/lib/equipment/agent'
import { ALWAYS_CONFIRM, WRITE_TOOLS, executeTool } from '@/lib/system-agent/tools'
import { runTurn, systemAgentErrorMessage, type AgentMessage, type ContentBlock } from '@/lib/system-agent/run'
import {
  createAgentChat, deleteAgentChat, listAgentChats, loadAgentMessages, saveAgentMessages, type AgentChat, type StoredMessage, type ToolMeta,
} from '@/lib/system-agent/history'

const MAX_STEPS = 30

/** ตัวอย่างคำสั่ง — กดแล้วเติมลงช่องพิมพ์ให้แก้ก่อนส่ง */
const STARTERS = [
  { label: 'ดูงานและบัญชี', text: 'งานเดือนหน้ามีอะไรบ้าง และงานไหนยังไม่วางบิล' },
  { label: 'สร้างงาน', text: 'สร้างงาน Concert ABC วันที่ 15-16 พ.ย. ที่อิมแพค อารีน่า ลูกค้า XYZ Entertainment' },
  { label: 'จัดอุปกรณ์', text: 'สร้างแผนให้งาน ATLAS แล้วจัดกล้อง 6 ตัว ATEM 2 M/E พร้อมวาดผังระบบ' },
  { label: 'อัปเดตสถานะบัญชี', text: 'เปลี่ยนสถานะบัญชีงานที่เสร็จแล้วเดือนที่แล้วเป็นรับเงินแล้ว' },
]

/** สร้างแถวที่โชว์จากประวัติที่บันทึกไว้ (ข้อความ API + สถานะ/ลิงก์ของ tool) */
function feedFromHistory(stored: StoredMessage[]): FeedEntry[] {
  const feed: FeedEntry[] = []
  for (const m of stored) {
    if (typeof m.content === 'string') {
      feed.push(m.role === 'user' ? { kind: 'user', text: m.content } : { kind: 'text', text: m.content })
      continue
    }
    for (const b of m.content) {
      if (b.type === 'thinking') feed.push({ kind: 'thinking', text: b.thinking })
      else if (b.type === 'text') feed.push(m.role === 'user' ? { kind: 'user', text: b.text } : { kind: 'text', text: b.text })
      else if (b.type === 'tool_use') feed.push({ kind: 'tool', id: b.id, name: b.name, input: b.input, status: 'done' })
      else if (b.type === 'tool_result') {
        const i = feed.findIndex((e) => e.kind === 'tool' && e.id === b.tool_use_id)
        const meta = m.meta?.[b.tool_use_id]
        if (i >= 0) {
          const t = feed[i] as Extract<FeedEntry, { kind: 'tool' }>
          feed[i] = { ...t, status: meta?.status ?? (b.is_error ? 'error' : 'done'), result: b.content, ...(meta?.link ? { link: meta.link } : {}) }
        }
      }
    }
  }
  return feed
}

/**
 * ผู้ช่วย AI ทั้งระบบ — แชทสั่งงาน: สร้าง/แก้งาน ปฏิทิน สถานะบัญชี สร้างแผน + ให้ผู้ช่วยจัดอุปกรณ์/วาดผัง ส่ง LINE
 * วนรอบที่หน้าเว็บ: Claude (ผ่าน function systemAgent) ขอ tool → รันที่นี่ (tool เขียนข้อมูลต้องกดอนุมัติ) → ส่งผลกลับ
 * ประวัติแชทเก็บใน Firestore (lib/system-agent/history.ts) — บันทึกข้อความ AI พร้อมผลของ tool ทีเดียว (ไม่ค้าง tool_use ที่ไม่มีผล)
 */
export default function SystemAgentPage() {
  const brand = useBrand()
  const { user } = useAuth()
  const [model, setModel] = useState('claude-sonnet-5')
  const [effort, setEffort] = useState<AgentEffort>('medium')
  const [autoApprove, setAutoApprove] = useState(false)
  const [input, setInput] = useState('')
  const [feed, setFeed] = useState<FeedEntry[]>([])
  const [messages, setMessages] = useState<AgentMessage[]>([])
  const [running, setRunning] = useState(false)
  const [usage, setUsage] = useState({ inputTokens: 0, outputTokens: 0 })
  const [chats, setChats] = useState<AgentChat[]>([])
  const [chatId, setChatId] = useState<string | null>(null)
  const [loadingChat, setLoadingChat] = useState(false)
  const [showHistory, setShowHistory] = useState(false)
  const [deleting, setDeleting] = useState<AgentChat | null>(null)
  const [saveError, setSaveError] = useState('')
  const abortRef = useRef<AbortController | null>(null)
  const approvals = useRef(new Map<string, (ok: boolean) => void>())
  const scrollRef = useRef<HTMLDivElement>(null)
  // เลื่อนตามข้อความใหม่เฉพาะตอนอยู่ท้ายแชท — เลื่อนขึ้นไปอ่านของเก่าแล้วไม่ถูกดึงกลับ
  const stickToEnd = useRef(true)
  // บันทึกแล้วถึงข้อความที่เท่าไร + สถานะ tool ต่อข้อความ (index → toolUseId → meta)
  const savedCount = useRef(0)
  const metaRef = useRef<Record<number, Record<string, ToolMeta>>>({})

  useEffect(() => {
    getAgentSettings().then((s) => { setModel(s.defaultModel); setEffort(s.defaultEffort) }).catch(() => {})
  }, [])
  useEffect(() => {
    if (!user) return
    listAgentChats(user.uid).then(setChats).catch((e) => console.error(e))
  }, [user])
  useEffect(() => {
    const el = scrollRef.current
    if (el && stickToEnd.current) el.scrollTop = el.scrollHeight
  }, [feed])

  const pushDelta = (kind: 'thinking' | 'text', text: string) => setFeed((f) => {
    const last = f[f.length - 1]
    if (last && last.kind === kind) return [...f.slice(0, -1), { ...last, text: last.text + text }]
    return [...f, { kind, text }]
  })
  const patchTool = (id: string, patch: Partial<Extract<FeedEntry, { kind: 'tool' }>> | ((t: Extract<FeedEntry, { kind: 'tool' }>) => Partial<Extract<FeedEntry, { kind: 'tool' }>>)) =>
    setFeed((f) => f.map((e) => (e.kind === 'tool' && e.id === id ? { ...e, ...(typeof patch === 'function' ? patch(e) : patch) } : e)))

  const decide = (id: string, ok: boolean) => {
    approvals.current.get(id)?.(ok)
    approvals.current.delete(id)
  }

  /** บันทึกข้อความที่ยังไม่ได้บันทึก — พังก็คุยต่อได้ แค่เตือน */
  const persist = async (id: string, msgs: AgentMessage[], addUsage?: { inputTokens: number; outputTokens: number }) => {
    try {
      await saveAgentMessages(id, msgs, savedCount.current, { meta: metaRef.current, addUsage })
      savedCount.current = msgs.length
      const now = new Date().toISOString()
      setChats((list) => list.map((c) => (c.id === id ? {
        ...c, updatedAt: now, messageCount: msgs.length,
        inputTokens: c.inputTokens + (addUsage?.inputTokens ?? 0), outputTokens: c.outputTokens + (addUsage?.outputTokens ?? 0),
      } : c)).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)))
      setSaveError('')
    } catch (e) {
      console.error('save chat failed', e)
      setSaveError('บันทึกประวัติแชทไม่สำเร็จ — คุยต่อได้ แต่รอบนี้อาจไม่อยู่ในประวัติ')
    }
  }

  /** วนรอบจน Claude ตอบจบ (ไม่ขอ tool แล้ว) */
  const drive = async (id: string, start: AgentMessage[]) => {
    const ctrl = new AbortController()
    abortRef.current = ctrl
    setRunning(true)
    let msgs = start
    let pendingUsage = { inputTokens: 0, outputTokens: 0 }
    const flushUsage = () => { const u = pendingUsage; pendingUsage = { inputTokens: 0, outputTokens: 0 }; return u }
    try {
      for (let step = 0; step < MAX_STEPS; step++) {
        const turn = await runTurn({
          appName: brand.appName, messages: msgs, model, effort, signal: ctrl.signal,
          onEvent: (e) => pushDelta(e.type, e.text),
        })
        setUsage((u) => ({ inputTokens: u.inputTokens + turn.usage.inputTokens, outputTokens: u.outputTokens + turn.usage.outputTokens }))
        pendingUsage = { inputTokens: pendingUsage.inputTokens + turn.usage.inputTokens, outputTokens: pendingUsage.outputTokens + turn.usage.outputTokens }
        msgs = [...msgs, { role: 'assistant', content: turn.content }]
        setMessages(msgs)
        const uses = turn.content.filter((b): b is Extract<ContentBlock, { type: 'tool_use' }> => b.type === 'tool_use')
        if (!uses.length) { await persist(id, msgs, flushUsage()); break }
        if (turn.stop_reason === 'max_tokens') throw new Error('คำตอบยาวเกินจนถูกตัด — ลองสั่งเป็นขั้นเล็กลง')

        const results: ContentBlock[] = []
        const meta: Record<string, ToolMeta> = {}
        for (const tu of uses) {
          const needsApproval = WRITE_TOOLS.has(tu.name) && (!autoApprove || ALWAYS_CONFIRM.has(tu.name))
          setFeed((f) => [...f, { kind: 'tool', id: tu.id, name: tu.name, input: tu.input, status: needsApproval ? 'awaiting' : 'running' }])
          if (needsApproval) {
            const ok = await new Promise<boolean>((resolve) => approvals.current.set(tu.id, resolve))
            if (!ok) {
              patchTool(tu.id, { status: 'declined' })
              meta[tu.id] = { status: 'declined' }
              results.push({ type: 'tool_result', tool_use_id: tu.id, content: 'ผู้ใช้ไม่อนุมัติ action นี้ — ยังไม่ได้ทำ', is_error: true })
              continue
            }
            patchTool(tu.id, { status: 'running' })
          }
          if (ctrl.signal.aborted) throw Object.assign(new Error('หยุดแล้ว'), { name: 'AbortError' })
          try {
            const out = await executeTool(tu.name, tu.input, {
              userEmail: user?.email ?? undefined,
              signal: ctrl.signal,
              onProgress: (text) => patchTool(tu.id, { progress: text }),
              onAgentEvent: (e) => patchTool(tu.id, (t) => ({ trace: appendTrace(t.trace ?? [], e) })),
            })
            patchTool(tu.id, { status: out.isError ? 'error' : 'done', result: out.content, link: out.link, progress: undefined })
            meta[tu.id] = { status: out.isError ? 'error' : 'done', ...(out.link ? { link: out.link } : {}) }
            results.push({ type: 'tool_result', tool_use_id: tu.id, content: out.content.slice(0, 60_000), ...(out.isError ? { is_error: true } : {}) })
          } catch (err) {
            const msg = err instanceof Error ? err.message : String(err)
            patchTool(tu.id, { status: 'error', result: msg, progress: undefined })
            meta[tu.id] = { status: 'error' }
            results.push({ type: 'tool_result', tool_use_id: tu.id, content: `ผิดพลาด: ${msg}`, is_error: true })
          }
        }
        msgs = [...msgs, { role: 'user', content: results }]
        metaRef.current[msgs.length - 1] = meta
        setMessages(msgs)
        // ข้อความ AI (tool_use) + ผลของ tool บันทึกคู่กัน
        await persist(id, msgs, flushUsage())
      }
    } catch (err) {
      setFeed((f) => [...f, { kind: 'error', text: systemAgentErrorMessage(err) }])
      // บทสนทนาต้องจบด้วยคำตอบของ tool_use ทุกตัว ไม่งั้นรอบหน้า API ปฏิเสธ → ตัดรอบที่ค้างทิ้ง
      const last = msgs[msgs.length - 1]
      if (last?.role === 'assistant' && Array.isArray(last.content) && last.content.some((b) => b.type === 'tool_use')) msgs = msgs.slice(0, -1)
      setMessages(msgs)
      await persist(id, msgs, flushUsage())
    } finally {
      for (const [tid] of approvals.current) decide(tid, false)
      abortRef.current = null
      setRunning(false)
    }
  }

  const send = async (text = input) => {
    const t = text.trim()
    if (!t || running || !user) return
    setInput('')
    stickToEnd.current = true
    setFeed((f) => [...f, { kind: 'user', text: t }])
    // ข้อความ user ต่อกัน 2 อันไม่ได้ (เช่น รอบก่อน error) → รวมเข้าอันเดิม (บันทึกทับข้อความนั้น)
    const last = messages[messages.length - 1]
    const merged = last?.role === 'user' && typeof last.content === 'string'
    const next: AgentMessage[] = merged
      ? [...messages.slice(0, -1), { role: 'user', content: `${last.content}\n\n${t}` }]
      : [...messages, { role: 'user', content: t }]
    if (merged) savedCount.current = Math.min(savedCount.current, next.length - 1)
    setMessages(next)
    let id = chatId
    if (!id) {
      try {
        id = await createAgentChat({ uid: user.uid, email: user.email ?? undefined, title: t, model })
        const now = new Date().toISOString()
        setChats((list) => [{ id: id!, title: t.slice(0, 80), ownerUid: user.uid, inputTokens: 0, outputTokens: 0, messageCount: 0, createdAt: now, updatedAt: now }, ...list])
        setChatId(id)
      } catch (e) {
        console.error(e)
        setFeed((f) => [...f, { kind: 'error', text: 'สร้างแชทไม่สำเร็จ (ยังไม่ได้ deploy firestore rules?)' }])
        return
      }
    }
    void drive(id, next)
  }

  const stop = () => {
    abortRef.current?.abort()
    for (const [id] of approvals.current) decide(id, false)
  }

  const newChat = () => {
    if (running) return
    setChatId(null); setFeed([]); setMessages([]); setUsage({ inputTokens: 0, outputTokens: 0 })
    savedCount.current = 0; metaRef.current = {}; setShowHistory(false); setSaveError('')
  }

  const openChat = async (c: AgentChat) => {
    if (running || c.id === chatId) { setShowHistory(false); return }
    setLoadingChat(true)
    stickToEnd.current = true
    setShowHistory(false)
    try {
      const stored = await loadAgentMessages(c.id)
      setChatId(c.id)
      setMessages(stored.map(({ role, content }) => ({ role, content })))
      setFeed(feedFromHistory(stored))
      metaRef.current = Object.fromEntries(stored.filter((m) => m.meta).map((m) => [m.seq, m.meta!]))
      savedCount.current = stored.length
      setUsage({ inputTokens: c.inputTokens, outputTokens: c.outputTokens })
      setSaveError('')
    } catch (e) {
      console.error(e)
      setFeed([{ kind: 'error', text: 'โหลดแชทไม่สำเร็จ' }])
    } finally {
      setLoadingChat(false)
    }
  }

  const removeChat = async (c: AgentChat) => {
    await deleteAgentChat(c.id)
    setChats((list) => list.filter((x) => x.id !== c.id))
    if (c.id === chatId) newChat()
  }

  const awaiting = feed.some((e) => e.kind === 'tool' && e.status === 'awaiting')
  const empty = !loadingChat && feed.length === 0
  const history = (
    <ChatHistory
      chats={chats} activeId={chatId} disabled={running} onOpen={(c) => void openChat(c)}
      onDelete={(c) => { setShowHistory(false); setDeleting(c) }}
    />
  )

  return (
    <div className="flex h-[calc(100dvh-8rem)] gap-8 lg:h-[calc(100dvh-4rem)]">
      <aside className="hidden w-64 shrink-0 flex-col xl:flex">
        <button type="button" onClick={newChat} disabled={running || empty} className="btn btn-line w-full"><PlusIcon className="h-4 w-4" /> แชทใหม่</button>
        <div className="mt-5 flex-1 overflow-y-auto">{history}</div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="mx-auto flex w-full max-w-3xl items-center justify-between gap-3 pb-3">
          <h1 className="text-2xl font-bold text-gray-900 sm:text-3xl">ผู้ช่วย AI</h1>
          <div className="flex items-center gap-2 xl:hidden">
            <button type="button" onClick={() => setShowHistory(true)} className="btn btn-quiet"><ClockIcon className="h-4 w-4" /> ประวัติ</button>
            <button type="button" onClick={newChat} disabled={running || empty} aria-label="แชทใหม่" title="แชทใหม่" className="btn btn-quiet"><PlusIcon className="h-4 w-4" /></button>
          </div>
        </header>

        <div
          ref={scrollRef}
          onScroll={(e) => { const el = e.currentTarget; stickToEnd.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80 }}
          className="min-h-0 flex-1 overflow-y-auto"
        >
          <div className={`mx-auto w-full max-w-3xl px-1 pb-8 pt-3 ${empty ? 'flex min-h-full flex-col justify-center' : ''}`}>
            {loadingChat && (
              <div className="space-y-4" aria-label="กำลังโหลดแชท">
                <div className="skeleton ml-auto h-12 w-3/5 rounded-3xl" />
                <div className="skeleton h-5 w-4/5 rounded-full" />
                <div className="skeleton h-5 w-2/3 rounded-full" />
              </div>
            )}
            {empty && (
              <>
                <h2 className="text-3xl font-bold leading-tight text-gray-900 sm:text-4xl">วันนี้ให้ช่วยเรื่องอะไร</h2>
                <p className="mt-2 text-base text-gray-600">ค้นข้อมูลให้เอง และขออนุมัติก่อนสร้างหรือแก้ทุกครั้ง</p>
                <ul className="mt-6 divide-y divide-gray-200 border-y border-gray-200">
                  {STARTERS.map((s) => (
                    <li key={s.label}>
                      <button type="button" onClick={() => setInput(s.text)} className="grid w-full gap-x-6 gap-y-0.5 px-1 py-3.5 text-left hover:bg-gray-50 sm:grid-cols-[10rem_minmax(0,1fr)]">
                        <span className="font-semibold text-gray-900">{s.label}</span>
                        <span className="text-gray-600">{s.text}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            )}
            {!loadingChat && !empty && <AgentFeed key={chatId ?? 'new'} feed={feed} running={running} onDecide={decide} />}
          </div>
        </div>

        <div className="mx-auto w-full max-w-3xl pt-2">
          <Composer
            value={input} onChange={setInput} onSend={() => void send()} onStop={stop} running={running} awaiting={awaiting} disabled={loadingChat}
            model={model} onModel={setModel} effort={effort} onEffort={setEffort} autoApprove={autoApprove} onAutoApprove={setAutoApprove}
          />
          {(saveError || usage.inputTokens > 0) && (
            <p className="flex flex-wrap justify-between gap-x-4 px-2 pt-2 text-xs text-gray-500">
              <span className="text-amber-700">{saveError}</span>
              {usage.inputTokens > 0 && <span className="tabular-nums">ใช้ไป {(usage.inputTokens + usage.outputTokens).toLocaleString()} token</span>}
            </p>
          )}
        </div>
      </div>

      <Modal isOpen={showHistory} onClose={() => setShowHistory(false)} title="ประวัติแชท">{history}</Modal>

      <ConfirmDialog
        isOpen={!!deleting}
        onClose={() => setDeleting(null)}
        onConfirm={() => { if (deleting) void removeChat(deleting); setDeleting(null) }}
        title="ลบแชท"
        message={`ลบแชท "${deleting?.title ?? ''}" และข้อความทั้งหมด? (ข้อมูลที่ผู้ช่วยสร้าง/แก้ไปแล้วไม่ถูกลบ)`}
        confirmLabel="ลบ"
        danger
      />
    </div>
  )
}
