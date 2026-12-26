'use client'

import { ArrowUpIcon, StopIcon } from '@heroicons/react/24/solid'
import FormListbox from '@/components/ui/FormListbox'
import FormCheckbox from '@/components/ui/FormCheckbox'
import { AGENT_MODELS, type AgentEffort } from '@/lib/equipment/agent-settings'

const EFFORTS = [{ value: 'low', label: 'คิดเร็ว' }, { value: 'medium', label: 'คิดปานกลาง' }, { value: 'high', label: 'คิดละเอียด' }]
const PILL = 'min-h-9 rounded-full px-3 text-sm text-gray-600 hover:bg-gray-100'

export default function Composer({
  value, onChange, onSend, onStop, running, awaiting, disabled, model, onModel, effort, onEffort, autoApprove, onAutoApprove,
}: {
  value: string; onChange: (v: string) => void; onSend: () => void; onStop: () => void
  running: boolean; awaiting: boolean; disabled: boolean
  model: string; onModel: (v: string) => void; effort: AgentEffort; onEffort: (v: AgentEffort) => void
  autoApprove: boolean; onAutoApprove: (v: boolean) => void
}) {
  return (
    <form
      onSubmit={(e) => { e.preventDefault(); onSend() }}
      className="rounded-3xl border border-gray-300 bg-white shadow-[0_8px_24px_-16px_rgb(0_0_0/0.25)] transition-colors focus-within:border-ink"
    >
      <textarea
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); onSend() } }}
        rows={2}
        aria-label="ข้อความถึงผู้ช่วย AI"
        placeholder={awaiting ? 'รอคุณอนุมัติรายการด้านบน' : running ? 'ผู้ช่วยกำลังทำงาน พิมพ์รอไว้ได้' : 'พิมพ์สิ่งที่อยากให้ช่วย'}
        className="block max-h-44 min-h-16 w-full resize-none bg-transparent px-5 pt-4 text-base leading-relaxed text-gray-900 outline-none field-sizing-content placeholder:text-gray-500"
      />
      <div className="flex items-end justify-between gap-2 px-3 pb-3">
        <div className="flex min-w-0 flex-wrap items-center gap-x-1 gap-y-1">
          <FormListbox value={model} onChange={onModel} options={AGENT_MODELS.map((m) => ({ value: m.id, label: m.label }))} buttonClassName={`${PILL} max-w-44`} optionsClassName="min-w-56" />
          <FormListbox value={effort} onChange={(v) => onEffort(v as AgentEffort)} options={EFFORTS} buttonClassName={PILL} optionsClassName="min-w-40" />
          <span className="px-3 py-1.5" title="ทำทันทีโดยไม่ถาม ยกเว้นการส่ง LINE">
            <FormCheckbox size="sm" checked={autoApprove} onChange={onAutoApprove} label={<span className="text-sm text-gray-600">อนุมัติอัตโนมัติ (ยกเว้น LINE)</span>} />
          </span>
        </div>
        {running ? (
          <button type="button" onClick={onStop} aria-label="หยุด" title="หยุด" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-ink text-white"><StopIcon className="h-5 w-5" /></button>
        ) : (
          <button type="submit" disabled={disabled || !value.trim()} aria-label="ส่ง" title="ส่ง (Enter)" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-brand text-white hover:bg-brand-dark disabled:bg-gray-200 disabled:text-gray-400"><ArrowUpIcon className="h-5 w-5" /></button>
        )}
      </div>
    </form>
  )
}
