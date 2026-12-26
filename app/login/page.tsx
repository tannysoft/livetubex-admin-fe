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
    <div className="flex min-h-dvh flex-col bg-white lg:grid lg:grid-cols-2">
      {/* แบรนด์: มือถือ = แถบบน · จอกว้าง = ครึ่งซ้าย */}
      <div className="flex flex-col justify-between gap-10 bg-ink px-6 pb-10 pt-8 text-white lg:p-12 xl:p-16">
        <Logo width={168} height={26} href="/" white />
        <div className="max-w-lg">
          <span aria-hidden className="mb-5 block h-1 w-12 rounded-full bg-brand" />
          <p className="text-balance text-3xl font-bold leading-tight lg:text-5xl lg:leading-tight">{brand.tagline || brand.appName}</p>
          <p className="mt-2 text-white/60 lg:mt-4 lg:text-lg">สำหรับผู้ดูแลระบบ</p>
        </div>
      </div>

      <main className="flex flex-1 justify-center px-6 py-10 lg:items-center lg:p-12">
        <div className="w-full max-w-sm">
          <h1 className="text-3xl font-bold text-gray-900 lg:text-4xl">เข้าสู่ระบบ</h1>

          <form onSubmit={handleSubmit} className="mt-8 space-y-5">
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

            <button type="submit" disabled={loading} className="btn btn-primary w-full">
              {loading && <span className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />}
              {loading ? 'กำลังเข้าสู่ระบบ' : 'เข้าสู่ระบบ'}
            </button>
          </form>
        </div>
      </main>
    </div>
  )
}
