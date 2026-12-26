'use client'

import { useEffect, useState } from 'react'
import { CheckIcon, ClipboardDocumentIcon } from '@heroicons/react/24/outline'
import {
  DEFAULT_LINE_CONFIG,
  channelIdFromLiffId,
  getLineConfig,
  isValidChannelId,
  isValidLiffId,
  saveLineConfig,
  type LineConfig,
} from '@/lib/line-config'
import FormSection from '@/components/ui/FormSection'
import { Note, SaveBar, SettingsFrame, SettingsHeader, SettingsSkeleton, type SaveResult } from '@/components/admin/settings/SettingsUI'
import LineGroupsSection from '@/components/admin/LineGroupsSection'
import { lineWebhookUrl } from '@/lib/line-groups'

/** ค่า 1 บรรทัดที่ต้องเอาไปวางที่อื่น — กดทั้งแถวเพื่อคัดลอก */
function CopyRow({ label, value, hint }: { label: string; value: string; hint?: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <li>
      <button
        type="button"
        onClick={() => {
          navigator.clipboard.writeText(value).then(() => {
            setCopied(true)
            setTimeout(() => setCopied(false), 1500)
          })
        }}
        className="flex w-full items-center gap-4 px-5 py-4 text-left transition-colors hover:bg-gray-50"
      >
        <span className="min-w-0 flex-1">
          <span className="block text-sm text-gray-500">{label}</span>
          <span className="mt-0.5 block break-all font-medium text-gray-900">{value}</span>
          {hint && <span className="mt-1 block text-sm text-gray-500">{hint}</span>}
        </span>
        <span className={`flex shrink-0 items-center gap-1.5 text-sm font-semibold ${copied ? 'text-green-700' : 'text-brand'}`}>
          {copied ? <CheckIcon className="h-4 w-4" /> : <ClipboardDocumentIcon className="h-4 w-4" />}
          {copied ? 'คัดลอกแล้ว' : 'คัดลอก'}
        </span>
      </button>
    </li>
  )
}

