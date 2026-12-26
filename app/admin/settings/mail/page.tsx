'use client'

import { useEffect, useMemo, useState } from 'react'
import {
  Disclosure,
  DisclosureButton,
  DisclosurePanel,
  Field,
  Input,
  Label,
  RadioGroup,
  Textarea,
} from '@headlessui/react'
import { ArrowPathIcon, ChevronDownIcon, EyeIcon, PaperAirplaneIcon } from '@heroicons/react/24/outline'
import {
  DEFAULT_MAIL_SETTINGS,
  DEFAULT_TEMPLATES,
  EMAIL_TYPES,
  getMailSettings,
  isValidEmail,
  saveMailSettings,
  sendTestEmail,
  unknownVars,
  type EmailKey,
  type MailSettings,
} from '@/lib/mail-settings'
import { previewEmail } from '@/lib/email-preview'
import { useBrand } from '@/components/BrandProvider'
import FormCheckbox from '@/components/ui/FormCheckbox'
import FormListbox from '@/components/ui/FormListbox'
import Modal from '@/components/ui/Modal'
import FormSection from '@/components/ui/FormSection'
import { Note, RadioCard, SaveBar, SettingsFrame, SettingsHeader, SettingsSkeleton, type SaveResult } from '@/components/admin/settings/SettingsUI'

const PROVIDERS = [
  { value: 'resend' as const, title: 'Resend', desc: 'บริการส่งเมล ต้องยืนยันโดเมนก่อน' },
  { value: 'smtp' as const, title: 'SMTP', desc: 'เซิร์ฟเวอร์เมลเดิม เช่น Google Workspace' },
]

const TEMPLATE_FIELDS = [
  { f: 'subject' as const, label: 'หัวข้อเมล', multiline: false },
  { f: 'heading' as const, label: 'บรรทัดรองในแถบสีแบรนด์', multiline: false },
  { f: 'intro' as const, label: 'ย่อหน้านำ ใส่ <strong> <br> ได้', multiline: true },
  { f: 'footer' as const, label: 'ข้อความท้ายเมล', multiline: false },
]

