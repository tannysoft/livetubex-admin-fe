'use client'

import { useCallback, useEffect, useState } from 'react'
import { initLiff, isLiffLoggedIn, signInFirebaseWithLiff } from '@/lib/line-liff'
import { getFreelancerByLineId, getJobs, getPaymentsByFreelancer, getPositions } from '@/lib/firebase-utils'
import type { Freelancer, Job, Payment, Position } from '@/lib/types'

interface LiffData {
  freelancer: Freelancer
  lineUserId: string
  jobs: Job[]
  payments: Payment[]
  positions: Position[]
}

/** เปิดหน้าย่อยใน LIFF (การเบิก / รายได้): login → หาโปรไฟล์ → โหลดข้อมูลของคนนั้น */
export function useLiffFreelancer() {
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading')
  const [error, setError] = useState('')
  const [data, setData] = useState<LiffData | null>(null)

  useEffect(() => {
    async function boot() {
      try {
        if (!(await initLiff())) throw new Error('ไม่สามารถโหลด LINE LIFF ได้')
        if (!(await isLiffLoggedIn())) { window.location.href = '/freelancer'; return }
        const profile = await signInFirebaseWithLiff()
        const freelancer = await getFreelancerByLineId(profile.userId)
        if (!freelancer) { window.location.href = '/freelancer/register'; return }
        const [jobs, payments, positions] = await Promise.all([getJobs(), getPaymentsByFreelancer(freelancer.id), getPositions()])
        setData({ freelancer, lineUserId: profile.userId, jobs, payments, positions })
        setState('ready')
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : 'เกิดข้อผิดพลาด')
        setState('error')
      }
    }
    boot()
  }, [])

  const freelancerId = data?.freelancer.id
  const reloadPayments = useCallback(async () => {
    if (!freelancerId) return
    const payments = await getPaymentsByFreelancer(freelancerId)
    setData((d) => (d ? { ...d, payments } : d))
  }, [freelancerId])

  return { state, error, data, reloadPayments }
}
