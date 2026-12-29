import {
  collection,
  doc,
  addDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  getDocs,
  getDoc,
  query,
  where,
  orderBy,
  limit,
  increment,
  deleteField,
  documentId,
  runTransaction,
} from 'firebase/firestore'
import { httpsCallable } from 'firebase/functions'
import { db, functions } from './firebase'
import type { Job, Freelancer, JobAssignment, Payment, DashboardStats, Position, AppSettings, LineMessageLog } from './types'
import { rememberJobPlace } from './job-places'
import { PAYMENT_TAX_DECIMALS } from './utils'

/** อ่านเฉพาะเอกสารตาม id (ไม่ซ้ำ) — Firestore รับ 'in' ครั้งละ 30 */
async function getDocsByIds<T>(name: string, ids: string[]): Promise<Map<string, T>> {
  const list = [...new Set(ids.filter(Boolean))]
  const chunks = Array.from({ length: Math.ceil(list.length / 30) }, (_, i) => list.slice(i * 30, i * 30 + 30))
  const snaps = await Promise.all(chunks.map((c) => getDocs(query(collection(db, name), where(documentId(), 'in', c)))))
  return new Map(snaps.flatMap((s) => s.docs).map((d) => [d.id, { id: d.id, ...d.data() } as T]))
}

// ─── Jobs ────────────────────────────────────────────────────────────────────

// ⚠️ budget เป็นข้อมูลลับ — เก็บแยกที่ jobFinance/{jobId} (Firestore rules: admin-only)
// jobs doc หลักไม่มี budget เพื่อไม่ให้หลุดไปกับ getJobs() ฝั่ง LIFF

/** อ่านงานจาก Firestore — สถานะเก่า 'published' (เลิกใช้ ธ.ค. 2569) = ยืนยันแล้ว */
const toJob = (data: object): Job => {
  const job = data as Omit<Job, 'status'> & { status: Job['status'] | 'published' }
  return { ...job, status: job.status === 'published' ? 'in_progress' : job.status }
}

export async function getJobs(): Promise<Job[]> {
  const q = query(collection(db, 'jobs'), orderBy('date', 'desc'))
  const snap = await getDocs(q)
  return snap.docs.map((d) => toJob({ id: d.id, ...d.data() }))
}

export async function getJob(id: string): Promise<Job | null> {
  const snap = await getDoc(doc(db, 'jobs', id))
  if (!snap.exists()) return null
  return toJob({ id: snap.id, ...snap.data() })
}

// Admin เท่านั้น — join budget จาก jobFinance
export async function getJobsWithBudget(): Promise<Job[]> {
  const [jobsSnap, finSnap] = await Promise.all([
    getDocs(query(collection(db, 'jobs'), orderBy('date', 'desc'))),
    getDocs(collection(db, 'jobFinance')),
  ])
  const fin = new Map(finSnap.docs.map((d) => [d.id, d.data() as { budget?: number; accountingStatus?: string }]))
  return jobsSnap.docs.map((d) => {
    const f = fin.get(d.id)
    return toJob({ id: d.id, ...d.data(), budget: f?.budget ?? 0, ...(f?.accountingStatus ? { accountingStatus: f.accountingStatus } : {}) })
  })
}

/** งานที่ยังไม่จบ (รวมงานหลายวันที่กำลังถ่าย) — query เฉพาะที่ต้องโชว์ ไม่โหลดทั้ง collection · ไม่มี budget */
export async function getUpcomingJobs(today: string): Promise<Job[]> {
  const snaps = await Promise.all(['date', 'endDate'].map((f) => getDocs(query(collection(db, 'jobs'), where(f, '>=', today)))))
  return [...new Map(snaps.flatMap((s) => s.docs).map((d) => [d.id, toJob({ id: d.id, ...d.data() })])).values()]
}

type JobFinance = { budget?: number; accountingStatus?: string }
const withFinance = (j: Job, f?: JobFinance): Job =>
  ({ ...j, budget: f?.budget ?? 0, ...(f?.accountingStatus ? { accountingStatus: f.accountingStatus } : {}) }) as Job