export default function LineSettingsPage() {
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [data, setData] = useState<LineConfig>(DEFAULT_LINE_CONFIG)
  /** ค่าที่บันทึกไว้ล่าสุด */
  const [base, setBase] = useState<LineConfig>(DEFAULT_LINE_CONFIG)
  const [origin, setOrigin] = useState('')
  const [toast, setToast] = useState<SaveResult>(null)

  useEffect(() => {
    // อ่าน origin พร้อมกับ config — ทั้งคู่ใช้แค่ตอน render หลัง loading เสร็จ
    // (อ่าน window ตอน render ตรงๆ ไม่ได้ เพราะหน้านี้ถูก prerender ตอน build)
    getLineConfig()
      .then((c) => {
        setData(c)
        setBase(c)
        setOrigin(window.location.origin)
      })
      .catch(() => setToast({ type: 'fail', message: 'โหลดค่าไม่สำเร็จ' }))
      .finally(() => setLoading(false))
  }, [])

  const handleSave = async () => {
    if (!isValidLiffId(data.liffId)) {
      setToast({ type: 'fail', message: 'รูปแบบ LIFF ID ไม่ถูกต้อง (เช่น 2009681467-TEcRBohh)' })
      return
    }
    const channelId = data.loginChannelId.trim() || channelIdFromLiffId(data.liffId)
    if (!isValidChannelId(channelId)) {
      setToast({ type: 'fail', message: 'Channel ID ต้องเป็นตัวเลข 8–12 หลัก' })
      return
    }
    setSaving(true)
    try {
      const next = { ...data, loginChannelId: channelId }
      await saveLineConfig(next)
      setData(next)
      setBase(next)
      setToast({ type: 'ok', message: 'บันทึกแล้ว ทีมงานต้องปิดแล้วเปิดหน้า LINE ใหม่' })
    } catch (e) {
      console.error(e)
      setToast({ type: 'fail', message: 'บันทึกไม่สำเร็จ' })
    } finally {
      setSaving(false)
    }
  }

  const liffValid = isValidLiffId(data.liffId)
  const channelBad = !!data.loginChannelId && !isValidChannelId(data.loginChannelId)
  const dirty = data.liffId !== base.liffId || data.loginChannelId !== base.loginChannelId

  return (
    <SettingsFrame className="space-y-8">
      <SettingsHeader title="LINE" hint="เชื่อมหน้าทีมงานใน LINE กับระบบ และจัดการกลุ่มที่ส่งข้อความได้" />

      {loading ? <SettingsSkeleton /> : (
        <div>
          <FormSection title="การเชื่อมต่อ" hint="ค่าจาก LINE Developers Console มีผลทันทีหลังบันทึก">
            <div>
              <label className="field-label" htmlFor="line-liff">LIFF ID <span className="req">*</span></label>
              <input
                id="line-liff"
                value={data.liffId}
                onChange={(e) => {
                  const liffId = e.target.value
                  // channel ID ที่ derive มาเอง ให้อัพเดตตาม LIFF ID
                  // (ถ้าแอดมินพิมพ์ทับเองแล้ว จะไม่ไปยุ่ง)
                  const derived = channelIdFromLiffId(data.liffId)
                  const keepManual = data.loginChannelId !== '' && data.loginChannelId !== derived
                  setToast(null)
                  setData({
                    ...data,
                    liffId,
                    loginChannelId: keepManual ? data.loginChannelId : channelIdFromLiffId(liffId),
                  })
                }}
                placeholder="2009681467-TEcRBohh"
                aria-invalid={!!data.liffId && !liffValid}
                className="field"
              />
              {data.liffId && !liffValid
                ? <p className="mt-1.5 text-sm text-red-600">ต้องเป็นตัวเลข ขีด แล้วตามด้วยรหัส เช่น 2009681467-TEcRBohh</p>
                : <p className="mt-1.5 text-sm text-gray-500">อยู่ใน LINE Login channel แท็บ LIFF</p>}
            </div>
            <div>
              <label className="field-label" htmlFor="line-channel">Login Channel ID</label>
              <input
                id="line-channel"
                value={data.loginChannelId}
                onChange={(e) => { setToast(null); setData({ ...data, loginChannelId: e.target.value }) }}
                placeholder={channelIdFromLiffId(data.liffId) || '2009681467'}
                aria-invalid={channelBad}
                className="field"
              />
              {channelBad
                ? <p className="mt-1.5 text-sm text-red-600">ต้องเป็นตัวเลข 8–12 หลัก</p>
                : <p className="mt-1.5 text-sm text-gray-500">เติมให้เองจากตัวเลขหน้าขีด แก้เฉพาะเมื่อใช้คนละ channel</p>}
            </div>
            <div className="sm:col-span-2">
              <Note tone={dirty ? 'danger' : 'neutral'}>
                Login Channel ID ใช้กันคนนอกสวมรอยเข้าระบบ <span className="font-semibold">ถ้าใส่ผิด ทีมงานจะเข้าระบบไม่ได้ทุกคน</span>{' '}
                การแก้มีผลภายในไม่กี่นาที และคนที่เปิดหน้า LINE ค้างไว้ต้องเปิดใหม่
              </Note>
            </div>
          </FormSection>

          <FormSection title="ค่าที่ต้องไปวางใน LINE" hint="กดคัดลอก แล้ววางใน LINE Developers Console ตามชื่อช่อง">
            <ul className="divide-y divide-gray-100 overflow-hidden rounded-2xl bg-white ring-1 ring-gray-200 sm:col-span-2">
              <CopyRow label="LIFF Endpoint URL" value={`${origin}/freelancer`} />
              <CopyRow label="Callback URL (LINE Login)" value={`${origin}/freelancer`} />
              {liffValid && <CopyRow label="ลิงก์สำหรับส่งให้ทีมงาน" value={`https://liff.line.me/${data.liffId}`} />}
              {lineWebhookUrl() && (
                <CopyRow
                  label="Webhook URL (Messaging API)"
                  value={lineWebhookUrl()}
                  hint="เปิด Use webhook และ Allow bot to join group chats ใน LINE Official Account Manager ด้วย"
                />
              )}
            </ul>
          </FormSection>

          <LineGroupsSection />

          <FormSection title="รหัสลับของบอท" hint="รหัสที่ใช้ส่งข้อความในนามบริษัท ตั้งใจไม่ให้แก้หรือดูจากหน้านี้">
            <div className="space-y-3 sm:col-span-2">
              <p className="text-gray-600">
                เก็บไว้ใน Google Secret Manager ผู้ดูแลระบบตั้งด้วยคำสั่งนี้ แล้ว deploy functions ใหม่หนึ่งครั้ง
              </p>
              <pre className="overflow-x-auto rounded-2xl bg-gray-50 px-5 py-4 font-sans text-sm leading-7 text-gray-800">
                firebase functions:secrets:set LINE_CHANNEL_ACCESS_TOKEN{'\n'}firebase functions:secrets:set LINE_CHANNEL_SECRET
              </pre>
              <p className="text-sm text-gray-500">Channel secret ใช้ตรวจว่าข้อมูลกลุ่มมาจาก LINE จริง</p>
            </div>
          </FormSection>

          <SaveBar dirty={dirty} saving={saving} result={toast} onSave={handleSave} onReset={() => { setData(base); setToast(null) }} />
        </div>
      )}
    </SettingsFrame>
  )
}
