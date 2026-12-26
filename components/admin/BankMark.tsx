import { bankInfo } from '@/lib/banks'

/** ป้ายตัวย่อธนาคารสีประจำธนาคาร — กวาดตาแยกธนาคารได้โดยไม่ต้องอ่านชื่อเต็ม */
export default function BankMark({ bankName, className = '' }: { bankName?: string; className?: string }) {
  const { code, color } = bankInfo(bankName)
  return (
    <span
      aria-hidden
      style={{ backgroundColor: color }}
      className={`inline-flex h-6 w-14 shrink-0 items-center justify-center rounded-md text-[11px] font-bold text-white ${className}`}
    >
      {code}
    </span>
  )
}