/** งานที่จะถึง + ราคาขาย/สถานะบัญชี (Admin) — ใช้โชว์ก่อนระหว่างรอ getJobsWithBudget() */
export async function getUpcomingJobsWithBudget(today: string): Promise<Job[]> {
  const jobs = await getUpcomingJobs(today)
  const fin = await getDocsByIds<JobFinance>('jobFinance', jobs.map((j) => j.id))
  return jobs.map((j) => withFinance(j, fin.get(j.id)))
}

/** งานเฉพาะ id ที่ต้องใช้ · ไม่มี budget */
export async function getJobsByIds(ids: string[]): Promise<Job[]> {
  return [...(await getDocsByIds<Job>('jobs', ids)).values()]
}

/** งานเฉพาะ id ที่ต้องใช้ + ราคาขาย/สถานะบัญชี (Admin) */
export async function getJobsWithBudgetByIds(ids: string[]): Promise<Job[]> {
  const [jobs, fin] = await Promise.all([getJobsByIds(ids), getDocsByIds<JobFinance>('jobFinance', ids)])
  return jobs.map((j) => withFinance(j, fin.get(j.id)))
}

export async function getJobWithBudget(id: string): Promise<Job | null> {
  const [jobSnap, finSnap] = await Promise.all([
    getDoc(doc(db, 'jobs', id)),
    getDoc(doc(db, 'jobFinance', id)),
  ])
  if (!jobSnap.exists()) return null
  const f = finSnap.exists() ? (finSnap.data() as { budget?: number; accountingStatus?: string }) : undefined
  return toJob({ id: jobSnap.id, ...jobSnap.data(), budget: f?.budget ?? 0, ...(f?.accountingStatus ? { accountingStatus: f.accountingStatus } : {}) })
}

export async function createJob(data: Omit<Job, 'id' | 'createdAt' | 'updatedAt'>): Promise<string> {
  const { budget, accountingStatus, dates, ...rest } = data
  const ref = await addDoc(collection(db, 'jobs'), {
    ...rest,
    ...(dates?.length ? { dates } : {}), // ติดกัน = ไม่เก็บ dates
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  })
  await setDoc(doc(db, 'jobFinance', ref.id), { budget: budget ?? 0, ...(accountingStatus ? { accountingStatus } : {}) })
  rememberJobPlace(rest.location, rest.mapUrl).catch(() => {}) // autocomplete สถานที่ครั้งหน้า
  return ref.id
}

export async function updateJob(id: string, data: Partial<Job>): Promise<void> {
  // ข้อมูลเงิน/บัญชีไม่ลง jobs doc · merge = ไม่ทับ field อื่นใน jobFinance (budget ↔ accountingStatus)
  const { budget, accountingStatus, dates, ...rest } = data
  await updateDoc(doc(db, 'jobs', id), {
    ...rest,
    // dates: [] = กลับเป็นช่วงวันติดกัน → ลบ field
    ...(dates !== undefined ? { dates: dates.length ? dates : deleteField() } : {}),
    updatedAt: new Date().toISOString(),
  })
  if (rest.location) rememberJobPlace(rest.location, rest.mapUrl).catch(() => {})
  const fin = { ...(budget !== undefined ? { budget } : {}), ...(accountingStatus !== undefined ? { accountingStatus: accountingStatus || deleteField() } : {}) }
  if (Object.keys(fin).length) await setDoc(doc(db, 'jobFinance', id), fin, { merge: true })
}

export async function deleteJob(id: string): Promise<void> {
  await Promise.all([
    deleteDoc(doc(db, 'jobs', id)),
    deleteDoc(doc(db, 'jobFinance', id)),
  ])
}

// ─── Freelancers ─────────────────────────────────────────────────────────────

export async function getFreelancers(): Promise<Freelancer[]> {
  const q = query(collection(db, 'freelancers'), orderBy('createdAt', 'desc'))
  const snap = await getDocs(q)
  return snap.docs.map((d) => ({ id: d.id, ...d.data() } as Freelancer))
}

export async function getFreelancer(id: string): Promise<Freelancer | null> {
  const snap = await getDoc(doc(db, 'freelancers', id))
  if (!snap.exists()) return null
  return { id: snap.id, ...snap.data() } as Freelancer
}

export async function getFreelancerByLineId(lineUserId: string): Promise<Freelancer | null> {
  const q = query(collection(db, 'freelancers'), where('lineUserId', '==', lineUserId))
  const snap = await getDocs(q)
  if (snap.empty) return null
  const d = snap.docs[0]
  return { id: d.id, ...d.data() } as Freelancer
}

