'use client'

import { useState } from 'react'
import { ArrowDownIcon, ArrowUpIcon, PlusIcon, TrashIcon } from '@heroicons/react/24/outline'
import ConfirmDialog from '@/components/ui/ConfirmDialog'
import Modal from '@/components/ui/Modal'
import { ACCOUNTING_COLOR_PRESETS, DEFAULT_ACCOUNTING_STATUSES, saveAccountingStatuses, type AccountingStatusDef } from '@/lib/job-accounting'
import { AccountingPill } from './AccountingStatusMenu'

/** modal แก้สถานะบัญชี (จากหน้างานถ่ายทอดสด) — ตัวแก้เดียวกับหน้า master data /admin/accounting-statuses */
export default function AccountingStatusManager({ statuses, usage, onClose, onSaved }: {
  statuses: AccountingStatusDef[]
  /** จำนวนงานต่อสถานะ — เตือนก่อนลบ */
  usage: Map<string, number>
  onClose: () => void
  onSaved: (list: AccountingStatusDef[]) => void
}) {
  return (
    <Modal isOpen onClose={onClose} title="สถานะทางบัญชี" size="md">
      <AccountingStatusEditor statuses={statuses} usage={usage} onSaved={onSaved} onCancel={onClose} />
    </Modal>
  )
}

