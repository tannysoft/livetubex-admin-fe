'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  PlusIcon, TrashIcon, DocumentDuplicateIcon, PrinterIcon, ClipboardDocumentListIcon, MagnifyingGlassIcon,
} from '@heroicons/react/24/outline'
import Modal from '@/components/ui/Modal'
import ConfirmDialog from '@/components/ui/ConfirmDialog'
import ActionMenu from '@/components/ui/ActionMenu'
import CountTabs from '@/components/ui/CountTabs'
import { Dot } from '@/components/ui/StatusDot'
import FormListbox from '@/components/ui/FormListbox'
import FormDatePicker from '@/components/ui/FormDatePicker'
import { Skeleton } from '@/components/ui/Skeleton'
import {
  getEquipmentPlans, createEquipmentPlan, deleteEquipmentPlan,
} from '@/lib/equipment/plans'
import { PLAN_STATUSES } from '@/lib/equipment/constants'
import { getJobs } from '@/lib/firebase-utils'
import { THAI_MONTHS_SHORT, formatDate, thaiYear } from '@/lib/utils'
import VideoFormatPicker from '@/components/admin/equipment/VideoFormatPicker'
import RecordingFormatsEditor from '@/components/admin/equipment/RecordingFormatsEditor'
import { DEFAULT_VIDEO_FORMAT, formatShortLabel } from '@/lib/equipment/video-format'
import type { EquipmentPlan, EquipmentPlanStatus, Job, RecordingSpec, VideoFormat } from '@/lib/types'

const inputCls = 'field'