export default function MailSettingsPage() {
  const brand = useBrand()
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [testing, setTesting] = useState(false)
  const [data, setData] = useState<MailSettings>(DEFAULT_MAIL_SETTINGS)
  const [saved, setSaved] = useState<MailSettings | null>(null)
  const [testTo, setTestTo] = useState('')
  const [testKey, setTestKey] = useState<EmailKey>('paymentRequestAdmin')
  const [previewKey, setPreviewKey] = useState<EmailKey | null>(null)
  const [appUrl, setAppUrl] = useState('')
  const [toast, setToast] = useState<SaveResult>(null)
  const [testResult, setTestResult] = useState<SaveResult>(null)
  const [copied, setCopied] = useState('')

  useEffect(() => {
    getMailSettings()
      .then((s) => {
        setData(s)
        setSaved(s)
        setAppUrl(window.location.origin)
      })
      .catch((e) => {
        console.error(e)
        setToast({ type: 'fail', message: 'โหลดค่าไม่สำเร็จ' })
      })
      .finally(() => setLoading(false))
  }, [])

  const patchTpl = (key: EmailKey, field: 'enabled' | 'subject' | 'heading' | 'intro' | 'footer', value: string | boolean) =>
    setData((prev) => ({
      ...prev,
      templates: { ...prev.templates, [key]: { ...prev.templates[key], [field]: value } },
    }))

  const preview = useMemo(() => {
    if (!previewKey) return null
    return previewEmail(previewKey, data.templates[previewKey], brand, appUrl)
  }, [previewKey, data.templates, brand, appUrl])

  const handleSave = async () => {
    if (data.fromEmail && !isValidEmail(data.fromEmail)) {
      setToast({ type: 'fail', message: 'อีเมลผู้ส่งไม่ถูกต้อง' })
      return
    }
    const badRecipient = data.adminRecipients.find((r) => !isValidEmail(r))
    if (badRecipient) {
      setToast({ type: 'fail', message: `อีเมลผู้รับไม่ถูกต้อง: ${badRecipient}` })
      return
    }
    if (data.provider === 'smtp' && (!data.smtp.host || !data.smtp.user)) {
      setToast({ type: 'fail', message: 'เลือก SMTP แล้วต้องกรอก host และ user' })
      return
    }
    setSaving(true)
    try {
      await saveMailSettings(data)
      setSaved(data)
      setToast({ type: 'ok', message: 'บันทึกแล้ว มีผลกับอีเมลฉบับถัดไป' })
    } catch (e) {
      console.error(e)
      setToast({ type: 'fail', message: 'บันทึกไม่สำเร็จ' })
    } finally {
      setSaving(false)
    }
  }

  const handleTest = async () => {
    if (!isValidEmail(testTo)) {
      setTestResult({ type: 'fail', message: 'กรอกอีเมลผู้รับสำหรับทดสอบก่อน' })
      return
    }
    setTesting(true)
    try {
      const { provider } = await sendTestEmail(testTo.trim(), testKey)
      setTestResult({ type: 'ok', message: `ส่งเมลทดสอบผ่าน ${provider} แล้ว ลองเช็กกล่องจดหมาย` })
    } catch (e) {
      const msg = (e as { message?: string })?.message ?? 'ส่งไม่สำเร็จ'
      setTestResult({ type: 'fail', message: `ส่งไม่สำเร็จ: ${msg}` })
    } finally {
      setTesting(false)
    }
  }

  const copyVar = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(id)
      setTimeout(() => setCopied((c) => (c === id ? '' : c)), 1500)
    } catch (e) {
      console.error(e)
    }
  }

  if (loading) return <SettingsSkeleton rows={4} />

  const dirty = saved !== null && JSON.stringify(data) !== JSON.stringify(saved)
  const senderInvalid = !!data.fromEmail && !isValidEmail(data.fromEmail)
  const fromPreview = `${data.fromName || `${brand.appName} Notify`} <${data.fromEmail || '(ยังไม่ได้ตั้งอีเมลผู้ส่ง)'}>`

  return (
    <SettingsFrame>
      <SettingsHeader title="อีเมล" hint="ช่องทางส่ง ผู้ส่ง และข้อความในอีเมลแต่ละประเภท" />

      <div className="mt-8">
        <FormSection title="ช่องทางส่ง" hint="เลือกบริการที่ใช้ส่งอีเมลออกจากระบบ">
          <RadioGroup
            aria-label="ช่องทางส่ง"
            value={data.provider}
            onChange={(v) => setData({ ...data, provider: v })}
            className="grid gap-3 sm:col-span-2 sm:grid-cols-2"
          >
            {PROVIDERS.map((o) => (
              <RadioCard key={o.value} value={o.value} title={o.title} detail={o.desc} />
            ))}
          </RadioGroup>

          {data.provider === 'smtp' && (
            <>
              <Field>
                <Label className="field-label">SMTP host <span className="req">*</span></Label>
                <Input
                  value={data.smtp.host}
                  onChange={(e) => setData({ ...data, smtp: { ...data.smtp, host: e.target.value } })}
                  placeholder="smtp.gmail.com"
                  className="field"
                />
              </Field>
              <Field>
                <Label className="field-label">Port</Label>
                <Input
                  type="number"
                  value={data.smtp.port}
                  onChange={(e) => setData({ ...data, smtp: { ...data.smtp, port: Number(e.target.value) } })}
                  className="field tabular-nums"
                />
              </Field>
              <Field className="sm:col-span-2">
                <Label className="field-label">Username <span className="req">*</span></Label>
                <Input
                  value={data.smtp.user}
                  onChange={(e) => setData({ ...data, smtp: { ...data.smtp, user: e.target.value } })}
                  placeholder="notify@example.com"
                  className="field"
                />
              </Field>
              <FormCheckbox
                className="sm:col-span-2"
                checked={data.smtp.secure}
                onChange={(v) => setData({ ...data, smtp: { ...data.smtp, secure: v } })}
                label="SSL/TLS ตรง (port 465)"
                description="ไม่ติ๊ก = STARTTLS (587)"
              />
            </>
          )}

          <div className="sm:col-span-2">
            <Note>
              {data.provider === 'smtp' ? 'รหัสผ่าน SMTP' : 'API key ของ Resend'} เป็นความลับ ตั้งจากหน้านี้ไม่ได้
              ให้ผู้ดูแลระบบรันคำสั่งนี้ แล้ว deploy functions ใหม่หนึ่งครั้ง
              <code className="mt-2 block break-all rounded-lg bg-white px-3 py-2 text-gray-900 ring-1 ring-gray-200">
                firebase functions:secrets:set {data.provider === 'smtp' ? 'SMTP_PASSWORD' : 'RESEND_API_KEY'}
              </code>
            </Note>
          </div>
        </FormSection>

        <FormSection title="ผู้ส่งและผู้รับ" hint="ชื่อและอีเมลที่ผู้รับเห็นในกล่องจดหมาย">
          <Field>
            <Label className="field-label">ชื่อผู้ส่ง</Label>
            <Input
              value={data.fromName}
              onChange={(e) => setData({ ...data, fromName: e.target.value })}
              placeholder={`${brand.appName} Notify`}
              className="field"
            />
          </Field>
          <Field>
            <Label className="field-label">อีเมลผู้ส่ง</Label>
            <Input
              value={data.fromEmail}
              onChange={(e) => setData({ ...data, fromEmail: e.target.value })}
              placeholder="notify@example.com"
              invalid={senderInvalid}
              className="field"
            />
            <p className={`mt-1.5 text-sm ${senderInvalid ? 'text-red-600' : 'text-gray-500'}`}>
              {senderInvalid ? 'รูปแบบอีเมลไม่ถูกต้อง' : 'โดเมนต้องยืนยันกับผู้ให้บริการแล้ว'}
            </p>
          </Field>
          <p className="min-w-0 text-sm text-gray-500 sm:col-span-2">
            ผู้รับจะเห็นเป็น <span className="break-words font-medium text-gray-900">{fromPreview}</span>
          </p>
          <Field className="sm:col-span-2">
            <Label className="field-label">อีเมลสำหรับตอบกลับ</Label>
            <Input
              value={data.replyTo}
              onChange={(e) => setData({ ...data, replyTo: e.target.value })}
              placeholder="support@example.com"
              className="field"
            />
          </Field>
          <Field className="sm:col-span-2">
            <Label className="field-label">แอดมินที่รับแจ้งเตือน</Label>
            <Textarea
              value={data.adminRecipients.join('\n')}
              onChange={(e) => setData({ ...data, adminRecipients: e.target.value.split('\n').map((s) => s.trim()) })}
              rows={3}
              placeholder={'admin@example.com\naccount@example.com'}
              className="field"
            />
            <p className="mt-1.5 text-sm text-gray-500">บรรทัดละ 1 อีเมล</p>
          </Field>
        </FormSection>

        <FormSection title="ข้อความในอีเมล" hint="แก้ได้เฉพาะข้อความ ส่วนหน้าตาและตารางข้อมูลระบบจัดให้ เพื่อไม่ให้เมลพังหรือเข้า spam">
          <ul className="divide-y divide-gray-100 rounded-2xl ring-1 ring-gray-200 sm:col-span-2">
            {EMAIL_TYPES.map(({ key, label, desc, vars }) => {
              const tpl = data.templates[key]
              const bad = [...new Set([tpl.subject, tpl.heading, tpl.intro, tpl.footer].flatMap((t) => unknownVars(t, vars)))]

              return (
                <Disclosure key={key} as="li">
                  <div className="flex items-start gap-3 p-4">
                    <FormCheckbox
                      size="sm"
                      className="mt-0.5"
                      checked={tpl.enabled}
                      onChange={(v) => patchTpl(key, 'enabled', v)}
                      ariaLabel={`ส่งอีเมล ${label}`}
                    />
                    <DisclosureButton className="group flex min-w-0 flex-1 items-start gap-3 rounded-lg text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-brand">
                      <span className="min-w-0 flex-1">
                        <span className={`block font-semibold ${tpl.enabled ? 'text-gray-900' : 'text-gray-500'}`}>{label}</span>
                        <span className="mt-0.5 block text-sm text-gray-500">{tpl.enabled ? desc : 'ปิดอยู่ ระบบจะไม่ส่งอีเมลนี้'}</span>
                        {bad.length > 0 && <span className="mt-1 block text-sm text-red-600">มีตัวแปรที่ใช้ไม่ได้</span>}
                      </span>
                      <ChevronDownIcon className="mt-0.5 h-5 w-5 shrink-0 text-gray-400 transition-transform group-data-[open]:rotate-180" />
                    </DisclosureButton>
                  </div>

                  <DisclosurePanel className="space-y-4 border-t border-gray-100 p-4 sm:p-5">
                    {TEMPLATE_FIELDS.map(({ f, label: l, multiline }) => (
                      <Field key={f}>
                        <Label className="field-label">{l}</Label>
                        {multiline ? (
                          <Textarea value={tpl[f]} onChange={(e) => patchTpl(key, f, e.target.value)} rows={3} className="field" />
                        ) : (
                          <Input value={tpl[f]} onChange={(e) => patchTpl(key, f, e.target.value)} className="field" />
                        )}
                      </Field>
                    ))}

                    <div>
                      <p className="text-sm text-gray-500">ตัวแปรที่ใช้ได้ กดเพื่อคัดลอก</p>
                      <div className="mt-2 flex flex-wrap gap-2">
                        {vars.map((varName) => {
                          const id = `${key}:${varName}`
                          return (
                            <button
                              key={varName}
                              type="button"
                              onClick={() => copyVar(id, `{{${varName}}}`)}
                              className="rounded-lg bg-gray-100 px-2.5 py-1.5 text-sm text-gray-700 transition-colors hover:bg-gray-200"
                            >
                              {copied === id ? 'คัดลอกแล้ว' : `{{${varName}}}`}
                            </button>
                          )
                        })}
                      </div>
                    </div>

                    {bad.length > 0 && (
                      <Note tone="danger">
                        อีเมลนี้ไม่มี {bad.map((b) => `{{${b}}}`).join(', ')} ตอนส่งจริงจะกลายเป็นค่าว่าง
                      </Note>
                    )}

                    <div className="flex flex-wrap gap-2">
                      <button type="button" onClick={() => setPreviewKey(key)} className="btn btn-line">
                        <EyeIcon className="h-4 w-4" />
                        ดูตัวอย่าง
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setData((prev) => ({
                            ...prev,
                            templates: { ...prev.templates, [key]: { ...DEFAULT_TEMPLATES[key], enabled: tpl.enabled } },
                          }))
                        }
                        className="btn btn-quiet"
                      >
                        <ArrowPathIcon className="h-4 w-4" />
                        คืนข้อความเริ่มต้น
                      </button>
                    </div>
                  </DisclosurePanel>
                </Disclosure>
              )
            })}
          </ul>
        </FormSection>

        <FormSection title="ส่งเมลทดสอบ" hint="ใช้ค่าที่บันทึกไว้แล้ว ข้อมูลในเมลเป็นค่าตัวอย่าง">
          <Field>
            <Label className="field-label">ส่งถึง</Label>
            <Input
              type="email"
              value={testTo}
              onChange={(e) => setTestTo(e.target.value)}
              placeholder="you@example.com"
              className="field"
            />
          </Field>
          <div>
            <p className="field-label">ประเภทอีเมล</p>
            <FormListbox
              value={testKey}
              onChange={(v) => setTestKey(v as EmailKey)}
              options={EMAIL_TYPES.map((t) => ({ value: t.key, label: t.label }))}
            />
          </div>
          <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
            <button type="button" onClick={handleTest} disabled={testing || dirty} className="btn btn-line">
              <PaperAirplaneIcon className="h-4 w-4" />
              {testing ? 'กำลังส่ง…' : 'ส่งทดสอบ'}
            </button>
            {dirty ? (
              <p className="text-sm text-gray-500">บันทึกการแก้ไขก่อน จึงจะส่งทดสอบได้</p>
            ) : testResult && (
              <p role="status" className={`min-w-0 text-sm ${testResult.type === 'ok' ? 'text-green-700' : 'text-red-600'}`}>
                {testResult.message}
              </p>
            )}
          </div>
        </FormSection>

        <SaveBar
          dirty={dirty}
          saving={saving}
          result={toast}
          onSave={handleSave}
          onReset={saved ? () => { setData(saved); setToast(null) } : undefined}
          blocked={saved ? undefined : 'โหลดค่าเดิมไม่สำเร็จ รีเฟรชหน้าก่อนแก้ไข'}
        />
      </div>

      <Modal
        isOpen={previewKey !== null}
        onClose={() => setPreviewKey(null)}
        title={EMAIL_TYPES.find((t) => t.key === previewKey)?.label ?? 'ตัวอย่างอีเมล'}
        size="2xl"
      >
        {preview && (
          <div className="space-y-3">
            <dl className="text-sm rounded-xl border border-gray-200 divide-y divide-gray-100 overflow-hidden">
              <div className="flex gap-3 px-3 py-2">
                <dt className="w-16 shrink-0 text-gray-500">จาก</dt>
                <dd className="min-w-0 flex-1 text-gray-900 text-sm break-all">{fromPreview}</dd>
              </div>
              <div className="flex gap-3 px-3 py-2">
                <dt className="w-16 shrink-0 text-gray-500">หัวข้อ</dt>
                <dd className="min-w-0 flex-1 text-gray-900 font-medium">{preview.subject}</dd>
              </div>
            </dl>

            {/* iframe: กัน CSS ของอีเมลรั่วมาชนกับหน้าแอดมิน และเห็นผลใกล้เคียงของจริง */}
            <iframe
              title="ตัวอย่างอีเมล"
              srcDoc={preview.html}
              sandbox=""
              className="w-full h-[52vh] rounded-xl border border-gray-200 bg-gray-50"
            />

            <p className="text-sm text-gray-500">
              ตัวเลข ชื่อ และตารางเป็น<span className="font-medium">ค่าตัวอย่าง</span>
              ตัวอย่างนี้ใช้ค่าที่กำลังแก้บนจอ ยังไม่ได้บันทึก
            </p>
          </div>
        )}
      </Modal>
    </SettingsFrame>
  )
}