export async function createFreelancer(data: Omit<Freelancer, 'id' | 'createdAt' | 'totalEarned'>): Promise<string> {
  const ref = await addDoc(collection(db, 'freelancers'), {
    ...data,
    totalEarned: 0,
    createdAt: new Date().toISOString(),
  })
  return ref.id
}

export async function updateFreelancer(id: string, data: Partial<Freelancer>): Promise<void> {
  await updateDoc(doc(db, 'freelancers', id), data)
}

/**
 * Pre-generate a Firestore doc ID for a new freelancer.
 * ใช้ก่อนอัพโหลด ID card เพื่อให้ storage path ใช้ freelancerId ได้เลย
 */
export function generateFreelancerDocId(): string {
  return doc(collection(db, 'freelancers')).id
}

/**
 * Self-registration จาก LIFF:
 * - ถ้ายังไม่มี doc → สร้างใหม่ด้วย predefinedId (pre-generated ก่อน upload)
 * - ถ้ามีแล้ว → update เฉพาะ field ที่ส่งมา (ไม่แตะ totalEarned, createdAt)
 */
export async function upsertFreelancerByLineId(
  lineUserId: string,
  data: {
    lineDisplayName: string
    linePictureUrl?: string
    namePrefix: string
    firstName: string
    lastName: string
    phone: string
    email?: string
    bankAccount: string
    bankName: string
    idCardImagePath?: string  // storage path (ไม่ใช่ URL)
    position?: string
    nickname?: string
  },
  predefinedId?: string  // ส่งมาเฉพาะกรณีสร้างใหม่ (pre-generated ก่อน upload)
): Promise<string> {
  // ชื่อเต็ม ใช้สำหรับ denormalize ใน payments / assignments
  const fullName = `${data.namePrefix}${data.firstName} ${data.lastName}`

  const existing = await getFreelancerByLineId(lineUserId)

  if (existing) {
    const updateData: Record<string, unknown> = {
      lineDisplayName: data.lineDisplayName,
      linePictureUrl: data.linePictureUrl ?? '',
      namePrefix: data.namePrefix,
      firstName: data.firstName,
      lastName: data.lastName,
      name: fullName,
      phone: data.phone,
      email: data.email ?? '',
      bankAccount: data.bankAccount,
      bankName: data.bankName,
      ...(data.position !== undefined ? { position: data.position } : {}),
      ...(data.nickname !== undefined ? { nickname: data.nickname.trim() } : {}),
    }
    if (data.idCardImagePath) {
      updateData.idCardImagePath = data.idCardImagePath
    }
    await updateDoc(doc(db, 'freelancers', existing.id), updateData)
    return existing.id
  }

  // สร้างใหม่ — ใช้ predefinedId ถ้ามี (เพื่อให้ storage path ตรงกับ freelancerId)
  const newRef = predefinedId
    ? doc(db, 'freelancers', predefinedId)
    : doc(collection(db, 'freelancers'))
  await setDoc(newRef, {
    lineUserId,
    lineDisplayName: data.lineDisplayName,
    linePictureUrl: data.linePictureUrl ?? '',
    namePrefix: data.namePrefix,
    firstName: data.firstName,
    lastName: data.lastName,
    name: fullName,
    phone: data.phone,
    email: data.email ?? '',
    bankAccount: data.bankAccount,
    bankName: data.bankName,
    idCardImagePath: data.idCardImagePath ?? '',
    ...(data.position ? { position: data.position } : {}),
    ...(data.nickname?.trim() ? { nickname: data.nickname.trim() } : {}),
    totalEarned: 0,
    isActive: true,
    createdAt: new Date().toISOString(),
  })
  return newRef.id
}

// ─── Job Assignments ─────────────────────────────────────────────────────────

export async function getAssignmentsByJob(jobId: string): Promise<JobAssignment[]> {
  const q = query(collection(db, 'jobAssignments'), where('jobId', '==', jobId))
  const snap = await getDocs(q)
  return snap.docs.map((d) => ({ id: d.id, ...d.data() } as JobAssignment))
}

export async function getAssignmentsByFreelancer(freelancerId: string): Promise<JobAssignment[]> {
  const q = query(
    collection(db, 'jobAssignments'),
    where('freelancerId', '==', freelancerId),
    orderBy('assignedAt', 'desc')
  )
  const snap = await getDocs(q)
  return snap.docs.map((d) => ({ id: d.id, ...d.data() } as JobAssignment))
}

