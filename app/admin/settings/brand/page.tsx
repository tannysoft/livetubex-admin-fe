'use client'

import { useEffect, useRef, useState } from 'react'
import { ArrowUpTrayIcon, CheckIcon, HomeIcon, VideoCameraIcon, WalletIcon } from '@heroicons/react/24/outline'
import {
  DEFAULT_BRAND,
  getBrand,
  isValidHexColor,
  monoLogoSvg,
  sanitizeSvg,
  saveBrand,
  type BrandSettings,
} from '@/lib/brand'
import { resetPdfBrand } from '@/lib/accounting/pdf/brand-runtime'
import { getStorageDownloadUrl, uploadBrandAsset } from '@/lib/firebase-storage'
import FormSection from '@/components/ui/FormSection'
import { Note, SaveBar, SettingsFrame, SettingsHeader, SettingsSkeleton, type SaveResult } from '@/components/admin/settings/SettingsUI'

/** บังคับ SVG ให้พอดีกรอบ ไม่ว่าไฟล์ต้นทางจะกำหนดขนาดมาอย่างไร */
const fitSvg = (svg: string) => svg.replace(
  /^<svg\b([^>]*)>/i,
  (_m, a: string) =>
    `<svg${a.replace(/\s(width|height|style|preserveAspectRatio)\s*=\s*("[^"]*"|'[^']*')/gi, '')}` +
    ` width="100%" height="100%" preserveAspectRatio="xMinYMid meet" style="display:block">`,
)

const PRESET_COLORS = ['#f73727', '#2563eb', '#059669', '#7c3aed', '#db2777', '#ea580c', '#0891b2', '#111827']

