import { ExclamationCircleIcon } from '@heroicons/react/24/outline'
import Logo from '@/components/ui/Logo'
import { liffLogin } from '@/lib/line-liff'
import { Skeleton } from '@/components/ui/Skeleton'

export function LineIcon({ className = 'h-6 w-6' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <path d="M19.365 9.863c.349 0 .63.285.63.631 0 .345-.281.63-.63.63H17.61v1.125h1.755c.349 0 .63.283.63.63 0 .344-.281.629-.63.629h-2.386c-.345 0-.627-.285-.627-.629V8.108c0-.345.282-.63.63-.63h2.386c.346 0 .627.285.627.63 0 .349-.281.63-.63.63H17.61v1.125h1.755zm-3.855 3.016c0 .27-.174.51-.432.596-.064.021-.133.031-.199.031-.211 0-.391-.09-.51-.25l-2.443-3.317v2.94c0 .344-.279.629-.631.629-.346 0-.626-.285-.626-.629V8.108c0-.27.173-.51.43-.595.06-.023.136-.033.194-.033.195 0 .375.104.495.254l2.462 3.33V8.108c0-.345.282-.63.63-.63.345 0 .63.285.63.63v4.771zm-5.741 0c0 .344-.282.629-.631.629-.345 0-.627-.285-.627-.629V8.108c0-.345.282-.63.63-.63.346 0 .628.285.628.63v4.771zm-2.466.629H4.917c-.345 0-.63-.285-.63-.629V8.108c0-.345.285-.63.63-.63.348 0 .63.285.63.63v4.141h1.756c.348 0 .629.283.629.63 0 .344-.281.629-.629.629M24 10.314C24 4.943 18.615.572 12 .572S0 4.943 0 10.314c0 4.811 4.27 8.842 10.035 9.608.391.082.923.258 1.058.59.12.301.079.766.038 1.08l-.164 1.02c-.045.301-.24 1.186 1.049.645 1.291-.539 6.916-4.078 9.436-6.975C23.176 14.393 24 12.458 24 10.314"/>
    </svg>
  )
}

/** จอข้อความกลางหน้า ใช้ร่วมทุกหน้าใน LIFF (ยังไม่ login / โหลดไม่ได้ / สำเร็จ) */
export function LiffMessage({ icon, title, text, children }: {
  icon?: React.ReactNode
  title: string
  text?: string
  children?: React.ReactNode
}) {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center px-6 py-10 text-center">
      {icon ?? <Logo className="h-9 w-auto" />}
      <h1 className="mt-8 text-2xl font-bold text-balance text-ink">{title}</h1>
      {text && <p className="mt-2 max-w-xs text-sm leading-relaxed text-pretty text-gray-600">{text}</p>}
      <div className="mt-8 w-full max-w-xs space-y-2">{children}</div>
    </div>
  )
}

export function LiffLogin({ text = 'เข้าสู่ระบบด้วย LINE เพื่อขอเบิกเงินและดูรายได้ของคุณ' }: { text?: string }) {
  return (
    <LiffMessage title="เข้าสู่ระบบทีมงาน" text={text}>
      {/* เขียวของ LINE เป็นสีของปุ่ม login ตามแบรนด์ LINE ไม่ใช่สีของระบบ */}
      <button type="button" onClick={() => liffLogin()} className="btn h-12 w-full bg-[#06C755] text-white hover:bg-[#05b34c]">
        <LineIcon /> เข้าสู่ระบบด้วย LINE
      </button>
    </LiffMessage>
  )
}

export function LiffError({ message }: { message: string }) {
  return (
    <LiffMessage
      icon={<ExclamationCircleIcon className="h-14 w-14 text-red-500" />}
      title="เปิดหน้านี้ไม่ได้"
      text={message}
    >
      <button type="button" onClick={() => window.location.reload()} className="btn btn-quiet h-12 w-full">ลองใหม่</button>
    </LiffMessage>
  )
}

export function LiffLoading() {
  return (
    <div className="mx-auto max-w-lg px-4 pt-6" role="status" aria-label="กำลังโหลด">
      <Skeleton className="h-8 w-40 rounded-lg" />
      <Skeleton className="mt-5 h-44 w-full rounded-3xl" />
      <Skeleton className="mt-8 h-6 w-32 rounded-lg" />
      {[0, 1, 2].map((i) => <Skeleton key={i} className="mt-3 h-24 w-full rounded-3xl" />)}
    </div>
  )
}
