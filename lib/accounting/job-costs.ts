import type { EquipmentPlan, Expense } from '../types'
import { uncountedPlanCost } from '../equipment/rental-cost'
import { round2 } from './calc'

/**
 * ต้นทุนต่องานที่ไม่ใช่ค่าจ้างทีมงาน: รายจ่ายที่ผูกงาน (ก่อน VAT) + ต้นทุนจากแผนจัดของที่ยังไม่ลงบัญชี
 * ไม่นับรายจ่ายที่มาจากการเบิก (freelancer_payment) — ผู้เรียกนับจาก payments เอง กันยอดเบิ้ล
 */
export function nonLaborCostByJob(expenses: Expense[], plans: EquipmentPlan[]): Map<string, number> {
  const out = new Map<string, number>()
  const add = (jobId: string, n: number) => out.set(jobId, round2((out.get(jobId) ?? 0) + n))
  const live = expenses.filter((e) => e.status !== 'cancelled')
  for (const e of live) if (e.jobId && e.sourceType !== 'freelancer_payment') add(e.jobId, e.amount ?? 0)
  const liveIds = new Set(live.map((e) => e.id))
  for (const plan of plans) if (plan.jobId) add(plan.jobId, uncountedPlanCost(plan, liveIds).sum)
  return out
}
