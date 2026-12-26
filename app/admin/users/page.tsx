'use client'

import { useEffect, useMemo, useState } from 'react'
import {
  PlusIcon, TrashIcon, KeyIcon, NoSymbolIcon, CheckCircleIcon,
  ShieldCheckIcon, ExclamationCircleIcon, LockClosedIcon,
} from '@heroicons/react/24/outline'
import ActionMenu from '@/components/ui/ActionMenu'
import { Note, SettingsFrame, SettingsHeader } from '@/components/admin/settings/SettingsUI'
import Modal from '@/components/ui/Modal'
import ConfirmDialog from '@/components/ui/ConfirmDialog'
import FormListbox from '@/components/ui/FormListbox'
import { Skeleton } from '@/components/ui/Skeleton'
import { useAuth } from '@/lib/auth-context'
import {
  listAdminUsers, createAdminUser, updateAdminUserRole,
  setAdminUserDisabled, deleteAdminUser, resetAdminUserPassword,
} from '@/lib/adminUsers'
import {
  ADMIN_ROLES, ROLE_LABELS, ROLE_DESCRIPTIONS, isBootstrapOwnerEmail,
} from '@/lib/roles'
import { formatDate } from '@/lib/utils'
import type { AdminUser, AdminRole } from '@/lib/types'

const roleOptions = ADMIN_ROLES.map((r) => ({ value: r, label: ROLE_LABELS[r] }))

function errMsg(e: unknown): string {
  const m = (e as { message?: string })?.message ?? ''
  return m.replace(/^.*?:\s*/, '') || 'เกิดข้อผิดพลาด'
}

