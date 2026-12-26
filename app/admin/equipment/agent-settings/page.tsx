'use client'

import FormListbox from '@/components/ui/FormListbox'
import { Disclosure, DisclosureButton, DisclosurePanel, RadioGroup } from '@headlessui/react'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { ArrowLeftIcon, ArrowUturnLeftIcon, ChevronDownIcon } from '@heroicons/react/24/outline'
import FormSection from '@/components/ui/FormSection'
import { Note, RadioCard, SaveBar, SettingsFrame, SettingsHeader, SettingsSkeleton } from '@/components/admin/settings/SettingsUI'
import ConfirmDialog from '@/components/ui/ConfirmDialog'
import {
  AGENT_EFFORTS, AGENT_MODELS, AGENT_TOOL_NAMES, DEFAULT_AGENT_EFFORT, type AgentEffort, DEFAULT_AGENT_RULES, DEFAULT_SYSTEM_PROMPT, MODEL_ID_PATTERN,
  getAgentSettings, saveAgentSettings, type AgentSettings,
} from '@/lib/equipment/agent-settings'

const MAX_PROMPT = 30000
const MAX_RULES = 8000

/**
 * ตั้งค่าผู้ช่วย AI จัดอุปกรณ์ — รุ่นเริ่มต้น, กฎการต่อสายของทีม, system prompt ของ LangGraph agent
 * บันทึกที่ settings/equipmentAgent · ส่งไปกับทุกคำสั่ง (server ไม่เก็บ prompt เอง)
 */
