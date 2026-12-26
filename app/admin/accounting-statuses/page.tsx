'use client'

import { useEffect, useState } from 'react'
import { AccountingStatusEditor } from '@/components/admin/AccountingStatusManager'
import { Note, SettingsFrame, SettingsHeader, SettingsSkeleton } from '@/components/admin/settings/SettingsUI'
import { getJobsWithBudget } from '@/lib/firebase-utils'
import { getAccountingStatuses, type AccountingStatusDef } from '@/lib/job-accounting'

/**
 * Master data: สถานะทางบัญชีของงาน — ชื่อ สี ลำดับ (settings/jobAccounting)
 * ใช้ที่หน้างานถ่ายทอดสด (คอลัมน์บัญชี + ตัวกรอง), ฟอร์มงาน, ปฏิทินงาน (สีแถบงาน) และผู้ช่วย AI
 */
export default function AccountingStatusesPage() {
  const [statuses, setStatuses] = useState<AccountingStatusDef[] | null>(null)
  const [usage, setUsage] = useState<Map<string, number>>(new Map())
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    Promise.all([getAccountingStatuses(), getJobsWithBudget()])
      .then(([st, jobs]) => {
        const m = new Map<string, number>()
        for (const j of jobs) if (j.accountingStatus) m.set(j.accountingStatus, (m.get(j.accountingStatus) ?? 0) + 1)
        setUsage(m)
        setStatuses(st)
      })
      .catch((e) => { console.error(e); setFailed(true) })
  }, [])

  return (
    <SettingsFrame>
      <SettingsHeader title="สถานะทางบัญชี" hint="สีของสถานะเป็นสีแถบงานบนปฏิทินด้วย เปลี่ยนชื่อได้โดยงานเดิมไม่หลุด" />
      {failed ? (
        <Note tone="danger">โหลดสถานะไม่สำเร็จ กรุณารีเฟรชหน้านี้ก่อนแก้ไข เพื่อไม่ให้ทับข้อมูลเดิม</Note>
      ) : statuses === null ? (
        <SettingsSkeleton rows={2} />
      ) : (
        <AccountingStatusEditor statuses={statuses} usage={usage} onSaved={setStatuses} />
      )}
    </SettingsFrame>
  )
}
