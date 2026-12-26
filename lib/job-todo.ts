import type { Job } from './types'

/** วันสุดท้ายของงาน ('' = ยังไม่ระบุวัน) */
export const jobLastDay = (j: Pick<Job, 'date' | 'endDate'>) => j.endDate || j.date || ''

/** งานจบแล้ว = วันสุดท้ายผ่านไปแล้ว (today = 'yyyy-MM-dd' เวลาท้องถิ่น) */
export const isPastJob = (j: Pick<Job, 'date' | 'endDate'>, today: string) => !!jobLastDay(j) && jobLastDay(j) < today

/** รอวางบิล = จบแล้ว ไม่ใช่ร่าง/ยกเลิก และสถานะบัญชียังว่างหรือ "ยังไม่วางบิล" */
export const needsBilling = (j: Job, today: string) =>
  isPastJob(j, today) && j.status !== 'cancelled' && j.status !== 'draft' && (!j.accountingStatus || j.accountingStatus === 'unbilled')
