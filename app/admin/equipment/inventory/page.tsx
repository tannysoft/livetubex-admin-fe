'use client'

import { useEffect, useState } from 'react'
import {
  PlusIcon, PencilIcon, TrashIcon, MagnifyingGlassIcon, CubeIcon, DocumentDuplicateIcon,
} from '@heroicons/react/24/outline'
import Modal from '@/components/ui/Modal'
import ConfirmDialog from '@/components/ui/ConfirmDialog'
import ActionMenu from '@/components/ui/ActionMenu'
import CountTabs from '@/components/ui/CountTabs'
import { Dot } from '@/components/ui/StatusDot'
import FormListbox from '@/components/ui/FormListbox'
import { Skeleton } from '@/components/ui/Skeleton'
import EquipmentForm from '@/components/admin/equipment/EquipmentForm'
import {
  getEquipmentList, createEquipment, updateEquipment, deleteEquipment, type EquipmentInput,
} from '@/lib/equipment/equipment'
import { CATEGORY_COLORS, EQUIPMENT_CATEGORIES, EQUIPMENT_STATUSES, categoryLabel } from '@/lib/equipment/constants'
import { getActiveVendors } from '@/lib/accounting/vendors'
import { formatCurrency } from '@/lib/utils'
import type { Equipment } from '@/lib/types'

type FormState = { mode: 'create' | 'edit' | 'duplicate'; item?: Equipment } | null

/** คอลัมน์ของรายการ — จอเล็กกว่า lg ยุบเป็น 2 ช่อง */
const ROW = 'grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 px-3 lg:grid-cols-[minmax(0,2.4fr)_minmax(0,1.3fr)_minmax(0,1.5fr)_4.5rem_7rem_6.5rem_2.25rem]'

