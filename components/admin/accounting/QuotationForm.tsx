'use client'

import { useEffect, useMemo, useState } from 'react'
import FormDatePicker from '@/components/ui/FormDatePicker'
import FormSection, { FormActions } from '@/components/ui/FormSection'
import FormListbox from '@/components/ui/FormListbox'
import CustomerSelect from './CustomerSelect'
import DocumentItemsTable from './DocumentItemsTable'
import DocumentSummary from './DocumentSummary'
import { calcTotals } from '@/lib/accounting/calc'
import { getCompanySettings } from '@/lib/accounting/company-settings'
import { getJobs } from '@/lib/firebase-utils'
import type {
  Customer, DocumentItem, Job, Quotation, QuotationStatus,
} from '@/lib/types'

export interface QuotationFormValue {
  customer: Customer | null
  jobId?: string
  issueDate: string        // YYYY-MM-DD
  validUntil: string       // YYYY-MM-DD
  items: DocumentItem[]
  discountTotal: number
  vatRate: number
  whtRate?: number
  notes?: string
  status: QuotationStatus
}

interface Props {
  defaultValues?: Partial<Quotation>
  onSubmit: (value: QuotationFormValue) => Promise<void>
  onCancel: () => void
  isLoading?: boolean
  /** ถ้า true จะแสดงปุ่ม "บันทึกเป็นแบบร่าง" และ "บันทึกและส่ง" แยกกัน */
  showSplitSave?: boolean
}

const statusOptions: { value: QuotationStatus; label: string }[] = [
  { value: 'draft', label: 'แบบร่าง' },
  { value: 'sent', label: 'ส่งแล้ว' },
  { value: 'accepted', label: 'ตอบรับ' },
  { value: 'rejected', label: 'ปฏิเสธ' },
  { value: 'expired', label: 'หมดอายุ' },
]

function addDays(ymd: string, days: number): string {
  if (!ymd) return ''
  const d = new Date(ymd + 'T00:00:00')
  d.setDate(d.getDate() + days)
  return d.toISOString().slice(0, 10)
}

