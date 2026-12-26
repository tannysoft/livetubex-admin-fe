'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowUpTrayIcon, PlusIcon, TrashIcon } from '@heroicons/react/24/outline'
import {
  DEFAULT_COMPANY_SETTINGS,
  getCompanySettings,
  saveCompanySettings,
} from '@/lib/accounting/company-settings'
import { uploadCompanySignature, getStorageDownloadUrl } from '@/lib/firebase-storage'
import type { BankAccount, CompanySettings } from '@/lib/types'
import FormSection from '@/components/ui/FormSection'
import { Note, SaveBar, SettingsFrame, SettingsHeader, SettingsSkeleton, type SaveResult } from '@/components/admin/settings/SettingsUI'

const emptyBank: BankAccount = { bankName: '', accountNo: '', accountName: '', branch: '' }

export default function CompanySettingsPage() {
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [data, setData] = useState<CompanySettings>(DEFAULT_COMPANY_SETTINGS)
  const [saved, setSaved] = useState<CompanySettings>(DEFAULT_COMPANY_SETTINGS)
  const [savedSignatureUrl, setSavedSignatureUrl] = useState<string | null>(null)
  const [loadFailed, setLoadFailed] = useState(false)
  const [toast, setToast] = useState<SaveResult>(null)
  const [signatureUrl, setSignatureUrl] = useState<string | null>(null)
  const [uploadingSig, setUploadingSig] = useState(false)
  const sigInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    async function load() {
      try {
        const s = await getCompanySettings()
        setData(s)
        setSaved(s)
        if (s.signaturePath) {
          try {
            const url = await getStorageDownloadUrl(s.signaturePath)
            setSignatureUrl(url)
            setSavedSignatureUrl(url)
          } catch { /* ignore */ }
        }
      } catch {
        setLoadFailed(true)
      } finally {
        setLoading(false)
      }
    }
    load()
  }, [])

  const handleSignatureUpload = async (file: File) => {
    setUploadingSig(true)
    try {
      const path = await uploadCompanySignature(file)
      setData((prev) => ({ ...prev, signaturePath: path }))
      const url = await getStorageDownloadUrl(path)
      setSignatureUrl(url)
      setToast({ type: 'ok', message: 'อัปโหลดลายเซ็นแล้ว กดบันทึกเพื่อใช้งาน' })
    } catch (e) {
      console.error(e)
      setToast({ type: 'fail', message: 'อัปโหลดลายเซ็นไม่สำเร็จ กรุณาลองใหม่' })
    } finally {
      setUploadingSig(false)
    }
  }

  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), 4000)
    return () => clearTimeout(t)
  }, [toast])

  const handleSave = async () => {
    setSaving(true)
    try {
      await saveCompanySettings(data)
      setSaved(data)
      setSavedSignatureUrl(signatureUrl)
      setToast({ type: 'ok', message: 'บันทึกข้อมูลบริษัทเรียบร้อย' })
    } catch {
      setToast({ type: 'fail', message: 'บันทึกไม่สำเร็จ กรุณาลองใหม่' })
    } finally {
      setSaving(false)
    }
  }

  const update = <K extends keyof CompanySettings>(key: K, value: CompanySettings[K]) => {
    setData((prev) => ({ ...prev, [key]: value }))
  }

  const addBank = () => {
    setData((prev) => ({ ...prev, bankAccounts: [...prev.bankAccounts, { ...emptyBank }] }))
  }

  const updateBank = (idx: number, key: keyof BankAccount, value: string) => {
    setData((prev) => ({
      ...prev,
      bankAccounts: prev.bankAccounts.map((b, i) => (i === idx ? { ...b, [key]: value } : b)),
    }))
  }

  const removeBank = (idx: number) => {
    setData((prev) => ({ ...prev, bankAccounts: prev.bankAccounts.filter((_, i) => i !== idx) }))
  }

  const reset = () => {
    setData(saved)
    setSignatureUrl(savedSignatureUrl)
    setToast(null)
  }

  const dirty = JSON.stringify(data) !== JSON.stringify(saved)

  const text = (key: 'name' | 'nameEn' | 'taxId' | 'branch' | 'phone' | 'email' | 'website', props?: { type?: string; placeholder?: string }) => (
    <input
      value={data[key] ?? ''}
      onChange={(e) => update(key, e.target.value)}
      className="field"
      {...props}
    />
  )

  return (
    <SettingsFrame>
      <SettingsHeader title="ข้อมูลบริษัท" hint="ใช้ออกใบเสนอราคา ใบแจ้งหนี้ ใบกำกับภาษี และใบเสร็จ" />

      {loading ? (
        <SettingsSkeleton rows={3} />
      ) : loadFailed ? (
        <Note tone="danger">โหลดข้อมูลบริษัทไม่สำเร็จ กรุณารีเฟรชหน้านี้ก่อนแก้ไข เพื่อไม่ให้ทับข้อมูลเดิม</Note>
      ) : (
        <>
          <FormSection title="ชื่อและที่อยู่" hint="พิมพ์ที่หัวเอกสารทุกใบ">
            <Field label="ชื่อบริษัท (ไทย)" required wide>{text('name')}</Field>
            <Field label="ชื่อบริษัท (อังกฤษ)" wide>{text('nameEn')}</Field>
            <Field label="เลขทะเบียนนิติบุคคล" required>{text('taxId', { placeholder: 'ตัวเลข 13 หลัก' })}</Field>
            <Field label="สาขา" required>{text('branch')}</Field>
            <Field label="ที่อยู่" required wide>
              <textarea value={data.address} onChange={(e) => update('address', e.target.value)} rows={3} className="field" />
            </Field>
          </FormSection>

          <FormSection title="ช่องทางติดต่อ" hint="ให้ลูกค้าติดต่อกลับจากเอกสาร">
            <Field label="เบอร์โทร">{text('phone', { type: 'tel' })}</Field>
            <Field label="อีเมล">{text('email', { type: 'email' })}</Field>
            <Field label="เว็บไซต์" wide>{text('website')}</Field>
          </FormSection>

          <FormSection title="ภาษีมูลค่าเพิ่ม" hint="อัตราตั้งต้นของเอกสารใหม่">
            <Field label="อัตรา VAT (%)">
              <input
                type="number"
                value={data.vatRate}
                onChange={(e) => update('vatRate', Number(e.target.value))}
                className="field tabular-nums"
                min={0}
                max={100}
              />
            </Field>
          </FormSection>

          <FormSection title="บัญชีรับโอน" hint="แสดงในใบแจ้งหนี้ให้ลูกค้าโอนเงิน">
            <div className="sm:col-span-2 space-y-4">
              {data.bankAccounts.map((bank, idx) => (
                <div key={idx} className="rounded-2xl border border-gray-200 p-4 sm:p-5">
                  <div className="mb-4 flex items-center justify-between gap-3">
                    <h3 className="min-w-0 truncate font-semibold text-gray-900">{bank.bankName.trim() || `บัญชีที่ ${idx + 1}`}</h3>
                    <button
                      type="button"
                      onClick={() => removeBank(idx)}
                      aria-label={`ลบบัญชี ${bank.bankName.trim() || idx + 1}`}
                      className="-m-1.5 shrink-0 rounded-lg p-2.5 text-gray-500 transition-colors hover:bg-red-50 hover:text-red-600"
                    >
                      <TrashIcon className="h-5 w-5" />
                    </button>
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="ธนาคาร">
                      <input value={bank.bankName} onChange={(e) => updateBank(idx, 'bankName', e.target.value)} className="field" placeholder="เช่น กสิกรไทย" />
                    </Field>
                    <Field label="สาขา">
                      <input value={bank.branch ?? ''} onChange={(e) => updateBank(idx, 'branch', e.target.value)} className="field" />
                    </Field>
                    <Field label="เลขบัญชี">
                      <input value={bank.accountNo} onChange={(e) => updateBank(idx, 'accountNo', e.target.value)} className="field tabular-nums" inputMode="numeric" />
                    </Field>
                    <Field label="ชื่อบัญชี">
                      <input value={bank.accountName} onChange={(e) => updateBank(idx, 'accountName', e.target.value)} className="field" />
                    </Field>
                  </div>
                </div>
              ))}
              {data.bankAccounts.length === 0 && (
                <p className="text-sm text-gray-600">ยังไม่มีบัญชี ใบแจ้งหนี้จะไม่แสดงช่องทางโอนเงิน</p>
              )}
              <button type="button" onClick={addBank} className="btn btn-quiet">
                <PlusIcon className="h-4 w-4" />
                เพิ่มบัญชี
              </button>
            </div>
          </FormSection>

          <FormSection title="ลายเซ็นผู้มีอำนาจ" hint="แสดงท้ายเอกสาร PDF ใช้ไฟล์ PNG พื้นหลังโปร่งใส ขนาดประมาณ 400×200 px">
            <div className="sm:col-span-2 space-y-4">
              <div className="flex h-44 items-end justify-center rounded-2xl border border-gray-200 bg-white px-6 pb-5">
                <div className="flex w-64 max-w-full flex-col items-center">
                  {signatureUrl && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={signatureUrl} alt="ลายเซ็นปัจจุบัน" className="max-h-24 max-w-full object-contain" />
                  )}
                  <span className="mt-2 w-full border-t border-gray-300 pt-2 text-center text-sm text-gray-600">
                    {signatureUrl ? 'ผู้มีอำนาจลงนาม' : data.signaturePath ? 'มีลายเซ็นแล้ว แต่แสดงภาพไม่ได้' : 'ยังไม่มีลายเซ็น'}
                  </span>
                </div>
              </div>
              <input
                ref={sigInputRef}
                type="file"
                accept="image/png,image/jpeg"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0]
                  if (file) handleSignatureUpload(file)
                  e.target.value = ''
                }}
              />
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => sigInputRef.current?.click()} disabled={uploadingSig} className="btn btn-quiet">
                  <ArrowUpTrayIcon className="h-4 w-4" />
                  {uploadingSig ? 'กำลังอัปโหลด…' : data.signaturePath ? 'เปลี่ยนลายเซ็น' : 'อัปโหลดลายเซ็น'}
                </button>
                {data.signaturePath && (
                  <button
                    type="button"
                    onClick={() => {
                      setData((prev) => ({ ...prev, signaturePath: '' }))
                      setSignatureUrl(null)
                    }}
                    disabled={uploadingSig}
                    className="btn text-red-600 hover:bg-red-50"
                  >
                    ลบลายเซ็น
                  </button>
                )}
              </div>
            </div>
          </FormSection>

          <SaveBar dirty={dirty} saving={saving} result={toast} onSave={handleSave} onReset={reset} blocked={uploadingSig ? 'กำลังอัปโหลดลายเซ็น' : undefined} />
        </>
      )}
    </SettingsFrame>
  )
}

function Field({ label, required, wide, children }: { label: string; required?: boolean; wide?: boolean; children: ReactNode }) {
  return (
    <label className={`block min-w-0 ${wide ? 'sm:col-span-2' : ''}`}>
      <span className="field-label">
        {label} {required && <span className="req">*</span>}
      </span>
      {children}
    </label>
  )
}
