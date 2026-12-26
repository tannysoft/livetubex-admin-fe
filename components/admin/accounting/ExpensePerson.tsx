'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import FreelancerAvatar from '@/components/admin/FreelancerAvatar'
import { getVendors } from '@/lib/accounting/vendors'
import { getFreelancers } from '@/lib/firebase-utils'
import type { Expense, Freelancer, Vendor } from '@/lib/types'

/** บรรทัดแรกของคำอธิบายที่ bridge สร้าง — รายจ่ายจากการเบิกไม่มี vendorSnapshot จึงอ่านชื่อจากตรงนี้ */
const PAYEE_PREFIX = 'ค่าจ้างทีมงาน: '

/**
 * หาทีมงานของรายจ่าย/ผู้ขาย เพื่อโชว์รูปข้างชื่อ (รูปเป็นของเสริม — โหลดไม่ได้ก็โชว์แค่ชื่อ)
 * ชื่อซ้ำกันมากกว่า 1 คน = ไม่เดา ไม่โชว์รูป
 */
export function useAccountingPeople() {
  const [freelancers, setFreelancers] = useState<Freelancer[]>([])
  const [vendors, setVendors] = useState<Vendor[]>([])

  useEffect(() => {
    let alive = true
    getFreelancers().then((v) => { if (alive) setFreelancers(v) }).catch(() => {})
    getVendors().then((v) => { if (alive) setVendors(v) }).catch(() => {})
    return () => { alive = false }
  }, [])

  const byId = useMemo(() => new Map(freelancers.map((f) => [f.id, f])), [freelancers])
  const byName = useMemo(() => {
    const map = new Map<string, Freelancer | null>()
    for (const f of freelancers) map.set(f.name, map.has(f.name) ? null : f)
    return map
  }, [freelancers])
  const vendorById = useMemo(() => new Map(vendors.map((v) => [v.id, v])), [vendors])

  const personOfVendor = useCallback(
    (v?: Vendor | null) => (v?.freelancerId ? byId.get(v.freelancerId) : undefined),
    [byId],
  )
  const personOf = useCallback(
    (e: Expense) => {
      const linked = e.vendorId ? personOfVendor(vendorById.get(e.vendorId)) : undefined
      if (linked) return linked
      const first = e.description?.split('\n')[0] ?? ''
      if (e.sourceType !== 'freelancer_payment' || !first.startsWith(PAYEE_PREFIX)) return undefined
      return byName.get(first.slice(PAYEE_PREFIX.length).trim()) ?? undefined
    },
    [byName, personOfVendor, vendorById],
  )

  return { personOf, personOfVendor }
}

/** ชื่อผู้รับเงินของรายจ่าย + รูป (ถ้าเป็นทีมงาน) */
export function ExpensePayee({ expense, person, empty = '—' }: { expense: Expense; person?: Freelancer; empty?: string }) {
  const name = expense.vendorSnapshot?.name ?? person?.name ?? empty
  if (!person) return <>{name}</>
  return (
    <span className="flex items-center gap-2">
      <FreelancerAvatar freelancer={person} className="h-7 w-7 rounded-full text-xs" />
      <span className="min-w-0">{name}</span>
    </span>
  )
}