export async function createAssignment(data: Omit<JobAssignment, 'id' | 'assignedAt'>): Promise<string> {
  const ref = await addDoc(collection(db, 'jobAssignments'), {
    ...data,
    assignedAt: new Date().toISOString(),
  })
  return ref.id
}

export async function updateAssignment(id: string, data: Partial<JobAssignment>): Promise<void> {
  await updateDoc(doc(db, 'jobAssignments', id), data)
}

export async function deleteAssignment(id: string): Promise<void> {
  await deleteDoc(doc(db, 'jobAssignments', id))
}

// ─── Payments ────────────────────────────────────────────────────────────────

export async function getPayments(): Promise<Payment[]> {
  const q = query(collection(db, 'payments'), orderBy('requestedAt', 'desc'))
  const snap = await getDocs(q)
  return snap.docs.map((d) => ({ id: d.id, ...d.data() } as Payment))
}

/** การเบิกที่ยังต้องจัดการ (รออนุมัติ / รอโอน) */
export async function getOpenPayments(): Promise<Payment[]> {
  const snap = await getDocs(query(collection(db, 'payments'), where('status', 'in', ['pending', 'approved'])))
  return snap.docs.map((d) => ({ id: d.id, ...d.data() } as Payment))
}

export async function getPaymentsByIds(ids: string[]): Promise<Payment[]> {
  return [...(await getDocsByIds<Payment>('payments', ids)).values()]
}

export async function getLatestPayments(count: number): Promise<Payment[]> {
  const snap = await getDocs(query(collection(db, 'payments'), orderBy('requestedAt', 'desc'), limit(count)))
  return snap.docs.map((d) => ({ id: d.id, ...d.data() } as Payment))
}

// query payments ด้วย freelancerId (Firestore doc ID) — ใช้ทั้ง Admin และ Freelancer LIFF
export async function getPaymentsByFreelancer(freelancerId: string): Promise<Payment[]> {
  const q = query(
    collection(db, 'payments'),
    where('freelancerId', '==', freelancerId),
    orderBy('requestedAt', 'desc')
  )
  const snap = await getDocs(q)
  return snap.docs.map((d) => ({ id: d.id, ...d.data() } as Payment))
}

export async function createPayment(
  data: Omit<Payment, 'id' | 'requestedAt'>,
  freelancerEmail?: string,
): Promise<string> {
  const requestedAt = new Date().toISOString()
  // การเบิกใหม่ทุกใบคิดภาษีถึงสตางค์ — ใบเก่าที่ไม่มี field นี้ยังปัดเป็นบาทตามที่โอนไปแล้ว
  const clean = {
    ...Object.fromEntries(Object.entries(data).filter(([, v]) => v !== undefined)),
    taxDecimals: PAYMENT_TAX_DECIMALS,
  }
  const ref = await addDoc(collection(db, 'payments'), { ...clean, requestedAt })

  // ส่งเมลแจ้งเตือน admin + freelancer (fire-and-forget)
  httpsCallable(functions, 'sendPaymentNotification')({
    ...clean,
    requestedAt,
    freelancerEmail: freelancerEmail ?? null,
  }).catch(() => {})

  return ref.id
}

export async function updatePayment(id: string, data: Partial<Payment>): Promise<void> {
  await updateDoc(doc(db, 'payments', id), data)
}

/** อนุมัติ + ค่าที่แอดมินปรับ (วัน/คิว/ยอด) เขียนครั้งเดียว — ไม่มีช่วงที่ยอดเปลี่ยนแล้วแต่ยังไม่อนุมัติ */
export async function approvePayment(
  id: string,
  adminNotes?: string,
  changes: Partial<Pick<Payment, 'workDates' | 'queueCount' | 'ratePerQueue' | 'amount'>> = {},
): Promise<void> {
  await updateDoc(doc(db, 'payments', id), {
    ...changes,
    status: 'approved',
    approvedAt: new Date().toISOString(),
    adminNotes: adminNotes || '',
  })
}