export default function BrandSettingsPage() {
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [data, setData] = useState<BrandSettings>(DEFAULT_BRAND)
  /** ค่าที่บันทึกไว้ล่าสุด — เทียบว่ามีการแก้ค้างอยู่ไหม */
  const [base, setBase] = useState<{ data: BrandSettings; logoUrl: string | null }>({ data: DEFAULT_BRAND, logoUrl: null })
  const [toast, setToast] = useState<SaveResult>(null)
  const [logoUrl, setLogoUrl] = useState<string | null>(null)
  const [uploading, setUploading] = useState<'brand-logo' | 'celebration' | null>(null)
  const svgInputRef = useRef<HTMLInputElement>(null)
  const pngInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    getBrand()
      .then(async (b) => {
        setData(b)
        setBase({ data: b, logoUrl: null })
        if (b.logoImagePath) {
          try {
            const url = await getStorageDownloadUrl(b.logoImagePath)
            setLogoUrl(url)
            setBase({ data: b, logoUrl: url })
          } catch {
            /* โลโก้ PDF หาไม่เจอ — ไม่เป็นไร */
          }
        }
      })
      .catch((e) => {
        // ปกติคือยังไม่ได้ deploy firestore rules ตัวใหม่ (publicSettings)
        console.error(e)
        setToast({ type: 'fail', message: 'อ่านแบรนด์ไม่ได้ — ตรวจว่า deploy firestore rules แล้วหรือยัง' })
      })
      .finally(() => setLoading(false))
  }, [])

  const update = <K extends keyof BrandSettings>(key: K, value: BrandSettings[K]) => {
    setToast(null)
    setData((prev) => ({ ...prev, [key]: value }))
  }

  const handleSvgFile = async (file: File) => {
    const text = await file.text()
    const clean = sanitizeSvg(text)
    if (!clean) {
      setToast({ type: 'fail', message: 'ไฟล์นี้ไม่ใช่ SVG ที่ใช้ได้' })
      return
    }
    update('logoSvg', clean)
    setToast({ type: 'ok', message: 'อ่านโลโก้แล้ว — อย่าลืมกด "บันทึก"' })
  }

  const handleAssetUpload = async (kind: 'brand-logo' | 'celebration', file: File) => {
    setUploading(kind)
    try {
      const path = await uploadBrandAsset(kind, file)
      if (kind === 'brand-logo') {
        update('logoImagePath', path)
        setLogoUrl(await getStorageDownloadUrl(path))
      } else {
        update('celebrationImage', path)
      }
      setToast({ type: 'ok', message: 'อัพโหลดแล้ว — อย่าลืมกด "บันทึก"' })
    } catch (e) {
      console.error(e)
      setToast({ type: 'fail', message: 'อัพโหลดไม่สำเร็จ' })
    } finally {
      setUploading(null)
    }
  }

  const handleSave = async () => {
    if (!data.appName.trim()) {
      setToast({ type: 'fail', message: 'กรุณากรอกชื่อระบบ' })
      return
    }
    setSaving(true)
    try {
      await saveBrand(data)
      resetPdfBrand()
      setBase({ data, logoUrl })
      setToast({ type: 'ok', message: 'บันทึกแล้ว รีเฟรชหน้าเพื่อดูผลทั้งระบบ' })
    } catch (e) {
      console.error(e)
      setToast({ type: 'fail', message: 'บันทึกไม่สำเร็จ' })
    } finally {
      setSaving(false)
    }
  }

  const colorValid = isValidHexColor(data.primaryColor)
  const dirty = JSON.stringify(data) !== JSON.stringify(base.data)
  const blocked = !data.appName.trim() ? 'กรุณากรอกชื่อระบบ' : !colorValid ? 'รหัสสีไม่ถูกต้อง' : undefined
  const previewColor = colorValid ? data.primaryColor : DEFAULT_BRAND.primaryColor

  const reset = () => {
    setData(base.data)
    setLogoUrl(base.logoUrl)
    setToast(null)
  }

  return (
    <SettingsFrame className="space-y-8">
      <SettingsHeader title="แบรนด์" hint="ชื่อ โลโก้ และสีที่ใช้ทั้งหน้าแอดมิน หน้าทีมงาน อีเมล และเอกสาร PDF" />

      {loading ? <SettingsSkeleton /> : (
        <div>
          {/* ── ตัวอย่างสด — เปลี่ยนตามที่แก้ทันที ก่อนบันทึก ── */}
          <div
            aria-label="ตัวอย่างหน้าตา"
            className="mb-10 grid overflow-hidden rounded-3xl ring-1 ring-gray-200 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]"
            style={{ ['--brand' as string]: previewColor }}
          >
            <div className="flex flex-col justify-between gap-10 bg-brand p-6 text-white sm:p-8">
              <div className="h-8 w-40" dangerouslySetInnerHTML={{ __html: fitSvg(monoLogoSvg(data.logoSvg)) }} />
              <div className="min-w-0">
                <p className="break-words text-2xl font-bold">{data.appName || 'ชื่อระบบ'}</p>
                {data.tagline && <p className="mt-1 break-words text-white/80">{data.tagline}</p>}
              </div>
            </div>
            <div className="flex min-w-0 flex-col gap-6 bg-white p-6 sm:p-8">
              <div className="h-7 w-36 text-gray-900" dangerouslySetInnerHTML={{ __html: fitSvg(data.logoSvg) }} />
              <ul className="max-w-60 space-y-1 text-sm font-medium" aria-hidden="true">
                <li className="flex items-center gap-3 rounded-xl px-3 py-2 text-brand" style={{ backgroundColor: `${previewColor}14` }}>
                  <HomeIcon className="h-5 w-5" /> ภาพรวม
                </li>
                <li className="flex items-center gap-3 px-3 py-2 text-gray-600"><VideoCameraIcon className="h-5 w-5" /> งานถ่ายทอดสด</li>
                <li className="flex items-center gap-3 px-3 py-2 text-gray-600"><WalletIcon className="h-5 w-5" /> โอนเงิน</li>
              </ul>
              <span aria-hidden="true" className="self-start rounded-xl px-5 py-2.5 text-sm font-semibold text-white" style={{ backgroundColor: previewColor }}>
                ปุ่มหลัก
              </span>
            </div>
          </div>

          <FormSection title="ชื่อระบบ" hint="ชื่อไทยแสดงบนหน้าจอและในอีเมล">
            <div>
              <label className="field-label" htmlFor="brand-name">ชื่อภาษาไทย <span className="req">*</span></label>
              <input id="brand-name" value={data.appName} onChange={(e) => update('appName', e.target.value)} className="field" />
            </div>
            <div>
              <label className="field-label" htmlFor="brand-name-en">ชื่อภาษาอังกฤษ</label>
              <input id="brand-name-en" value={data.appNameEn} onChange={(e) => update('appNameEn', e.target.value)} className="field" />
            </div>
            <div>
              <label className="field-label" htmlFor="brand-tagline">คำอธิบายสั้น</label>
              <input id="brand-tagline" value={data.tagline} onChange={(e) => update('tagline', e.target.value)} className="field" />
              <p className="mt-1.5 text-sm text-gray-500">ต่อท้ายชื่อบนแท็บเบราว์เซอร์</p>
            </div>
            <div>
              <label className="field-label" htmlFor="brand-login">อีเมลตัวอย่างหน้าเข้าสู่ระบบ</label>
              <input id="brand-login" value={data.loginEmailPlaceholder} onChange={(e) => update('loginEmailPlaceholder', e.target.value)} className="field" />
              <p className="mt-1.5 text-sm text-gray-500">ตัวอักษรจางๆ ในช่องกรอกอีเมล</p>
            </div>
          </FormSection>

          <FormSection title="สีหลัก" hint="เลือกสีเดียว เฉดอ่อนและเข้มคำนวณให้เอง">
            <div className="flex flex-wrap gap-3 sm:col-span-2">
              {PRESET_COLORS.map((c) => {
                const on = c.toLowerCase() === data.primaryColor.toLowerCase()
                return (
                  <button
                    key={c}
                    type="button"
                    onClick={() => update('primaryColor', c)}
                    style={{ backgroundColor: c, ...(on ? { boxShadow: `0 0 0 3px #fff, 0 0 0 5px ${c}` } : {}) }}
                    className="flex h-10 w-10 items-center justify-center rounded-full text-white transition-transform hover:scale-105"
                    aria-label={`สี ${c}`}
                    aria-pressed={on}
                  >
                    {on && <CheckIcon className="h-5 w-5" strokeWidth={2.5} />}
                  </button>
                )
              })}
            </div>
            <div>
              <label className="field-label" htmlFor="brand-hex">หรือใส่รหัสสีเอง</label>
              <div className="flex items-center gap-3">
                <input
                  type="color"
                  aria-label="เลือกสีจากจานสี"
                  value={previewColor}
                  onChange={(e) => update('primaryColor', e.target.value)}
                  className="h-11 w-14 shrink-0 cursor-pointer rounded-xl border border-gray-200 bg-white p-1"
                />
                <input id="brand-hex" value={data.primaryColor} onChange={(e) => update('primaryColor', e.target.value)} aria-invalid={!colorValid} className="field" />
              </div>
              {!colorValid && <p className="mt-1.5 text-sm text-red-600">ใช้รหัสแบบ #2563eb</p>}
            </div>
          </FormSection>

          <FormSection
            title="โลโก้บนเว็บ"
            hint={<>ไฟล์ SVG ใช้ในเมนู หน้าเข้าสู่ระบบ และหน้าทีมงาน ส่วนที่อยากให้เปลี่ยนตามสีหลัก ให้ใส่ <span className="font-medium text-gray-700">fill=&quot;var(--brand)&quot;</span></>}
          >
            <div className="grid gap-3 sm:col-span-2 sm:grid-cols-2" style={{ ['--brand' as string]: previewColor }}>
              <div className="flex h-28 items-center justify-center rounded-2xl bg-white ring-1 ring-gray-200">
                <div className="h-9 w-44 text-gray-900" dangerouslySetInnerHTML={{ __html: fitSvg(data.logoSvg) }} />
              </div>
              <div className="flex h-28 items-center justify-center rounded-2xl bg-brand">
                <div className="h-9 w-44 text-white" dangerouslySetInnerHTML={{ __html: fitSvg(monoLogoSvg(data.logoSvg)) }} />
              </div>
            </div>
            <div className="flex flex-wrap gap-3 sm:col-span-2">
              <input
                ref={svgInputRef}
                type="file"
                accept=".svg,image/svg+xml"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0]
                  if (f) handleSvgFile(f)
                  e.target.value = ''
                }}
              />
              <button type="button" onClick={() => svgInputRef.current?.click()} className="btn btn-line">
                <ArrowUpTrayIcon className="h-4 w-4" />
                เลือกไฟล์ SVG
              </button>
              {data.logoSvg !== DEFAULT_BRAND.logoSvg && (
                <button type="button" onClick={() => update('logoSvg', DEFAULT_BRAND.logoSvg)} className="btn btn-quiet">ใช้โลโก้เริ่มต้น</button>
              )}
            </div>
          </FormSection>

          <FormSection title="โลโก้ในเอกสาร" hint="ไฟล์ PNG หรือ JPG สำหรับใบเสนอราคา ใบแจ้งหนี้ ใบกำกับภาษี และใบเสร็จ">
            <div className="flex flex-wrap items-center gap-4 sm:col-span-2">
              {logoUrl && (
                <div className="flex h-20 items-center rounded-2xl bg-white px-5 ring-1 ring-gray-200">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={logoUrl} alt="โลโก้ในเอกสาร PDF" className="h-10 max-w-48 object-contain" />
                </div>
              )}
              <input
                ref={pngInputRef}
                type="file"
                accept="image/png,image/jpeg"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0]
                  if (f) handleAssetUpload('brand-logo', f)
                  e.target.value = ''
                }}
              />
              <button type="button" disabled={uploading === 'brand-logo'} onClick={() => pngInputRef.current?.click()} className="btn btn-line">
                <ArrowUpTrayIcon className="h-4 w-4" />
                {uploading === 'brand-logo' ? 'กำลังอัปโหลด…' : data.logoImagePath ? 'เปลี่ยนรูป' : 'อัปโหลดรูป'}
              </button>
            </div>
            {!data.logoImagePath && (
              <div className="sm:col-span-2">
                <Note tone="warn">ยังไม่มีรูป เอกสาร PDF จะใช้โลโก้เริ่มต้นของระบบ</Note>
              </div>
            )}
          </FormSection>

          <SaveBar dirty={dirty} saving={saving} result={toast} blocked={blocked} onSave={handleSave} onReset={reset} />
        </div>
      )}
    </SettingsFrame>
  )
}
