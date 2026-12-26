import type { JobStatus, PaymentStatus } from '@/lib/types'
import { jobStatusLabel } from '@/lib/utils'

const JOB_DOT: Record<string, string> = {
  draft: 'bg-gray-400', published: 'bg-blue-500', in_progress: 'bg-amber-500', completed: 'bg-green-600', cancelled: 'bg-red-500',
}
const PAYMENT: Record<PaymentStatus, { label: string; dot: string }> = {
  pending: { label: 'รออนุมัติ', dot: 'bg-amber-500' },
  approved: { label: 'รอโอน', dot: 'bg-blue-500' },
  paid: { label: 'โอนแล้ว', dot: 'bg-green-600' },
  rejected: { label: 'ปฏิเสธ', dot: 'bg-red-500' },
}

/** จุด + คำ สำหรับสถานะอื่นๆ (อุปกรณ์, แผน) */
export function Dot({ label, dot }: { label: string; dot: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-sm text-gray-700">
      <span className={`h-2 w-2 shrink-0 rounded-full ${dot}`} />{label}
    </span>
  )
}

/** สถานะแบบจุด + คำ (แทนป้ายพื้นสี) — ใช้ในรายการที่มีหลายแถว */
export const JobStatusDot = ({ status }: { status: JobStatus }) => <Dot label={jobStatusLabel(status)} dot={JOB_DOT[status] ?? 'bg-gray-400'} />
export const PaymentStatusDot = ({ status }: { status: PaymentStatus }) => <Dot {...PAYMENT[status]} />