export async function markPaymentPaid(id: string, freelancerId: string, amount: number, adminNotes?: string, payoutSlipPath?: string): Promise<void> {
  await updateDoc(doc(db, 'payments', id), {
    status: 'paid',
    paidAt: new Date().toISOString(),
    // โอนตอนนี้ = หักภาษีถึงสตางค์ (รวมใบที่ขอเบิกไว้ก่อนเปลี่ยนระบบ) — paymentTax อ่านค่านี้หลังโอน
    taxDecimals: PAYMENT_TAX_DECIMALS,
    adminNotes: adminNotes || '',
    ...(payoutSlipPath ? { payoutSlipPath } : {}),
  })
  // ใช้ increment() เพื่อหลีกเลี่ยง race condition (atomic server-side add)
  await updateDoc(doc(db, 'freelancers', freelancerId), {
    totalEarned: increment(amount),
  })
}

// ย้อนการยืนยันโอน: paid → approved — หักคืน totalEarned + ถอด paidAt/payoutSlipPath
// ⚠️ caller ต้องเรียก removeExpenseForPayment() ควบคู่เพื่อลบ Expense ที่ bridge สร้างไว้
export async function revertPaymentPaid(id: string, freelancerId: string, amount: number): Promise<void> {
  await updateDoc(doc(db, 'payments', id), {
    status: 'approved',
    paidAt: deleteField(),
    payoutSlipPath: deleteField(),
  })
  // atomic decrement — ย้อนยอดที่ markPaymentPaid บวกไว้
  await updateDoc(doc(db, 'freelancers', freelancerId), {
    totalEarned: increment(-amount),
  })
}

export async function rejectPayment(id: string, adminNotes?: string): Promise<void> {
  await updateDoc(doc(db, 'payments', id), {
    status: 'rejected',
    rejectedAt: new Date().toISOString(),
    adminNotes: adminNotes || '',
  })
}

/**
 * ลบการเบิกถาวร — ลบได้เฉพาะที่รออนุมัติ (pending)
 * เช็กสถานะล่าสุดใน transaction กันหน้าจอค้างแล้วลบใบที่แอดมินอีกคนเพิ่งอนุมัติ/โอนไป
 * คืน 'not_pending' = ไม่ได้ลบ
 */
export async function deletePayment(id: string): Promise<'deleted' | 'not_pending'> {
  const ref = doc(db, 'payments', id)
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref)
    if (snap.exists() && snap.data().status !== 'pending') return 'not_pending'
    tx.delete(ref)
    return 'deleted'
  })
}

// ─── Payment Report Email ─────────────────────────────────────────────────────

export interface FreelancerReportPayload {
  freelancerEmail: string
  freelancerName: string
  period: string
  payments: {
    workDescription: string
    position?: string
    workDates?: string[]
    amount: number
    tax: number      // ภาษีที่หักจริงของใบนี้ (paymentTax) — function ใช้ค่านี้ ไม่คิดใหม่
    net: number
    paidAt?: string
  }[]
  totalGross: number
  totalTax: number
  totalNet: number
}

export async function sendPaymentReport(reports: FreelancerReportPayload[]): Promise<void> {
  await httpsCallable(functions, 'sendPaymentReport')({ reports })
}

export async function sendPayoutNotification(freelancerId: string, paymentIds: string[], payoutSlipPath?: string): Promise<void> {
  await httpsCallable(functions, 'sendPayoutNotification')({ freelancerId, paymentIds, payoutSlipPath })
}

// ส่งรายละเอียดงานให้ freelancer ทาง LINE — server อ่านข้อมูลงานเอง (ไม่มีราคา)
export interface SendJobDetailsResult {
  sent: string[]
  failed: { id: string; name: string; reason: string }[]
}
export async function sendJobDetails(
  jobId: string, freelancerIds: string[], message?: string,
  opts: { includePlans?: boolean; template?: 'details' | 'completed'; groupIds?: string[] } = {},
): Promise<SendJobDetailsResult> {
  const r = await httpsCallable<unknown, SendJobDetailsResult>(functions, 'sendJobDetails')({ jobId, freelancerIds, groupIds: opts.groupIds ?? [], message, includePlans: opts.includePlans ?? true, template: opts.template ?? 'details' })
  return r.data
}

/** คำขอเบิกของงานนี้ (admin) — ใช้ดูว่าใครเบิกไปแล้ว */
export async function getPaymentsByJob(jobId: string): Promise<Payment[]> {
  const snap = await getDocs(query(collection(db, 'payments'), where('jobId', '==', jobId)))
  return snap.docs.map((d) => ({ id: d.id, ...d.data() } as Payment))
}