/** แก้รายการสถานะบัญชี: ชื่อ, สี (ชุดสี + เลือกเอง), ลำดับ, เพิ่ม/ลบ — id คงเดิมตอนแก้ชื่อ งานที่ตั้งไว้จึงไม่หลุด */
export function AccountingStatusEditor({ statuses, usage, onSaved, onCancel }: {
  statuses: AccountingStatusDef[]
  usage: Map<string, number>
  onSaved: (list: AccountingStatusDef[]) => void
  /** ไม่ส่ง = ไม่มีปุ่มยกเลิก (หน้า master data) */
  onCancel?: () => void
}) {
  const [list, setList] = useState(statuses)
  const [colorOpen, setColorOpen] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState('')
  const [removeTarget, setRemoveTarget] = useState<AccountingStatusDef | null>(null)

  const patch = (id: string, p: Partial<AccountingStatusDef>) => setList((l) => l.map((s) => (s.id === id ? { ...s, ...p } : s)))
  const move = (i: number, d: number) => setList((l) => { const n = [...l]; [n[i], n[i + d]] = [n[i + d], n[i]]; return n })
  const drop = (id: string) => setList((l) => l.filter((x) => x.id !== id))
  /** มีงานใช้อยู่ = ถามก่อน */
  const remove = (s: AccountingStatusDef) => ((usage.get(s.id) ?? 0) > 0 ? setRemoveTarget(s) : drop(s.id))
  const add = () => {
    const color = ACCOUNTING_COLOR_PRESETS.find((c) => !list.some((s) => s.color === c)) ?? ACCOUNTING_COLOR_PRESETS[0]
    setList((l) => [...l, { id: Math.random().toString(36).slice(2, 10), label: '', color }])
  }

  const save = async () => {
    const clean = list.map((s) => ({ ...s, label: s.label.trim() }))
    if (clean.some((s) => !s.label)) { setErr('ใส่ชื่อสถานะให้ครบ'); return }
    setSaving(true)
    try {
      await saveAccountingStatuses(clean)
      setList(clean)
      onSaved(clean)
    } catch (e) {
      console.error(e)
      setErr('บันทึกไม่สำเร็จ')
    } finally {
      setSaving(false)
    }
  }

  const dirty = JSON.stringify(list) !== JSON.stringify(statuses)
  const iconBtn = 'rounded-lg p-2.5 text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-900 disabled:pointer-events-none disabled:opacity-30'

  return (
    <div>
      <ul className="divide-y divide-gray-100 border-y border-gray-200">
        {list.map((s, i) => (
          <li key={s.id} className="py-3">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 sm:flex-nowrap">
              <button
                type="button"
                onClick={() => setColorOpen(colorOpen === s.id ? null : s.id)}
                className="h-11 w-11 shrink-0 rounded-xl ring-1 ring-inset ring-black/10"
                style={{ background: s.color }}
                aria-label={`เปลี่ยนสีของ ${s.label || 'สถานะใหม่'}`}
                aria-expanded={colorOpen === s.id}
              />
              <input
                value={s.label}
                onChange={(e) => { patch(s.id, { label: e.target.value }); setErr('') }}
                placeholder="เช่น วางบิลแล้ว"
                aria-label={`ชื่อสถานะลำดับที่ ${i + 1}`}
                aria-invalid={!!err && !s.label.trim()}
                className="field w-0 min-w-0 flex-1"
              />
              <div className="flex w-full items-center pl-14 sm:w-auto sm:pl-0">
                <span className="mr-auto whitespace-nowrap text-sm tabular-nums text-gray-600 sm:mr-2 sm:w-14 sm:text-right">{usage.get(s.id) ?? 0} งาน</span>
                <button type="button" onClick={() => move(i, -1)} disabled={i === 0} className={iconBtn} aria-label={`เลื่อน ${s.label} ขึ้น`}><ArrowUpIcon className="h-5 w-5" /></button>
                <button type="button" onClick={() => move(i, 1)} disabled={i === list.length - 1} className={iconBtn} aria-label={`เลื่อน ${s.label} ลง`}><ArrowDownIcon className="h-5 w-5" /></button>
                <button type="button" onClick={() => remove(s)} className="rounded-lg p-2.5 text-gray-500 transition-colors hover:bg-red-50 hover:text-red-600" aria-label={`ลบ ${s.label}`}><TrashIcon className="h-5 w-5" /></button>
              </div>
            </div>
            {colorOpen === s.id && (
              <div className="mt-3 flex flex-wrap items-center gap-3 sm:pl-14">
                {ACCOUNTING_COLOR_PRESETS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => patch(s.id, { color: c })}
                    aria-label={`ใช้สี ${c}`}
                    aria-pressed={s.color === c}
                    className={`h-8 w-8 rounded-full ring-offset-2 ${s.color === c ? 'ring-2 ring-gray-900' : ''}`}
                    style={{ background: c }}
                  />
                ))}
                <label className="relative flex h-8 cursor-pointer items-center rounded-full border border-gray-300 px-3 text-sm text-gray-700 focus-within:ring-2 focus-within:ring-gray-900">
                  เลือกสีเอง
                  <input type="color" value={s.color} onChange={(e) => patch(s.id, { color: e.target.value })} className="absolute inset-0 h-full w-full cursor-pointer opacity-0" />
                </label>
                <AccountingPill status={{ ...s, label: s.label || 'ตัวอย่าง' }} />
              </div>
            )}
          </li>
        ))}
        {list.length === 0 && <li className="py-8 text-center text-gray-600">ยังไม่มีสถานะ</li>}
      </ul>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
        <button type="button" onClick={add} className="btn btn-quiet">
          <PlusIcon className="h-4 w-4" />
          เพิ่มสถานะ
        </button>
        <button type="button" onClick={() => { setList(DEFAULT_ACCOUNTING_STATUSES); setErr('') }} className="btn text-gray-600 hover:bg-gray-100">
          ใช้ค่าเริ่มต้น
        </button>
      </div>

      <div className="mt-6 flex items-center gap-2 border-t border-gray-200 pt-5">
        <p role="status" className={`mr-auto text-sm ${err ? 'text-red-600' : 'text-gray-600'}`}>
          {err || (dirty ? 'มีการแก้ไขที่ยังไม่บันทึก' : 'บันทึกครบแล้ว')}
        </p>
        {onCancel
          ? <button type="button" onClick={onCancel} className="btn btn-quiet">ยกเลิก</button>
          : dirty && <button type="button" onClick={() => { setList(statuses); setErr('') }} className="btn btn-quiet">ยกเลิก</button>}
        <button type="button" onClick={save} disabled={saving || !dirty} className="btn btn-primary">
          {saving ? 'กำลังบันทึก…' : 'บันทึก'}
        </button>
      </div>

      <ConfirmDialog
        isOpen={!!removeTarget}
        title={`ลบสถานะ "${removeTarget?.label ?? ''}"`}
        message={`มี ${usage.get(removeTarget?.id ?? '') ?? 0} งานใช้สถานะนี้อยู่ ลบและบันทึกแล้ว งานเหล่านั้นจะเป็น "ไม่ระบุ"`}
        confirmLabel="ลบ"
        onConfirm={() => { if (removeTarget) drop(removeTarget.id); setRemoveTarget(null) }}
        onClose={() => setRemoveTarget(null)}
        danger
      />
    </div>
  )
}