export default function UsersPage() {
  const { user, role } = useAuth()
  const [users, setUsers] = useState<AdminUser[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [busy, setBusy] = useState<string | null>(null) // uid ที่กำลังทำงาน
  const [toast, setToast] = useState<{ ok: boolean; msg: string } | null>(null)

  const [addOpen, setAddOpen] = useState(false)
  const [resetTarget, setResetTarget] = useState<AdminUser | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<AdminUser | null>(null)

  const isOwner = role === 'owner'

  const load = async () => {
    setLoading(true)
    setLoadError('')
    try {
      setUsers(await listAdminUsers())
    } catch (e) {
      setLoadError(errMsg(e))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { if (isOwner) load() }, [isOwner])

  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), 4000)
    return () => clearTimeout(t)
  }, [toast])

  const showToast = (ok: boolean, msg: string) => setToast({ ok, msg })

  const isBootstrap = (u: AdminUser) => isBootstrapOwnerEmail(u.email)
  const isSelf = (u: AdminUser) => u.uid === user?.uid

  const handleRoleChange = async (u: AdminUser, newRole: AdminRole) => {
    if (newRole === u.role) return
    setBusy(u.uid)
    try {
      await updateAdminUserRole(u.uid, newRole)
      setUsers((prev) => prev.map((x) => x.uid === u.uid ? { ...x, role: newRole } : x))
      showToast(true, `เปลี่ยนสิทธิ์ของ ${u.email} เป็น ${ROLE_LABELS[newRole]}`)
    } catch (e) {
      showToast(false, errMsg(e))
    } finally { setBusy(null) }
  }

  const handleToggleDisabled = async (u: AdminUser) => {
    setBusy(u.uid)
    try {
      await setAdminUserDisabled(u.uid, !u.disabled)
      setUsers((prev) => prev.map((x) => x.uid === u.uid ? { ...x, disabled: !u.disabled } : x))
      showToast(true, `${!u.disabled ? 'ปิดใช้งาน' : 'เปิดใช้งาน'} ${u.email} แล้ว`)
    } catch (e) {
      showToast(false, errMsg(e))
    } finally { setBusy(null) }
  }

  const handleDelete = async () => {
    if (!deleteTarget) return
    const u = deleteTarget
    setBusy(u.uid)
    setDeleteTarget(null)
    try {
      await deleteAdminUser(u.uid)
      setUsers((prev) => prev.filter((x) => x.uid !== u.uid))
      showToast(true, `ลบ ${u.email} แล้ว`)
    } catch (e) {
      showToast(false, errMsg(e))
    } finally { setBusy(null) }
  }

  const stats = useMemo(() => ({
    total: users.length,
    active: users.filter((u) => !u.disabled).length,
  }), [users])

  if (!isOwner) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3 text-center">
        <LockClosedIcon className="h-8 w-8 text-gray-400" aria-hidden="true" />
        <h1 className="text-lg font-semibold text-gray-900">หน้านี้เปิดได้เฉพาะเจ้าของระบบ</h1>
        <p className="text-sm text-gray-500">ถ้าต้องการเพิ่มผู้ใช้หรือเปลี่ยนสิทธิ์ ให้ติดต่อเจ้าของระบบ</p>
      </div>
    )
  }

  const hint = loading || loadError
    ? 'เพิ่มคนเข้าใช้ระบบ และกำหนดว่าใครทำอะไรได้บ้าง'
    : `ทั้งหมด ${stats.total} คน ใช้งานอยู่ ${stats.active} คน`

  return (
    <SettingsFrame className="space-y-6">
      <SettingsHeader
        title="ผู้ใช้และสิทธิ์"
        hint={hint}
        action={
          <button type="button" onClick={() => setAddOpen(true)} className="btn btn-primary">
            <PlusIcon className="h-4 w-4" aria-hidden="true" />
            เพิ่มผู้ใช้
          </button>
        }
      />

      {loadError && (
        <Note tone="danger">
          <p>โหลดรายชื่อไม่สำเร็จ: {loadError}</p>
          <p className="mt-1">ต้อง deploy Cloud Functions ก่อนใช้งานหน้านี้</p>
          <button type="button" onClick={load} className="mt-2 font-semibold underline underline-offset-4">ลองใหม่</button>
        </Note>
      )}

      {!loadError && (
        <section className="panel" aria-label="รายชื่อผู้ใช้" aria-busy={loading}>
          {loading ? (
            <div className="space-y-3 p-5">
              {Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-12 w-full rounded-md" />)}
            </div>
          ) : users.length === 0 ? (
            <p className="px-5 py-12 text-center text-sm text-gray-500">ยังไม่มีผู้ใช้</p>
          ) : (
            <ul className="divide-y divide-gray-100">
              {users.map((u) => {
                const locked = isBootstrap(u)
                const rowBusy = busy === u.uid
                const editable = !locked && !isSelf(u)
                return (
                  <li
                    key={u.uid}
                    className="grid grid-cols-[2.5rem_minmax(0,1fr)_2.5rem] items-center gap-x-3 gap-y-3 px-4 py-4 sm:px-5 md:grid-cols-[2.5rem_minmax(0,1fr)_11rem_2.5rem]"
                  >
                    <span
                      aria-hidden="true"
                      className={`flex h-10 w-10 items-center justify-center rounded-full text-sm font-semibold uppercase ${
                        u.disabled ? 'bg-gray-100 text-gray-400' : 'bg-ink text-white'
                      }`}
                    >
                      {(u.name || u.email).slice(0, 1)}
                    </span>

                    <div className="min-w-0">
                      <p className="flex min-w-0 items-center gap-2">
                        <span className={`truncate font-semibold ${u.disabled ? 'text-gray-500' : 'text-gray-900'}`}>{u.name || u.email}</span>
                        {isSelf(u) && <span className="shrink-0 rounded bg-gray-100 px-1.5 py-0.5 text-xs text-gray-600">คุณ</span>}
                      </p>
                      {u.name && <p className="truncate text-sm text-gray-500">{u.email}</p>}
                      <p className="mt-0.5 text-xs text-gray-500">
                        {u.disabled && <span className="font-semibold text-red-700">ปิดใช้งานอยู่</span>}
                        {u.disabled && u.createdAt && <span className="mx-1.5" aria-hidden="true">·</span>}
                        {u.createdAt && <span className="whitespace-nowrap">เพิ่มเมื่อ {formatDate(u.createdAt.slice(0, 10))}</span>}
                      </p>
                    </div>

                    <div className="col-start-2 row-start-2 md:col-start-3 md:row-start-1">
                      {locked ? (
                        <p className="flex items-center gap-1.5 text-sm font-medium text-gray-700">
                          <ShieldCheckIcon className="h-4 w-4 text-gray-500" aria-hidden="true" />
                          <span>{ROLE_LABELS[u.role]} (ตั้งต้น)</span>
                        </p>
                      ) : (
                        <FormListbox
                          value={u.role}
                          onChange={(v) => handleRoleChange(u, v as AdminRole)}
                          options={roleOptions}
                          disabled={rowBusy}
                        />
                      )}
                    </div>

                    <div className="col-start-3 row-start-1 flex justify-end md:col-start-4">
                      {rowBusy ? (
                        <span role="status" aria-label="กำลังบันทึก" className="h-4 w-4 animate-spin rounded-full border-2 border-gray-300 border-t-gray-700" />
                      ) : (
                        <ActionMenu
                          label={`จัดการ ${u.name || u.email}`}
                          items={[
                            { label: 'ตั้งรหัสผ่านใหม่', icon: KeyIcon, onClick: () => setResetTarget(u) },
                            ...(editable ? [
                              {
                                label: u.disabled ? 'เปิดใช้งาน' : 'ปิดใช้งาน',
                                icon: u.disabled ? CheckCircleIcon : NoSymbolIcon,
                                onClick: () => handleToggleDisabled(u),
                              },
                              { label: 'ลบผู้ใช้', icon: TrashIcon, onClick: () => setDeleteTarget(u), danger: true },
                            ] : []),
                          ]}
                        />
                      )}
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </section>
      )}

      <section aria-labelledby="role-guide">
        <h2 id="role-guide" className="text-base font-semibold text-gray-900">แต่ละสิทธิ์ทำอะไรได้</h2>
        <dl className="mt-3 divide-y divide-gray-200 border-y border-gray-200">
          {ADMIN_ROLES.map((r) => (
            <div key={r} className="grid gap-x-6 gap-y-1 py-3 text-sm sm:grid-cols-[11rem_minmax(0,1fr)]">
              <dt className="font-semibold text-gray-900">{ROLE_LABELS[r]}</dt>
              <dd className="text-gray-600">{ROLE_DESCRIPTIONS[r]}</dd>
            </div>
          ))}
        </dl>
      </section>

      {toast && (
        <div
          role={toast.ok ? 'status' : 'alert'}
          className={`fixed inset-x-4 bottom-24 z-50 flex items-center gap-3 rounded-lg px-4 py-3 text-sm font-medium text-white shadow-lg sm:left-auto sm:max-w-sm lg:bottom-6 lg:right-6 ${
            toast.ok ? 'bg-ink' : 'bg-red-700'
          }`}
        >
          {toast.ok ? <CheckCircleIcon className="h-5 w-5 shrink-0" aria-hidden="true" /> : <ExclamationCircleIcon className="h-5 w-5 shrink-0" aria-hidden="true" />}
          <span className="min-w-0 break-words">{toast.msg}</span>
        </div>
      )}

      <AddUserModal
        isOpen={addOpen}
        onClose={() => setAddOpen(false)}
        onCreated={(msg) => { setAddOpen(false); showToast(true, msg); load() }}
        onError={(msg) => showToast(false, msg)}
      />

      <ResetPasswordModal
        target={resetTarget}
        onClose={() => setResetTarget(null)}
        onDone={(msg) => { setResetTarget(null); showToast(true, msg) }}
        onError={(msg) => showToast(false, msg)}
      />

      <ConfirmDialog
        isOpen={!!deleteTarget}
        title="ลบผู้ใช้"
        message={`ต้องการลบผู้ใช้ ${deleteTarget?.email} ใช่หรือไม่? บัญชีล็อกอินจะถูกลบถาวร`}
        confirmLabel="ลบ"
        onConfirm={handleDelete}
        onClose={() => setDeleteTarget(null)}
        danger
      />
    </SettingsFrame>
  )
}

function AddUserModal({ isOpen, onClose, onCreated, onError }: {
  isOpen: boolean
  onClose: () => void
  onCreated: (msg: string) => void
  onError: (msg: string) => void
}) {
  const [email, setEmail] = useState('')
  const [name, setName] = useState('')
  const [password, setPassword] = useState('')
  const [role, setRole] = useState<AdminRole>('admin')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (isOpen) { setEmail(''); setName(''); setPassword(''); setRole('admin'); setError('') }
  }, [isOpen])

  const submit = async () => {
    setError('')
    if (!email.includes('@')) { setError('อีเมลไม่ถูกต้อง'); return }
    if (password.length < 6) { setError('รหัสผ่านอย่างน้อย 6 ตัว'); return }
    setSaving(true)
    try {
      await createAdminUser({ email: email.trim(), password, name: name.trim() || undefined, role })
      onCreated(`เพิ่มผู้ใช้ ${email.trim()} แล้ว`)
    } catch (e) {
      const m = errMsg(e)
      setError(m)
      onError(m)
    } finally { setSaving(false) }
  }

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="เพิ่มผู้ใช้แอดมิน" size="md">
      <div className="space-y-4">
        <label className="block">
          <span className="field-label">อีเมล <span className="req">*</span></span>
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="field" placeholder="user@example.com" autoComplete="off" />
        </label>
        <label className="block">
          <span className="field-label">ชื่อ</span>
          <input value={name} onChange={(e) => setName(e.target.value)} className="field" placeholder="ชื่อผู้ใช้" />
          <span className="mt-1 block text-xs text-gray-500">ไม่บังคับ</span>
        </label>
        <label className="block">
          <span className="field-label">รหัสผ่าน <span className="req">*</span></span>
          <input type="text" value={password} onChange={(e) => setPassword(e.target.value)} className="field" placeholder="ตั้งรหัสผ่านให้ผู้ใช้" autoComplete="new-password" />
          <span className="mt-1 block text-xs text-gray-500">อย่างน้อย 6 ตัว</span>
        </label>
        <div>
          <span className="field-label">สิทธิ์ <span className="req">*</span></span>
          <FormListbox value={role} onChange={(v) => setRole(v as AdminRole)} options={roleOptions} buttonClassName="field" />
          <p className="mt-1 text-xs text-gray-500">{ROLE_DESCRIPTIONS[role]}</p>
        </div>

        {error && <p role="alert" className="text-sm font-medium text-red-700">{error}</p>}

        <div className="form-actions">
          <button type="button" onClick={onClose} className="btn btn-quiet">ยกเลิก</button>
          <button type="button" onClick={submit} disabled={saving} className="btn btn-primary">
            {saving && <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />}
            เพิ่มผู้ใช้
          </button>
        </div>
      </div>
    </Modal>
  )
}

function ResetPasswordModal({ target, onClose, onDone, onError }: {
  target: AdminUser | null
  onClose: () => void
  onDone: (msg: string) => void
  onError: (msg: string) => void
}) {
  const [password, setPassword] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => { if (target) { setPassword(''); setError('') } }, [target])

  const submit = async () => {
    setError('')
    if (password.length < 6) { setError('รหัสผ่านอย่างน้อย 6 ตัว'); return }
    if (!target) return
    setSaving(true)
    try {
      await resetAdminUserPassword(target.uid, password)
      onDone(`ตั้งรหัสผ่านใหม่ให้ ${target.email} แล้ว`)
    } catch (e) {
      const m = errMsg(e)
      setError(m)
      onError(m)
    } finally { setSaving(false) }
  }

  return (
    <Modal isOpen={!!target} onClose={onClose} title="ตั้งรหัสผ่านใหม่" size="sm">
      <div className="space-y-4">
        <p className="break-words text-sm text-gray-600">สำหรับ {target?.email}</p>
        <label className="block">
          <span className="field-label">รหัสผ่านใหม่ <span className="req">*</span></span>
          <input type="text" value={password} onChange={(e) => setPassword(e.target.value)} className="field" placeholder="รหัสผ่านใหม่" autoComplete="new-password" />
          <span className="mt-1 block text-xs text-gray-500">อย่างน้อย 6 ตัว</span>
        </label>
        {error && <p role="alert" className="text-sm font-medium text-red-700">{error}</p>}
        <div className="form-actions">
          <button type="button" onClick={onClose} className="btn btn-quiet">ยกเลิก</button>
          <button type="button" onClick={submit} disabled={saving} className="btn btn-primary">
            {saving && <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />}
            บันทึก
          </button>
        </div>
      </div>
    </Modal>
  )
}
