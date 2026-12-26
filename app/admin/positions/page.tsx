'use client'

import { useEffect, useState } from 'react'
import { PencilIcon, PlusIcon, TrashIcon } from '@heroicons/react/24/outline'
import ConfirmDialog from '@/components/ui/ConfirmDialog'
import { getPositions, createPosition, updatePosition, deletePosition } from '@/lib/firebase-utils'
import type { Position } from '@/lib/types'
import { Skeleton } from '@/components/ui/Skeleton'
import { SettingsFrame, SettingsHeader } from '@/components/admin/settings/SettingsUI'

export default function PositionsPage() {
  const [positions, setPositions] = useState<Position[]>([])
  const [loading, setLoading] = useState(true)
  const [newName, setNewName] = useState('')
  const [adding, setAdding] = useState(false)
  const [editId, setEditId] = useState<string | null>(null)
  const [editName, setEditName] = useState('')
  const [saving, setSaving] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<Position | null>(null)
  const [error, setError] = useState('')

  const load = async () => {
    setLoading(true)
    try {
      setPositions(await getPositions())
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load() }, [])

  const handleAdd = async () => {
    if (!newName.trim()) { setError('กรุณากรอกชื่อตำแหน่ง'); return }
    setAdding(true)
    setError('')
    try {
      await createPosition(newName)
      setNewName('')
      await load()
    } finally {
      setAdding(false)
    }
  }

  const startEdit = (p: Position) => {
    setEditId(p.id)
    setEditName(p.name)
    setError('')
  }

  const cancelEdit = () => {
    setEditId(null)
    setEditName('')
  }

  const handleSaveEdit = async () => {
    if (!editName.trim()) { setError('กรุณากรอกชื่อตำแหน่ง'); return }
    if (!editId) return
    setSaving(true)
    setError('')
    try {
      await updatePosition(editId, editName)
      setEditId(null)
      await load()
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async () => {
    if (!deleteTarget) return
    try {
      await deletePosition(deleteTarget.id)
      setDeleteTarget(null)
      await load()
    } finally {
    }
  }

  return (
    <SettingsFrame>
      <SettingsHeader title="ตำแหน่งงาน" hint="ตัวเลือกตำแหน่งตอนทีมงานสมัครและขอเบิกเงิน" />

      <form
        onSubmit={(e) => { e.preventDefault(); handleAdd() }}
        className="flex items-end gap-2"
      >
        <label className="min-w-0 flex-1">
          <span className="field-label">เพิ่มตำแหน่งใหม่</span>
          <input
            type="text"
            value={newName}
            onChange={(e) => { setNewName(e.target.value); setError('') }}
            placeholder="เช่น ช่างภาพ"
            className="field"
          />
        </label>
        <button type="submit" disabled={adding || !newName.trim()} className="btn btn-primary shrink-0">
          <PlusIcon className="h-4 w-4" />
          {adding ? 'กำลังเพิ่ม…' : 'เพิ่ม'}
        </button>
      </form>
      {error && <p role="alert" className="mt-2 text-sm text-red-600">{error}</p>}

      <div className="mt-8 flex items-baseline justify-between border-b border-gray-200 pb-3">
        <h2 className="text-lg font-bold text-gray-900">ตำแหน่งทั้งหมด</h2>
        {!loading && <span className="text-sm tabular-nums text-gray-600">{positions.length} ตำแหน่ง</span>}
      </div>

      {loading ? (
        <div className="space-y-6 py-5">
          {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-5 w-48 rounded-md" />)}
        </div>
      ) : positions.length === 0 ? (
        <p className="py-10 text-center text-gray-600">ยังไม่มีตำแหน่ง เพิ่มตำแหน่งแรกได้จากช่องด้านบน</p>
      ) : (
        <ul className="divide-y divide-gray-100">
          {positions.map((p) => (
            <li key={p.id} className="flex min-h-16 items-center gap-2 py-2">
              {editId === p.id ? (
                <form onSubmit={(e) => { e.preventDefault(); handleSaveEdit() }} className="flex min-w-0 flex-1 items-center gap-2">
                  <input
                    autoFocus
                    type="text"
                    value={editName}
                    onChange={(e) => { setEditName(e.target.value); setError('') }}
                    onKeyDown={(e) => { if (e.key === 'Escape') cancelEdit() }}
                    aria-label={`ชื่อใหม่ของ ${p.name}`}
                    className="field min-w-0 flex-1"
                  />
                  <button type="submit" disabled={saving || !editName.trim()} className="btn btn-primary shrink-0">
                    {saving ? 'กำลังบันทึก…' : 'บันทึก'}
                  </button>
                  <button type="button" onClick={cancelEdit} disabled={saving} className="btn btn-quiet shrink-0">ยกเลิก</button>
                </form>
              ) : (
                <>
                  <span className="min-w-0 flex-1 break-words font-medium text-gray-900">{p.name}</span>
                  <button
                    type="button"
                    onClick={() => startEdit(p)}
                    aria-label={`แก้ชื่อ ${p.name}`}
                    className="rounded-lg p-3 text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-900"
                  >
                    <PencilIcon className="h-5 w-5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(p)}
                    aria-label={`ลบ ${p.name}`}
                    className="rounded-lg p-3 text-gray-500 transition-colors hover:bg-red-50 hover:text-red-600"
                  >
                    <TrashIcon className="h-5 w-5" />
                  </button>
                </>
              )}
            </li>
          ))}
        </ul>
      )}

      <ConfirmDialog
        isOpen={!!deleteTarget}
        title="ลบตำแหน่ง"
        message={`ต้องการลบตำแหน่ง "${deleteTarget?.name}" ใช่หรือไม่?`}
        confirmLabel="ลบ"
        onConfirm={handleDelete}
        onClose={() => setDeleteTarget(null)}
        danger
      />
    </SettingsFrame>
  )
}
