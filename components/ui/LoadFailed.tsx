'use client'

/** โหลดข้อมูลไม่สำเร็จ + ปุ่มลองใหม่ — ห้ามปล่อยให้หน้าขึ้นว่า "ไม่มีรายการ" ทั้งที่อ่านไม่ได้ */
export default function LoadFailed({ onRetry, label = 'โหลดข้อมูลไม่สำเร็จ' }: { onRetry: () => void; label?: string }) {
  return (
    <div role="alert" className="border-t-2 border-gray-900 py-16 text-center">
      <p className="text-lg font-semibold text-gray-900">{label}</p>
      <p className="mt-1 text-sm text-gray-500">ตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง</p>
      <button type="button" onClick={onRetry} className="btn btn-line mt-4">ลองใหม่</button>
    </div>
  )
}
