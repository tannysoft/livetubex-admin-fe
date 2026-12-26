import type { ReactNode } from 'react'

/** หมวดหนึ่งในฟอร์ม — ชื่อหมวดกับช่องกรอก 2 คอลัมน์ (ดู .form-section ใน globals.css) */
export default function FormSection({ title, hint, children }: { title: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <section className="form-section">
      <div>
        <h2 className="text-lg font-bold text-gray-900">{title}</h2>
        {hint && <p className="mt-1 text-sm text-gray-500">{hint}</p>}
      </div>
      <div className="grid min-w-0 grid-cols-1 content-start gap-x-4 gap-y-5 sm:grid-cols-2">{children}</div>
    </section>
  )
}

/** แถวปุ่มท้ายฟอร์ม — onSave ไม่ส่ง = ปุ่มบันทึกเป็น submit ของ <form> */
export function FormActions({ onCancel, onSave, saving, cancelLabel = 'ยกเลิก', hideSave }: {
  onCancel: () => void
  onSave?: () => void
  saving?: boolean
  cancelLabel?: string
  hideSave?: boolean
}) {
  return (
    <div className="form-actions">
      <button type="button" onClick={onCancel} className="btn btn-quiet">{cancelLabel}</button>
      {!hideSave && (
        <button type={onSave ? 'button' : 'submit'} onClick={onSave} disabled={saving} className="btn btn-primary min-w-28">
          {saving && <span className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />}
          บันทึก
        </button>
      )}
    </div>
  )
}