/** ใครเคยได้รายละเอียดงานนี้ไปแล้ว (จาก lineMessageLogs) */
export async function getJobSendLogs(jobId: string): Promise<LineMessageLog[]> {
  const snap = await getDocs(query(collection(db, 'lineMessageLogs'), where('jobId', '==', jobId)))
  return snap.docs.map((d) => ({ id: d.id, ...d.data() } as LineMessageLog))
}

export interface MigrateProfilePicturesResult {
  total: number
  migrated: number
  skipped: number
  failed: { id: string; name: string; reason: string }[]
}

export async function migrateProfilePictures(): Promise<MigrateProfilePicturesResult> {
  const callable = httpsCallable<unknown, MigrateProfilePicturesResult>(functions, 'migrateProfilePictures')
  const res = await callable({})
  return res.data
}

// ─── Positions ───────────────────────────────────────────────────────────────

export async function getPositions(): Promise<Position[]> {
  const q = query(collection(db, 'positions'), orderBy('createdAt', 'asc'))
  const snap = await getDocs(q)
  return snap.docs.map((d) => ({ id: d.id, ...d.data() } as Position))
}

export async function createPosition(name: string): Promise<string> {
  const ref = await addDoc(collection(db, 'positions'), {
    name: name.trim(),
    createdAt: new Date().toISOString(),
  })
  return ref.id
}

export async function updatePosition(id: string, name: string): Promise<void> {
  await updateDoc(doc(db, 'positions', id), { name: name.trim() })
}

export async function deletePosition(id: string): Promise<void> {
  await deleteDoc(doc(db, 'positions', id))
}

// ─── App Settings ────────────────────────────────────────────────────────────

const SETTINGS_DOC = 'app'

export async function getAppSettings(): Promise<AppSettings | null> {
  const snap = await getDoc(doc(db, 'settings', SETTINGS_DOC))
  if (!snap.exists()) return null
  return snap.data() as AppSettings
}

export async function saveAppSettings(data: Omit<AppSettings, 'updatedAt'>): Promise<void> {
  await updateDoc(doc(db, 'settings', SETTINGS_DOC), {
    ...data,
    updatedAt: new Date().toISOString(),
  })
}

export async function initAppSettings(data: Omit<AppSettings, 'updatedAt'>): Promise<void> {
  // ใช้ setDoc เพื่อ create-or-update
  const { setDoc } = await import('firebase/firestore')
  await setDoc(doc(db, 'settings', SETTINGS_DOC), {
    ...data,
    updatedAt: new Date().toISOString(),
  })
}

// ─── Dashboard Stats ─────────────────────────────────────────────────────────

export async function getDashboardStats(): Promise<DashboardStats> {
  const [jobs, freelancers, payments] = await Promise.all([
    getDocs(collection(db, 'jobs')),
    getDocs(collection(db, 'freelancers')),
    getDocs(collection(db, 'payments')),
  ])

  const jobsData = jobs.docs.map((d) => toJob(d.data()))
  const paymentsData = payments.docs.map((d) => d.data() as Payment)

  const activeJobs = jobsData.filter((j) => j.status === 'in_progress').length
  const pendingPayments = paymentsData.filter((p) => p.status === 'pending' || p.status === 'approved').length
  const pendingPaymentAmount = paymentsData
    .filter((p) => p.status === 'pending' || p.status === 'approved')
    .reduce((sum, p) => sum + p.amount, 0)
  const totalPaidAmount = paymentsData
    .filter((p) => p.status === 'paid')
    .reduce((sum, p) => sum + p.amount, 0)

  return {
    totalJobs: jobs.size,
    activeJobs,
    totalFreelancers: freelancers.size,
    pendingPayments,
    totalPaidAmount,
    pendingPaymentAmount,
  }
}

// ─── LINE Message Logs ────────────────────────────────────────────────────────

export async function getLineMessageLogs(month: string): Promise<LineMessageLog[]> {
  const q = query(
    collection(db, 'lineMessageLogs'),
    where('month', '==', month),
    orderBy('sentAt', 'desc')
  )
  const snap = await getDocs(q)
  return snap.docs.map((d) => ({ id: d.id, ...d.data() } as LineMessageLog))
}