export default function EquipmentInventoryPage() {
  const [items, setItems] = useState<Equipment[]>([])
  // ชื่อผู้ขายจากระบบบัญชี — ให้ผู้ให้เช่า/พาร์ทเนอร์สะกดตรงกับ Expense ตอนลงบัญชี
  const [vendorNames, setVendorNames] = useState<string[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('')
  const [ownership, setOwnership] = useState<'' | 'owned' | 'rental' | 'partner'>('')
  const [form, setForm] = useState<FormState>(null)
  const [saving, setSaving] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<Equipment | null>(null)

  const load = async () => {
    setLoading(true)
    try {
      const [list, vendors] = await Promise.all([
        getEquipmentList(),
        getActiveVendors().catch(() => []),  // ยังไม่ได้ตั้งระบบบัญชีก็ให้สต็อกใช้ได้
      ])
      setItems(list)
      setVendorNames(vendors.map((v) => v.name))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load() }, [])

  const handleSubmit = async (data: EquipmentInput) => {
    setSaving(true)
    try {
      if (form?.mode === 'edit' && form.item) await updateEquipment(form.item.id, data)
      else await createEquipment(data)
      setForm(null)
      await load()
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async () => {
    if (!deleteTarget) return
    await deleteEquipment(deleteTarget.id)
    setDeleteTarget(null)
    await load()
  }

  const keyword = search.trim().toLowerCase()
  const filtered = items.filter((it) => {
    if (category && it.category !== category) return false
    if (ownership && (it.ownership ?? 'owned') !== ownership) return false
    if (!keyword) return true
    return [it.code, it.name, it.brand, it.model, it.serialNumber, it.storageLocation, it.rentalVendor, it.partnerName]
      .some((v) => v?.toLowerCase().includes(keyword))
  })

  const locationOptions = [...new Set(items.map((i) => i.storageLocation).filter((l): l is string => !!l))].sort()
  const vendorOptions = [...new Set([...items.map((i) => i.rentalVendor).filter((v): v is string => !!v), ...vendorNames])].sort()
  const partnerOptions = [...new Set([...items.map((i) => i.partnerName).filter((v): v is string => !!v), ...vendorNames])].sort()
  const totalValue = items.filter((i) => !i.ownership || i.ownership === 'owned').reduce((sum, i) => sum + (i.price ?? 0) * (i.quantity || 0), 0)
  const rentalCount = items.filter((i) => i.ownership === 'rental').length
  const partnerCount = items.filter((i) => i.ownership === 'partner').length
  const totalPieces = items.filter((i) => !i.ownership || i.ownership === 'owned').reduce((sum, i) => sum + (i.quantity || 0), 0)

  return (
    <div className="space-y-5">
      <div className="mb-8 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold text-gray-900 sm:text-4xl">สต็อกอุปกรณ์</h1>
          <p className="text-gray-500 mt-1">
            ของบริษัท {totalPieces.toLocaleString()} ชิ้น
            {totalValue > 0 && <> · มูลค่ารวมประมาณ {formatCurrency(totalValue)}</>}
          </p>
        </div>
        <button
          onClick={() => setForm({ mode: 'create' })}
          className="btn btn-primary"
        >
          <PlusIcon className="w-4 h-4" /> เพิ่มอุปกรณ์
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <CountTabs
          label="ที่มาของอุปกรณ์"
          value={ownership}
          onChange={setOwnership}
          tabs={[
            { value: '', label: 'ทั้งหมด', count: items.length },
            { value: 'owned', label: 'ของบริษัท', count: items.length - rentalCount - partnerCount },
            { value: 'rental', label: 'ของเช่า', count: rentalCount },
            { value: 'partner', label: 'พาร์ทเนอร์', count: partnerCount },
          ]}
        />
        <div className="relative flex-1 min-w-[220px]">
          <MagnifyingGlassIcon className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="ค้นหาชื่อ, รหัส, รุ่น, S/N, ที่เก็บ, ผู้ให้เช่า"
            className="field pl-9 pr-3"
          />
        </div>
        <div className="w-full sm:w-56">
          <FormListbox value={category} onChange={setCategory} options={[{ value: '', label: 'ทุกหมวด' }, ...EQUIPMENT_CATEGORIES]} />
        </div>
      </div>

      <div className="panel">
        {loading ? (
          <div className="p-5 space-y-3">
            {Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-10 w-full rounded-xl" />)}
          </div>
        ) : filtered.length === 0 ? (
          <div className="py-16 text-center">
            <CubeIcon className="w-10 h-10 text-gray-300 mx-auto" />
            <p className="text-gray-400 text-sm mt-3">{items.length === 0 ? 'ยังไม่มีอุปกรณ์ในสต็อก' : 'ไม่พบอุปกรณ์ที่ตรงกับเงื่อนไข'}</p>
          </div>
        ) : (
          <>
            <div className={`${ROW} hidden border-b border-gray-200 py-2.5 text-sm text-gray-500 lg:grid`}>
              <span>อุปกรณ์</span><span>หมวด</span><span>ที่เก็บ / เจ้าของ</span><span className="text-right">จำนวน</span><span className="text-right">ราคา/ชิ้น</span><span>สถานะ</span><span />
            </div>
            <ul className="divide-y divide-gray-100">
              {filtered.map((it) => {
                const status = EQUIPMENT_STATUSES.find((s) => s.value === it.status)
                const own = it.ownership ?? 'owned'
                const place = own === 'rental' ? it.rentalVendor : own === 'partner' ? it.partnerName : it.storageLocation
                const rate = own === 'owned' ? '' : it.rentalRate ? `${formatCurrency(it.rentalRate)} / ชิ้น / วัน` : own === 'partner' ? 'ไม่มีค่าใช้จ่าย' : 'ยังไม่ระบุราคาเช่า'
                const detail = [it.code, [it.brand, it.model].filter(Boolean).join(' '), it.serialNumber && `S/N ${it.serialNumber}`].filter(Boolean).join(' · ')
                return (
                  <li key={it.id} className={`${ROW} relative grid py-3.5 hover:bg-gray-50`}>
                    <div className="min-w-0 max-lg:col-span-2 max-lg:pr-10">
                      <button type="button" onClick={() => setForm({ mode: 'edit', item: it })} className="text-left font-semibold text-gray-900 hover:text-brand">{it.name}</button>
                      <p className="break-words text-sm text-gray-500">{detail}</p>
                    </div>
                    <span className="flex items-center gap-2 text-sm text-gray-700">
                      <span className="h-2 w-2 shrink-0 rounded-sm" style={{ background: CATEGORY_COLORS[it.category] }} />{categoryLabel(it.category)}
                    </span>
                    <div className="min-w-0 text-sm text-gray-700 max-lg:order-last max-lg:col-span-2">
                      <p className="break-words">
                        {own !== 'owned' && <span className="text-gray-500">{own === 'rental' ? 'เช่าจาก ' : 'พาร์ทเนอร์ '}</span>}
                        {place || <span className="text-gray-400">ไม่ระบุ</span>}
                      </p>
                      {rate && <p className="text-gray-500">{rate}</p>}
                    </div>
                    <span className="text-right tabular-nums text-gray-900"><b>{it.quantity.toLocaleString()}</b><span className="text-sm text-gray-500 lg:hidden"> ชิ้น</span></span>
                    <span className={`text-right text-sm tabular-nums text-gray-700 ${it.price ? 'max-lg:order-last max-lg:col-start-2' : 'max-lg:hidden'}`}>{it.price ? formatCurrency(it.price) : '-'}</span>
                    <span className="max-lg:order-last"><Dot label={status?.label ?? it.status} dot={status?.dot ?? 'bg-gray-400'} /></span>
                    <div className="max-lg:absolute max-lg:right-1 max-lg:top-2.5">
                      <ActionMenu
                        label={`คำสั่งของ ${it.name}`}
                        items={[
                          { label: 'แก้ไข', icon: PencilIcon, onClick: () => setForm({ mode: 'edit', item: it }) },
                          { label: 'ทำสำเนา', icon: DocumentDuplicateIcon, onClick: () => setForm({ mode: 'duplicate', item: it }) },
                          { label: 'ลบ', icon: TrashIcon, onClick: () => setDeleteTarget(it), danger: true },
                        ]}
                      />
                    </div>
                  </li>
                )
              })}
            </ul>
          </>
        )}
      </div>

      <Modal
        isOpen={!!form}
        onClose={() => setForm(null)}
        title={form?.mode === 'edit' ? `แก้ไขอุปกรณ์ — ${form.item?.code}` : 'เพิ่มอุปกรณ์'}
        size="xl"
      >
        {form && (
          <EquipmentForm
            // สำเนา = ตั้งต้นจากของเดิม แต่ S/N ต้องกรอกใหม่ (ไม่ซ้ำกันอยู่แล้ว)
            defaultValues={form.mode === 'duplicate' && form.item ? { ...form.item, serialNumber: '' } : form.item}
            locationOptions={locationOptions}
            vendorOptions={vendorOptions}
            partnerOptions={partnerOptions}
            onSubmit={handleSubmit}
            onCancel={() => setForm(null)}
            isLoading={saving}
          />
        )}
      </Modal>

      <ConfirmDialog
        isOpen={!!deleteTarget}
        title="ลบอุปกรณ์"
        message={`ต้องการลบ "${deleteTarget?.name}" ออกจากสต็อกใช่หรือไม่? แผนจัดของที่เคยใช้อุปกรณ์นี้จะยังเก็บชื่อไว้ตามเดิม`}
        confirmLabel="ลบ"
        onConfirm={handleDelete}
        onClose={() => setDeleteTarget(null)}
        danger
      />
    </div>
  )
}