export default function EquipmentPlansPage() {
  const router = useRouter()
  const [plans, setPlans] = useState<EquipmentPlan[]>([])
  const [jobs, setJobs] = useState<Job[]>([])
  const [loading, setLoading] = useState(true)
  const [showCreate, setShowCreate] = useState(false)
  const [creating, setCreating] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<EquipmentPlan | null>(null)

  const [filter, setFilter] = useState<'' | EquipmentPlanStatus>('')
  const [search, setSearch] = useState('')

  const [title, setTitle] = useState('')
  const [jobId, setJobId] = useState('')
  const [date, setDate] = useState('')
  const [location, setLocation] = useState('')
  const [videoFormat, setVideoFormat] = useState<VideoFormat | undefined>(DEFAULT_VIDEO_FORMAT)
  const [recordings, setRecordings] = useState<RecordingSpec[]>([])
  const [error, setError] = useState('')

  const load = async () => {
    setLoading(true)
    try {
      const [p, j] = await Promise.all([getEquipmentPlans(), getJobs()])
      setPlans(p)
      setJobs(j)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load() }, [])

  const pickJob = (id: string) => {
    const prev = jobs.find((j) => j.id === jobId)
    const job = jobs.find((j) => j.id === id)
    setJobId(id)
    // ช่องที่ยังว่าง หรือยังเป็นค่าที่เติมมาจากงานก่อนหน้า → เปลี่ยนตามงานใหม่
    // ช่องที่ผู้ใช้พิมพ์แก้เองแล้ว → ไม่ทับ
    const follows = (current: string, prevValue?: string) => !current.trim() || current === (prevValue ?? '')
    if (follows(title, prev?.title)) setTitle(job?.title ?? '')
    if (follows(date, prev?.date)) setDate(job?.date ?? '')
    if (follows(location, prev?.location)) setLocation(job?.location ?? '')
  }

  const handleCreate = async () => {
    if (!title.trim()) { setError('กรุณากรอกชื่อแผน'); return }
    setCreating(true)
    try {
      const job = jobs.find((j) => j.id === jobId)
      const id = await createEquipmentPlan({
        title: title.trim(),
        jobId: job?.id,
        jobTitle: job?.title,
        date: date || undefined,
        endDate: job?.endDate && date === job.date ? job.endDate : undefined,
        location: location.trim() || undefined,
        videoFormat,
        recordings,
        status: 'draft',
        items: [],
        diagrams: [],
      })
      router.push(`/admin/equipment/plans/edit?id=${id}`)
    } finally {
      setCreating(false)
    }
  }

  /** งาน OB มัก setup ซ้ำเดิม — สำเนาทั้งรายการ+ผัง แล้วล้างสถานะจัดของ */
  const handleDuplicate = async (plan: EquipmentPlan) => {
    const id = await createEquipmentPlan({
      title: `${plan.title} (สำเนา)`,
      location: plan.location,
      videoFormat: plan.videoFormat,
      recordings: plan.recordings ?? [],
      fohFeeds: plan.fohFeeds ?? [],
      status: 'draft',
      notes: plan.notes,
      // สำเนา = งานใหม่ → ค่าเช่ายังไม่ได้ลงบัญชี (ถอด expenseId ไม่งั้นต้นทุนงานใหม่จะไม่ถูกนับ)
      items: plan.items.map((it) => ({ ...it, packed: false, returned: false, expenseId: undefined, expenseCode: undefined })),
      diagrams: plan.diagrams,
      layouts: plan.layouts ?? [],
      extraCosts: (plan.extraCosts ?? []).map((c) => ({ ...c, expenseId: undefined, expenseCode: undefined })),
    })
    router.push(`/admin/equipment/plans/edit?id=${id}`)
  }

  const handleDelete = async () => {
    if (!deleteTarget) return
    await deleteEquipmentPlan(deleteTarget.id)
    setDeleteTarget(null)
    await load()
  }

  const keyword = search.trim().toLowerCase()
  const shown = plans.filter((p) => (!filter || p.status === filter)
    && (!keyword || [p.title, p.location, p.jobTitle].some((v) => v?.toLowerCase().includes(keyword))))

  return (
    <div className="space-y-5">
      <div className="mb-8 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold text-gray-900 sm:text-4xl">แผนจัดอุปกรณ์ / ผังระบบ</h1>
          <p className="text-gray-500 mt-1">รายการของที่ใช้ต่องาน จดว่าโยกไปไหน พร้อมผังระบบ</p>
        </div>
        <button
          onClick={() => { setError(''); setJobId(''); setTitle(''); setDate(''); setLocation(''); setVideoFormat(DEFAULT_VIDEO_FORMAT); setRecordings([]); setShowCreate(true) }}
          className="btn btn-primary"
        >
          <PlusIcon className="w-4 h-4" /> สร้างแผนใหม่
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <CountTabs
          label="สถานะแผน"
          value={filter}
          onChange={setFilter}
          tabs={[
            { value: '', label: 'ทั้งหมด', count: plans.length },
            ...PLAN_STATUSES.map((s) => ({ value: s.value, label: s.label, count: plans.filter((p) => p.status === s.value).length })),
          ]}
        />
        <div className="relative min-w-[220px] flex-1">
          <MagnifyingGlassIcon className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="ค้นหาชื่อแผน งาน หรือสถานที่" className="field pl-9 pr-3" />
        </div>
      </div>

      <div className="panel">
        {loading ? (
          <div className="space-y-3 py-4">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-16 w-full rounded-xl" />)}</div>
        ) : shown.length === 0 ? (
          <div className="py-16 text-center">
            <ClipboardDocumentListIcon className="mx-auto h-10 w-10 text-gray-300" />
            <p className="mt-3 text-gray-500">{plans.length === 0 ? 'ยังไม่มีแผนจัดอุปกรณ์' : 'ไม่พบแผนที่ตรงกับเงื่อนไข'}</p>
          </div>
        ) : (
          <ul className="divide-y divide-gray-100">
            {shown.map((plan) => {
              const status = PLAN_STATUSES.find((s) => s.value === plan.status)
              const packed = plan.items.filter((i) => i.packed).length
              const total = plan.items.length
              const pct = total ? Math.round((packed / total) * 100) : 0
              const cal = calendarBadge(plan.date, plan.endDate)
              const layouts = plan.layouts?.length ?? 0
              const parts = [
                plan.diagrams.length > 0 && 'ผังระบบ',
                layouts > 0 && `ผังวาง 3D${layouts > 1 ? ` ${layouts} ผัง` : ''}`,
                plan.videoFormat && `${formatShortLabel(plan.videoFormat)}${plan.videoFormat.range !== 'SDR' ? ` ${plan.videoFormat.range}` : ''}`,
              ].filter(Boolean).join(' · ')
              return (
                // ทั้งแถวกดเปิดแผนได้ (Link ซ้อนชั้นล่าง) — เมนูคำสั่งอยู่ชั้นบน
                <li key={plan.id} className="group relative grid grid-cols-[4.5rem_minmax(0,1fr)_2.25rem] items-center gap-x-4 gap-y-2 px-2 py-4 hover:bg-gray-50 lg:grid-cols-[5rem_minmax(0,1fr)_13rem_8rem_2.25rem]">
                  <Link href={`/admin/equipment/plans/edit?id=${plan.id}`} aria-label={`เปิดแผน ${plan.title}`} className="absolute inset-0" />
                  <div className="self-start text-gray-900">
                    {cal ? (
                      <>
                        <p className={`whitespace-nowrap font-bold leading-none tabular-nums ${cal.days.length > 2 ? 'text-xl' : 'text-3xl'}`}>{cal.days}</p>
                        <p className="mt-1 text-sm text-gray-500">{cal.month} {cal.year.slice(-2)}</p>
                      </>
                    ) : <p className="text-sm text-gray-500">ยังไม่ระบุวัน</p>}
                  </div>
                  <div className="min-w-0">
                    <p className="font-semibold leading-snug text-gray-900 group-hover:text-brand">{plan.title}</p>
                    {plan.location && <p className="mt-0.5 text-sm text-gray-600">{plan.location}</p>}
                    {parts && <p className="mt-0.5 text-sm text-gray-500">{parts}</p>}
                  </div>
                  <div className="max-lg:col-start-2 max-lg:row-start-2">
                    <p className="text-sm text-gray-600">{total ? <>จัดแล้ว <b className="tabular-nums text-gray-900">{packed}/{total}</b> รายการ</> : 'ยังไม่มีรายการ'}</p>
                    {total > 0 && (
                      <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-gray-200">
                        <div className={`h-full ${pct === 100 ? 'bg-green-600' : 'bg-ink'}`} style={{ width: `${pct}%` }} />
                      </div>
                    )}
                  </div>
                  <div className="max-lg:col-start-2 max-lg:row-start-3"><Dot label={status?.label ?? plan.status} dot={status?.dot ?? 'bg-gray-400'} /></div>
                  <div className="relative max-lg:col-start-3 max-lg:row-start-1 max-lg:self-start">
                    <ActionMenu
                      label={`คำสั่งของแผน ${plan.title}`}
                      items={[
                        { label: 'พิมพ์', icon: PrinterIcon, href: `/admin/equipment/plans/print?id=${plan.id}` },
                        { label: 'ทำสำเนา', icon: DocumentDuplicateIcon, onClick: () => handleDuplicate(plan) },
                        { label: 'ลบ', icon: TrashIcon, onClick: () => setDeleteTarget(plan), danger: true },
                      ]}
                    />
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </div>

      <Modal isOpen={showCreate} onClose={() => setShowCreate(false)} title="สร้างแผนจัดอุปกรณ์" size="lg">
        <div className="space-y-4">
          <div>
            <label className="field-label">ผูกกับงาน (ไม่บังคับ)</label>
            <FormListbox
              value={jobId}
              onChange={pickJob}
              options={[{ value: '', label: 'ไม่ผูกกับงาน' }, ...jobs.map((j) => ({ value: j.id, label: `${j.title} — ${formatDate(j.date)}` }))]}
            />
          </div>
          <div>
            <label className="field-label">ชื่อแผน <span className="req">*</span></label>
            <input className={inputCls} value={title} onChange={(e) => { setTitle(e.target.value); setError('') }} placeholder="เช่น OB คอนเสิร์ต Impact Arena" />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="field-label">วันที่</label>
              <FormDatePicker value={date} onChange={setDate} allowClear />
            </div>
            <div>
              <label className="field-label">สถานที่</label>
              <input className={inputCls} value={location} onChange={(e) => setLocation(e.target.value)} />
            </div>
          </div>
          <div>
            <label className="field-label">ระบบภาพ</label>
            <VideoFormatPicker value={videoFormat} onChange={setVideoFormat} />
          </div>
          <div>
            <label className="field-label">format ไฟล์บันทึก</label>
            <RecordingFormatsEditor value={recordings} onChange={setRecordings} mainFormat={videoFormat} />
          </div>
          {error && <p className="text-xs text-red-500">{error}</p>}
          <div className="form-actions">
            <button onClick={() => setShowCreate(false)} className="btn btn-quiet">ยกเลิก</button>
            <button onClick={handleCreate} disabled={creating} className="btn btn-primary">
              {creating ? 'กำลังสร้าง...' : 'สร้างแผน'}
            </button>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        isOpen={!!deleteTarget}
        title="ลบแผน"
        message={`ต้องการลบแผน "${deleteTarget?.title}" พร้อมรายการและผังระบบทั้งหมดใช่หรือไม่?`}
        confirmLabel="ลบ"
        onConfirm={handleDelete}
        onClose={() => setDeleteTarget(null)}
        danger
      />
    </div>
  )
}

/** ป้ายปฏิทินบนการ์ด: "ก.ย." / "26–27" / "2569" — งานข้ามเดือน = "ก.ย.–ต.ค." */
function calendarBadge(date?: string, endDate?: string) {
  if (!date) return null
  const a = new Date(date + 'T00:00:00')
  const b = endDate && endDate > date ? new Date(endDate + 'T00:00:00') : a
  const sameMonth = a.getMonth() === b.getMonth() && a.getFullYear() === b.getFullYear()
  return {
    month: sameMonth ? THAI_MONTHS_SHORT[a.getMonth()] : `${THAI_MONTHS_SHORT[a.getMonth()]}–${THAI_MONTHS_SHORT[b.getMonth()]}`,
    days: a.getTime() === b.getTime() ? `${a.getDate()}` : `${a.getDate()}–${b.getDate()}`,
    year: String(thaiYear(b.getFullYear())),
  }
}
