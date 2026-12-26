'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { adminLogin } from '@/lib/auth'
import Logo from '@/components/ui/Logo'
import { useBrand } from '@/components/BrandProvider'
import { EyeIcon, EyeSlashIcon } from '@heroicons/react/24/outline'

export default function LoginPage() {
  const router = useRouter()
  const brand = useBrand()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      await adminLogin(email, password)
      router.replace('/admin')
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code
      if (code === 'auth/invalid-credential' || code === 'auth/user-not-found' || code === 'auth/wrong-password') {
        setError('อีเมลหรือรหัสผ่านไม่ถูกต้อง')
      } else {
        setError('เกิดข้อผิดพลาด กรุณาลองใหม่')
      }
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="flex min-h-dvh flex-col bg-ink lg:grid lg:grid-cols-[minmax(0,1fr)_30rem] xl:grid-cols-[minmax(0,1fr)_34rem]">
      {/* ภาพเป็นขาวดำ แล้วย้อมด้วยสีแบรนด์ — เปลี่ยนสีในตั้งค่าแบรนด์แล้วภาพเปลี่ยนตาม */}
      <div className="relative isolate h-[calc(100dvh-23rem)] min-h-52 max-h-[60dvh] lg:max-h-none shrink-0 overflow-hidden bg-black lg:h-auto">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/login-stage.jpg" alt="" fetchPriority="high" className="absolute inset-0 h-full w-full object-cover object-[70%_72%] lg:object-[75%_60%]" />
        <div aria-hidden className="absolute inset-0 bg-brand mix-blend-color" />
        <div aria-hidden className="absolute inset-0 bg-gradient-to-b from-black/60 via-transparent to-transparent" />
        <div className="relative p-6 pt-[max(1.5rem,env(safe-area-inset-top))] text-white lg:p-12 xl:p-16">
          <div className="lg:hidden"><Logo width={190} height={24} href="/" white /></div>
          <div className="hidden lg:block"><Logo width={300} height={32} href="/" white /></div>
          <p className="mt-3 text-balance text-base font-medium text-white/85 lg:mt-6 lg:text-2xl">{brand.tagline || brand.appName}</p>
        </div>
      </div>

      <main className="relative -mt-7 flex flex-1 justify-center rounded-t-[1.75rem] bg-white px-6 pb-10 pt-8 lg:mt-0 lg:items-center lg:rounded-none lg:px-12 lg:py-12">
        <div className="w-full max-w-sm">
          <h1 className="text-2xl font-bold text-gray-900 lg:text-4xl">เข้าสู่ระบบ</h1>

          <form onSubmit={handleSubmit} className="mt-5 space-y-4 lg:mt-8 lg:space-y-5">
            <div>
              <label htmlFor="login-email" className="field-label">อีเมล</label>
              <input
                id="login-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="field"
                placeholder={brand.loginEmailPlaceholder}
                required
                autoComplete="email"
              />
            </div>
            <div>
              <label htmlFor="login-password" className="field-label">รหัสผ่าน</label>
              <div className="relative">
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="field pr-12"
                  placeholder="••••••••"
                  required
                  autoComplete="current-password"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'ซ่อนรหัสผ่าน' : 'แสดงรหัสผ่าน'}
                  className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-gray-400 transition-colors hover:text-gray-900"
                >
                  {showPassword ? <EyeSlashIcon className="h-5 w-5" /> : <EyeIcon className="h-5 w-5" />}
                </button>
              </div>
            </div>

            {error && <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-600">{error}</p>}

            <button type="submit" disabled={loading} className="btn btn-primary !mt-5 min-h-12 w-full text-base">
              {loading && <span className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />}
              {loading ? 'กำลังเข้าสู่ระบบ' : 'เข้าสู่ระบบ'}
            </button>
          </form>
        </div>
      </main>
    </div>
  )
}
