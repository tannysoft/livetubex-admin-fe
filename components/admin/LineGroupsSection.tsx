'use client'

import { useEffect, useState } from 'react'
import { ArrowPathIcon, EyeIcon, EyeSlashIcon, TrashIcon, UserGroupIcon } from '@heroicons/react/24/outline'
import FormSection from '@/components/ui/FormSection'
import ConfirmDialog from '@/components/ui/ConfirmDialog'
import { deleteLineGroup, getLineGroups, lineGroupName, updateLineGroup, type LineGroup } from '@/lib/line-groups'
import { formatDateTime } from '@/lib/utils'

/**
 * กลุ่ม LINE ที่บอทอยู่ (function lineWebhook จดให้) — ตั้งชื่อเรียก / ซ่อนจากตัวเลือกตอนส่ง / เอาออกจากรายการ
 * ใช้ในหน้าตั้งค่า LINE
 */
export default function LineGroupsSection() {
  const [groups, setGroups] = useState<LineGroup[]>([])
  const [loading, setLoading] = useState(true)
  const [err, setErr] = useState('')
  const [removing, setRemoving] = useState<LineGroup | null>(null)

  const load = () => getLineGroups()
    .then((g) => { setGroups(g); setErr('') })
    .catch(() => setErr('โหลดรายการกลุ่มไม่สำเร็จ'))
    .finally(() => setLoading(false))
  useEffect(() => { load() }, [])

  const patch = async (g: LineGroup, p: { label?: string; hidden?: boolean }) => {
    setGroups((list) => list.map((x) => (x.id === g.id ? { ...x, ...p, ...(p.label !== undefined ? { label: p.label.trim() || undefined } : {}) } : x)))
    try { await updateLineGroup(g.id, p) } catch { setErr('บันทึกไม่สำเร็จ'); load() }
  }

  return (
    <FormSection
      title="กลุ่ม LINE"
      hint={(
        <>
          กลุ่มที่บอทอยู่ ใช้ส่งแผนจัดอุปกรณ์และผังระบบ เชิญบอทเข้ากลุ่มแล้วจะขึ้นเอง ถ้าไม่ขึ้นให้พิมพ์ข้อความในกลุ่ม 1 ครั้ง
          <button
            type="button"
            onClick={() => { setLoading(true); load() }}
            className="mt-3 flex items-center gap-1.5 font-semibold text-brand hover:underline"
          >
            <ArrowPathIcon className="h-4 w-4" /> โหลดใหม่
          </button>
        </>
      )}
    >
      <div className="space-y-3 sm:col-span-2">
      {err && <p role="alert" className="text-sm text-red-600">{err}</p>}
      <ul className="divide-y divide-gray-100 rounded-2xl bg-white ring-1 ring-gray-200">
        {loading && <li className="p-5"><div className="skeleton h-10 rounded-xl" /></li>}
        {!loading && groups.length === 0 && <li className="px-5 py-8 text-center text-gray-500">ยังไม่มีกลุ่ม ตั้ง Webhook URL ด้านบน แล้วเชิญบอทเข้ากลุ่ม</li>}
        {!loading && groups.map((g) => (
          <li key={g.id} className={`flex items-center gap-3 px-5 py-4 ${g.hidden || !g.active ? 'opacity-60' : ''}`}>
            {g.pictureUrl
              // eslint-disable-next-line @next/next/no-img-element
              ? <img src={g.pictureUrl} alt="" className="w-11 h-11 rounded-full object-cover shrink-0" />
              : <span className="w-11 h-11 rounded-full bg-green-50 text-green-700 flex items-center justify-center shrink-0"><UserGroupIcon className="w-4 h-4" /></span>}
            <div className="flex-1 min-w-0">
              <input
                defaultValue={g.label ?? ''}
                placeholder={g.name || 'กลุ่ม LINE'}
                onBlur={(e) => { if ((e.target.value.trim() || undefined) !== (g.label || undefined)) patch(g, { label: e.target.value }) }}
                className="w-full px-2 py-1 -mx-2 rounded-lg font-semibold text-gray-900 border border-transparent hover:border-gray-200 focus:outline-none focus:border-brand focus:ring-2 focus:ring-brand/30"
                aria-label="ชื่อเรียกกลุ่ม"
                title="ชื่อเรียกในระบบ (ว่าง = ใช้ชื่อกลุ่มใน LINE)"
              />
              <p className="text-sm text-gray-500">
                {g.label ? `LINE: ${g.name} · ` : ''}
                {g.active ? `ล่าสุด ${formatDateTime(g.lastEventAt)}` : `บอทออกจากกลุ่มแล้ว${g.leftAt ? ` ${formatDateTime(g.leftAt)}` : ''}`}
                {g.hidden ? ' · ซ่อนอยู่' : ''}
              </p>
            </div>
            <button
              onClick={() => patch(g, { hidden: !g.hidden })}
              className="p-2 rounded-lg text-gray-500 hover:bg-gray-100"
              aria-label={g.hidden ? 'แสดงในตัวเลือกตอนส่ง' : 'ซ่อนจากตัวเลือกตอนส่ง'}
              title={g.hidden ? 'แสดงในตัวเลือกตอนส่ง' : 'ซ่อนจากตัวเลือกตอนส่ง'}
            >
              {g.hidden ? <EyeSlashIcon className="w-4 h-4" /> : <EyeIcon className="w-4 h-4" />}
            </button>
            <button onClick={() => setRemoving(g)} className="p-2 rounded-lg text-gray-500 hover:bg-red-50 hover:text-red-600" title="เอาออกจากรายการ" aria-label="เอาออกจากรายการ">
              <TrashIcon className="w-4 h-4" />
            </button>
          </li>
        ))}
      </ul>
      <p className="text-sm text-gray-500">กดที่ชื่อเพื่อตั้งชื่อเรียกเอง ส่วนนี้บันทึกให้ทันที</p>
      </div>

      <ConfirmDialog
        isOpen={!!removing}
        onClose={() => setRemoving(null)}
        onConfirm={async () => {
          if (!removing) return
          const id = removing.id
          setRemoving(null)
          setGroups((list) => list.filter((x) => x.id !== id))
          try { await deleteLineGroup(id) } catch { setErr('ลบไม่สำเร็จ'); load() }
        }}
        title="เอากลุ่มออกจากรายการ"
        message={removing ? `เอา “${lineGroupName(removing)}” ออกจากรายการ? (บอทยังอยู่ในกลุ่ม — มีข้อความใหม่ในกลุ่มเมื่อไหร่จะกลับมาในรายการ ถ้าไม่ต้องการให้เตะบอทออกจากกลุ่มใน LINE)` : ''}
        confirmLabel="เอาออก"
        danger
      />
    </FormSection>
  )
}