function todayYmd(): string {
  const d = new Date()
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export default function QuotationForm({ defaultValues, onSubmit, onCancel, isLoading }: Props) {
  const [customer, setCustomer] = useState<Customer | null>(null)
  const [jobId, setJobId] = useState<string>(defaultValues?.jobId ?? '')
  const [jobs, setJobs] = useState<Job[]>([])
  const [issueDate, setIssueDate] = useState<string>(defaultValues?.issueDate?.slice(0, 10) ?? todayYmd())
  const [validUntil, setValidUntil] = useState<string>(defaultValues?.validUntil?.slice(0, 10) ?? addDays(todayYmd(), 30))
  const [items, setItems] = useState<DocumentItem[]>(defaultValues?.items ?? [])
  const [discountTotal, setDiscountTotal] = useState<number>(defaultValues?.discountTotal ?? 0)
  const [vatRate, setVatRate] = useState<number>(defaultValues?.vatRate ?? 7)
  const [whtRate, setWhtRate] = useState<number | undefined>(defaultValues?.whtRate)
  const [notes, setNotes] = useState<string>(defaultValues?.notes ?? '')
  const [status, setStatus] = useState<QuotationStatus>(defaultValues?.status ?? 'draft')
  const [error, setError] = useState<string>('')

  // load default vatRate from companySettings (ถ้าเป็น quotation ใหม่)
  useEffect(() => {
    if (defaultValues) return
    getCompanySettings().then((s) => setVatRate(s.vatRate ?? 7))
  }, [defaultValues])

  // load jobs
  useEffect(() => {
    getJobs().then(setJobs).catch(() => setJobs([]))
  }, [])

  // ถ้ามี defaultValues และมี customerSnapshot — load customer
  useEffect(() => {
    if (!defaultValues?.customerSnapshot) return
    // สร้าง customer-like object จาก snapshot (เพื่อแสดงใน select)
    const snap = defaultValues.customerSnapshot
    setCustomer({
      id: snap.customerId,
      code: snap.code,
      name: snap.name,
      type: snap.type,
      taxId: snap.taxId,
      branch: snap.branch,
      address: snap.address,
      contactPerson: snap.contactPerson,
      isActive: true,
      createdAt: '',
      updatedAt: '',
    })
  }, [defaultValues])

  const totals = useMemo(() => calcTotals({ items, discountTotal, vatRate, whtRate }), [items, discountTotal, vatRate, whtRate])

  const jobOptions = useMemo(() => [
    { value: '', label: '— ไม่อ้างอิงงาน —' },
    ...jobs.map((j) => ({ value: j.id, label: `${j.title} (${j.clientName})` })),
  ], [jobs])

  const handleSubmit = async (overrideStatus?: QuotationStatus) => {
    setError('')
    if (!customer) { setError('กรุณาเลือกลูกค้า'); return }
    if (!issueDate) { setError('กรุณาระบุวันที่ออก'); return }
    if (!validUntil) { setError('กรุณาระบุวันที่ครบกำหนด'); return }
    if (items.length === 0) { setError('กรุณาเพิ่มรายการอย่างน้อย 1 รายการ'); return }

    await onSubmit({
      customer,
      jobId: jobId || undefined,
      issueDate,
      validUntil,
      items,
      discountTotal,
      vatRate,
      whtRate,
      notes: notes || undefined,
      status: overrideStatus ?? status,
    })
  }

  const inputCls = 'field'
  const labelCls = 'field-label'

  return (
    <div className="space-y-6">
      {/* Section: Customer + Dates */}
      <FormSection title="ข้อมูลทั่วไป">
          <div className="sm:col-span-2">
            <label className={labelCls}>ลูกค้า <span className="req">*</span></label>
            <CustomerSelect value={customer?.id ?? null} onChange={setCustomer} invalid={!!error && !customer} />
            {customer && customer.address && (
              <div className="mt-2 border-l-2 border-ink pl-3 text-xs text-gray-600">
                <div className="font-medium text-gray-700">{customer.name} {customer.taxId && <span className="text-gray-500">— {customer.taxId}</span>}</div>
                <div className="text-gray-500 mt-0.5 whitespace-pre-line">{customer.address}</div>
              </div>
            )}
          </div>

          <div>
            <label className={labelCls}>วันที่ออก <span className="req">*</span></label>
            <FormDatePicker value={issueDate} onChange={setIssueDate} buttonClassName={inputCls} />
          </div>

          <div>
            <label className={labelCls}>ใช้ได้ถึงวันที่ <span className="req">*</span></label>
            <FormDatePicker value={validUntil} onChange={setValidUntil} buttonClassName={inputCls} minDate={issueDate || undefined} />
          </div>

          <div className="sm:col-span-2">
            <label className={labelCls}>อ้างอิงงาน (ถ้ามี)</label>
            <FormListbox
              value={jobId}
              onChange={setJobId}
              options={jobOptions}
              buttonClassName={inputCls}
            />
          </div>
      </FormSection>

      {/* Section: Items */}
      <div className="panel pt-5">
        <h2 className="mb-4 text-lg font-bold text-gray-900">รายการ</h2>
        <DocumentItemsTable items={items} onChange={setItems} />
      </div>

      {/* Section: Summary + Notes */}
      <div className="grid grid-cols-1 gap-8 border-t border-gray-200 pt-8 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <h2 className="mb-4 text-lg font-bold text-gray-900">หมายเหตุ / เงื่อนไข</h2>
          <textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            rows={6}
            className={inputCls}
            placeholder="เงื่อนไขการชำระเงิน, การจัดส่ง, หมายเหตุอื่นๆ ที่จะปรากฏในเอกสาร..."
          />

          <div className="mt-4">
            <label className={labelCls}>สถานะ</label>
            <FormListbox
              value={status}
              onChange={(v) => setStatus(v as QuotationStatus)}
              options={statusOptions}
              buttonClassName={inputCls}
            />
          </div>
        </div>

        <div className="lg:col-span-1 space-y-4">
          <DocumentSummary
            totals={totals}
            discountTotal={discountTotal}
            vatRate={vatRate}
            whtRate={whtRate}
            onDiscountChange={setDiscountTotal}
            onVatRateChange={setVatRate}
            onWhtRateChange={setWhtRate}
          />
        </div>
      </div>

      {error && (
        <div className="px-4 py-3 bg-red-50 border border-red-200 rounded-xl text-sm text-red-700">
          {error}
        </div>
      )}

      <FormActions onCancel={onCancel} onSave={() => handleSubmit()} saving={isLoading} />
    </div>
  )
}
