'use client'

import { useEffect, useState } from 'react'
import { getStorageDownloadUrl } from '@/lib/firebase-storage'
import type { Freelancer } from '@/lib/types'
import { Skeleton } from '@/components/ui/Skeleton'

/** รูปเดียวกันโชว์หลายแถว → ขอ URL จาก Storage ครั้งเดียวต่อ path (พังแล้วลองใหม่ได้) */
const urlCache = new Map<string, Promise<string>>()
const cachedUrl = (path: string) => {
  let p = urlCache.get(path)
  if (!p) {
    p = getStorageDownloadUrl(path)
    p.catch(() => urlCache.delete(path))
    urlCache.set(path, p)
  }
  return p
}

/** ตัวอักษรแทนรูป — ข้ามสระหน้า ("เจ" → "จ") */
const initialOf = (f: Freelancer) => (f.nickname || f.firstName || f.name).trim().replace(/^[เแโใไ]/, '').slice(0, 1).toUpperCase()

/**
 * รูปโปรไฟล์ — ใช้รูปจาก Storage (profileImagePath) เป็นหลักเพื่อไม่พึ่ง LINE CDN
 * ระหว่างรอ URL โชว์ skeleton (ไม่เปิด linePictureUrl ก่อน กันรูปกระพริบ) · Storage พัง → รูป LINE → ตัวอักษร
 * className = ขนาด + ความโค้ง
 */
export default function FreelancerAvatar({ freelancer, className = 'h-12 w-12 rounded-full text-lg' }: { freelancer: Freelancer; className?: string }) {
  const path = freelancer.profileImagePath
  // จำผลคู่กับ path — เปลี่ยน path แล้วผลเก่าไม่ถูกใช้
  const [stored, setStored] = useState<{ path: string; url: string | null } | null>(null)
  const [lineFailed, setLineFailed] = useState(false)

  useEffect(() => {
    if (!path) return
    let alive = true
    cachedUrl(path)
      .then((url) => { if (alive) setStored({ path, url }) })
      .catch(() => { if (alive) setStored({ path, url: null }) })
    return () => { alive = false }
  }, [path])

  const current = path && stored?.path === path ? stored : null
  if (path && !current) return <Skeleton className={`shrink-0 ${className}`} />

  const storageUrl = current?.url ?? null
  const url = storageUrl ?? (lineFailed ? null : freelancer.linePictureUrl)
  if (url) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- static export ไม่มี image optimizer
      <img
        src={url}
        alt=""
        onError={() => { if (storageUrl && path) setStored({ path, url: null }); else setLineFailed(true) }}
        className={`shrink-0 bg-gray-100 object-cover ${className}`}
      />
    )
  }
  return (
    <span aria-hidden className={`flex shrink-0 items-center justify-center bg-brand-soft font-bold text-brand ${className}`}>
      {initialOf(freelancer)}
    </span>
  )
}