export default function AgentSettingsPage() {
  const [settings, setSettings] = useState<AgentSettings | null>(null)
  const [prompt, setPrompt] = useState('')
  const [rules, setRules] = useState('')
  const [model, setModel] = useState('')
  const [customModel, setCustomModel] = useState('')
  const [effort, setEffort] = useState<AgentEffort>(DEFAULT_AGENT_EFFORT)
  const [phaseModels, setPhaseModels] = useState({ items: '', wiring: '' })
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState('')
  const [confirmReset, setConfirmReset] = useState<'prompt' | 'rules' | null>(null)

  /** เติมฟอร์มจากค่าที่บันทึกไว้ — ใช้ตอนโหลดและตอนกดยกเลิก */
  const applySettings = (s: AgentSettings) => {
    setPrompt(s.systemPrompt.trim() || DEFAULT_SYSTEM_PROMPT)
    setRules(s.rules)
    const known = AGENT_MODELS.some((m) => m.id === s.defaultModel)
    setModel(known ? s.defaultModel : 'custom')
    setCustomModel(known ? '' : s.defaultModel)
    setEffort(s.defaultEffort)
    setPhaseModels(s.phaseModels)
    setError('')
  }

  useEffect(() => {
    let alive = true
    getAgentSettings()
      .then((s) => {
        if (!alive) return
        setSettings(s)
        applySettings(s)
      })
      .catch((e) => { if (alive) setError(e instanceof Error ? e.message : 'โหลดตั้งค่าไม่สำเร็จ') })
    return () => { alive = false }
  }, [])

  const chosenModel = model === 'custom' ? customModel.trim() : model
  const promptIsDefault = prompt.trim() === DEFAULT_SYSTEM_PROMPT.trim()
  const dirty = !!settings && (
    prompt.trim() !== (settings.systemPrompt.trim() || DEFAULT_SYSTEM_PROMPT).trim()
    || rules !== settings.rules
    || chosenModel !== settings.defaultModel
    || effort !== settings.defaultEffort
    || phaseModels.items !== settings.phaseModels.items || phaseModels.wiring !== settings.phaseModels.wiring
  )
  // ชื่อ tool ที่หายไปจาก prompt ที่แก้ — ไม่ใช่ error (โมเดลยังเห็นคำอธิบาย tool) แต่มักแปลว่าลบขั้นตอนสำคัญทิ้ง
  const missingTools = promptIsDefault ? [] : ['search_inventory', 'add_items', 'connect', 'validate', 'finish'].filter((t) => !prompt.includes(t))

  const save = async () => {
    if (!settings) return
    if (!MODEL_ID_PATTERN.test(chosenModel)) { setError('model ID ต้องขึ้นต้นด้วย claude- และมีแต่ a-z 0-9 . -'); return }
    if (!prompt.trim()) { setError('system prompt ว่างไม่ได้ — กดคืนค่าเริ่มต้นแทน'); return }
    if (prompt.length > MAX_PROMPT) { setError(`system prompt ยาวเกิน ${MAX_PROMPT.toLocaleString()} ตัวอักษร`); return }
    if (rules.length > MAX_RULES) { setError(`กฎของทีมยาวเกิน ${MAX_RULES.toLocaleString()} ตัวอักษร`); return }
    setSaving(true)
    setError('')
    try {
      const next: AgentSettings = { systemPrompt: promptIsDefault ? '' : prompt, rules, defaultModel: chosenModel, defaultEffort: effort, phaseModels }
      await saveAgentSettings(next)
      setSettings(next)
      setSaved(true)
      setTimeout(() => setSaved(false), 2500)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'บันทึกไม่สำเร็จ')
    } finally {
      setSaving(false)
    }
  }

  if (!settings) {
    return error ? <Note tone="danger">{error}</Note> : <SettingsSkeleton rows={4} />
  }

  return (
    <SettingsFrame>
      <Link href="/admin/equipment/plans" className="mb-2 inline-flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-800">
        <ArrowLeftIcon className="h-4 w-4" /> แผนจัดอุปกรณ์
      </Link>
      <SettingsHeader title="ตั้งค่าผู้ช่วยจัดอุปกรณ์" hint="เลือกรุ่น AI และบอกวิธีต่อสายของทีม ให้ผู้ช่วยจัดของและร่างผังระบบได้ตรงใจ" />

      <FormSection title="รุ่นเริ่มต้น" hint="ใช้ทุกครั้งที่เปิดผู้ช่วย เปลี่ยนเฉพาะครั้งได้ในหน้าต่างผู้ช่วย">
        <RadioGroup value={model} onChange={setModel} aria-label="รุ่นเริ่มต้น" className="grid gap-2.5 sm:col-span-2 sm:grid-cols-2">
          {AGENT_MODELS.map((m) => <RadioCard key={m.id} value={m.id} title={m.label} detail={m.hint} />)}
          <RadioCard value="custom" title="รุ่นอื่น" detail="ใส่รหัสรุ่นเอง สำหรับรุ่นใหม่ที่ยังไม่อยู่ในรายการ" />
        </RadioGroup>
        {model === 'custom' && (
          <label className="block sm:col-span-2">
            <span className="field-label">รหัสรุ่น (model ID)</span>
            <input className="field" value={customModel} onChange={(e) => setCustomModel(e.target.value)} placeholder="เช่น claude-sonnet-5" aria-invalid={!!customModel && !MODEL_ID_PATTERN.test(customModel.trim())} />
          </label>
        )}
      </FormSection>

      <FormSection title="รุ่นแยกตามขั้น" hint="ใช้เมื่อแบ่งงานเป็น 2 ขั้น ส่วนคำสั่งแก้ร่างต่อใช้รุ่นที่เลือกในหน้าต่างผู้ช่วยเสมอ">
        {([['items', 'ขั้น 1: จัดของและวางผัง 3D'], ['wiring', 'ขั้น 2: โยงผังระบบ']] as const).map(([key, label]) => (
          <div key={key}>
            <span className="field-label">{label}</span>
            <FormListbox
              value={phaseModels[key]}
              onChange={(v) => setPhaseModels((p) => ({ ...p, [key]: v }))}
              options={[
                { value: '', label: 'ตามที่เลือกในหน้าต่างผู้ช่วย' },
                ...AGENT_MODELS.map((m) => ({ value: m.id, label: m.label })),
                // model ID ที่ไม่อยู่ในรายการ (ตั้งไว้ก่อน) — ยังโชว์ค่าเดิม
                ...(phaseModels[key] && !AGENT_MODELS.some((m) => m.id === phaseModels[key]) ? [{ value: phaseModels[key], label: phaseModels[key] }] : []),
              ]}
            />
          </div>
        ))}
      </FormSection>

      <FormSection title="ระดับความคิด" hint="ยิ่งคิดละเอียดยิ่งช้า ส่วนใหญ่ใช้ “สมดุล” ก็พอ รุ่น Haiku 4.5 ไม่มีตัวเลือกนี้">
        <RadioGroup value={effort} onChange={setEffort} aria-label="ระดับความคิดเริ่มต้น" className="grid gap-2.5 sm:col-span-2 sm:grid-cols-3">
          {AGENT_EFFORTS.map((e) => <RadioCard key={e.id} value={e.id} title={e.label} detail={e.hint} />)}
        </RadioGroup>
      </FormSection>

      <FormSection title="กฎการต่อสายของทีม" hint="มาก่อนแนวทางทั่วไปเสมอ เขียนเป็นข้อ ขึ้นต้นด้วย “-” และเรียกชื่ออุปกรณ์ให้ตรงกับในสต็อก">
        <div className="sm:col-span-2">
          <textarea aria-label="กฎการต่อสายของทีม" className="field leading-relaxed" rows={8} value={rules} onChange={(e) => setRules(e.target.value)} aria-invalid={rules.length > MAX_RULES} placeholder="- กล้อง … ต้องต่อผ่าน … ก่อนเข้าสวิตเชอร์" />
          <TextFooter length={rules.length} max={MAX_RULES} resetLabel="ใช้กฎตั้งต้น" onReset={rules !== DEFAULT_AGENT_RULES ? () => setConfirmReset('rules') : undefined} />
        </div>
      </FormSection>

      <FormSection title="คำสั่งหลักของผู้ช่วย" hint="System prompt สำหรับผู้ดูแลระบบ ระบบเติมข้อมูลแผนและคำสั่งผู้ใช้ให้เอง ถ้าไม่แก้จะได้เวอร์ชันใหม่อัตโนมัติ">
        <div className="space-y-3 sm:col-span-2">
          <div>
            <div className="mb-1.5 flex items-center justify-between gap-3">
              <span className="field-label !mb-0">System prompt</span>
              <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${promptIsDefault ? 'bg-gray-100 text-gray-600' : 'bg-amber-100 text-amber-800'}`}>
                {promptIsDefault ? 'ค่าเริ่มต้น' : 'แก้ไขแล้ว'}
              </span>
            </div>
            <textarea aria-label="System prompt" className="field leading-relaxed" rows={18} value={prompt} onChange={(e) => setPrompt(e.target.value)} aria-invalid={!prompt.trim() || prompt.length > MAX_PROMPT} spellCheck={false} />
            <TextFooter length={prompt.length} max={MAX_PROMPT} resetLabel="คืนค่าเริ่มต้น" onReset={!promptIsDefault ? () => setConfirmReset('prompt') : undefined} />
          </div>
          {missingTools.length > 0 && (
            <Note tone="warn">ข้อความที่แก้ไม่ได้พูดถึง {missingTools.join(', ')} ผู้ช่วยอาจข้ามขั้นตอนนั้น โดยเฉพาะ validate และ finish ที่ใช้ตรวจและส่งร่าง</Note>
          )}
          <Disclosure>
            <DisclosureButton className="group flex items-center gap-1.5 text-sm text-gray-600 hover:text-gray-900">
              <ChevronDownIcon className="h-4 w-4 transition-transform group-data-open:rotate-180" />
              เครื่องมือที่ผู้ช่วยเรียกได้ {AGENT_TOOL_NAMES.length} อย่าง
            </DisclosureButton>
            <DisclosurePanel className="flex flex-wrap gap-1.5">
              {AGENT_TOOL_NAMES.map((t) => <code key={t} className="break-all rounded-md bg-gray-100 px-1.5 py-0.5 text-xs text-gray-600">{t}</code>)}
            </DisclosurePanel>
          </Disclosure>
        </div>
      </FormSection>

      <SaveBar
        dirty={dirty}
        saving={saving}
        result={error ? { type: 'fail', message: error } : saved ? { type: 'ok', message: 'บันทึกแล้ว' } : null}
        onSave={save}
        onReset={() => applySettings(settings)}
      />

      <ConfirmDialog
        isOpen={!!confirmReset}
        title={confirmReset === 'prompt' ? 'คืนค่า system prompt' : 'ใช้กฎตั้งต้น'}
        message={confirmReset === 'prompt' ? 'ข้อความที่แก้ไว้จะถูกแทนด้วยค่าเริ่มต้น (มีผลเมื่อกดบันทึก)' : 'กฎที่เขียนไว้จะถูกแทนด้วยกฎตั้งต้น (มีผลเมื่อกดบันทึก)'}
        confirmLabel="คืนค่า"
        onConfirm={() => {
          if (confirmReset === 'prompt') setPrompt(DEFAULT_SYSTEM_PROMPT)
          else setRules(DEFAULT_AGENT_RULES)
          setConfirmReset(null)
        }}
        onClose={() => setConfirmReset(null)}
      />
    </SettingsFrame>
  )
}

/** แถวใต้ช่องข้อความยาว — ปุ่มคืนค่า + จำนวนตัวอักษร */
function TextFooter({ length, max, resetLabel, onReset }: { length: number; max: number; resetLabel: string; onReset?: () => void }) {
  return (
    <div className="mt-1.5 flex min-h-7 items-center justify-between gap-3">
      {onReset ? (
        <button type="button" onClick={onReset} className="inline-flex items-center gap-1.5 text-sm text-gray-600 hover:text-gray-900">
          <ArrowUturnLeftIcon className="h-4 w-4" /> {resetLabel}
        </button>
      ) : <span />}
      <span className={`text-xs tabular-nums ${length > max ? 'text-red-600' : 'text-gray-500'}`}>{length.toLocaleString()} / {max.toLocaleString()}</span>
    </div>
  )
}
