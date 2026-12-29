'use client'

import FreelancerAvatar from '@/components/admin/FreelancerAvatar'
import { Fragment, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import {
  CheckCircleIcon,
  XCircleIcon,
  MagnifyingGlassIcon,
  ChevronRightIcon,
  ReceiptRefundIcon,
  ArrowUturnLeftIcon,
  PlusIcon,
  CalendarDaysIcon,
  PencilSquareIcon,
  TrashIcon,
  CreditCardIcon,
} from '@heroicons/react/24/outline'
import Modal from '@/components/ui/Modal'
import ConfirmDialog from '@/components/ui/ConfirmDialog'
import FormListbox from '@/components/ui/FormListbox'
import JobSelect from '@/components/ui/JobSelect'
import { getPayments, getOpenPayments, getPaymentsByIds, getJobsWithBudget, getJobsWithBudgetByIds, getFreelancers, getPositions, createPayment, updatePayment, approvePayment, markPaymentPaid, rejectPayment, revertPaymentPaid, deletePayment } from '@/lib/firebase-utils'
import { syncExpenseFromPayment, removeExpenseForPayment } from '@/lib/accounting/payment-expense-bridge'
import { round2 } from '@/lib/accounting/calc'
import { getExpenses } from '@/lib/accounting/expenses'
import { nonLaborCostByJob } from '@/lib/accounting/job-costs'
import { getEquipmentPlans } from '@/lib/equipment/plans'
import { deleteField } from 'firebase/firestore'
import { getStorageDownloadUrl, uploadExpenseSlip } from '@/lib/firebase-storage'
import type { Freelancer, Job, Payment, PaymentStatus, Position } from '@/lib/types'
import { PAYMENT_TAX_DECIMALS, calcTax, paymentTax, paymentTaxDecimals, paymentPayout, formatCurrency } from '@/lib/utils'
import { dateRuns, formatDateRuns, jobDays } from '@/lib/job-dates'
import ActionMenu, { type ActionMenuItem } from '@/components/ui/ActionMenu'
import CountTabs from '@/components/ui/CountTabs'
import LoadFailed from '@/components/ui/LoadFailed'
import { PaymentStatusDot } from '@/components/ui/StatusDot'
import JobDateBlock from '@/components/admin/JobDateBlock'
import { useAuth } from '@/lib/auth-context'
import { canAccessPath } from '@/lib/roles'
import { format, parseISO } from 'date-fns'
import ApprovePaymentForm, { paymentQueues, type ApproveChanges } from '@/components/payments/ApprovePaymentForm'
import WorkDatePicker from '@/components/payments/WorkDatePicker'
import QueueAmountInput, { queueTotal } from '@/components/payments/QueueAmountInput'
import FreelancerSelect from '@/components/admin/FreelancerSelect'
import { Skeleton, SkeletonImage } from '@/components/ui/Skeleton'
import CelebrationOverlay from '@/components/ui/CelebrationOverlay'

type ViewMode = 'list' | 'grouped'

const STATUS_TABS: { value: PaymentStatus | 'all'; label: string }[] = [
  { value: 'pending', label: 'รออนุมัติ' },
  { value: 'approved', label: 'รอโอน' },
  { value: 'paid', label: 'โอนแล้ว' },
  { value: 'rejected', label: 'ปฏิเสธ' },
  { value: 'all', label: 'ทั้งหมด' },
]

const sumPayout = (list: Payment[]) => round2(list.reduce((s, p) => s + paymentPayout(p), 0))

/** วันที่ทำงาน — รวมวันติดกันเป็นช่วง ปี พ.ศ. */
const workDatesLabel = (days: string[]) => formatDateRuns(dateRuns(days))
/** วันที่ (เวลาท้องถิ่น) ของ timestamp — ปี พ.ศ. ย่อ */
const dayLabel = (iso: string) => {
  const d = format(parseISO(iso), 'yyyy-MM-dd')
  return formatDateRuns([{ start: d, end: d }], { shortYear: true })
}

/**
 * ปุ่มดูสลิปค่าใช้จ่าย — จัดการ loading ของตัวเองแยกต่อ instance
 * เรียก getStorageDownloadUrl เพื่อขอ URL พร้อม token (ต้อง login อยู่)
 */
function SlipButton({ payment, onOpen, onError }: { payment: Payment; onOpen: (url: string) => void; onError: () => void }) {
  const [loading, setLoading] = useState(false)
  if (!payment.expenseSlipPath && !payment.expenseSlipUrl) return null

  const handleClick = async () => {
    // backward compat: ข้อมูลเก่าที่เก็บ URL โดยตรง
    if (!payment.expenseSlipPath) return onOpen(payment.expenseSlipUrl!)
    setLoading(true)
    try {
      onOpen(await getStorageDownloadUrl(payment.expenseSlipPath))
    } catch {
      onError()
    } finally {
      setLoading(false)
    }
  }

  return (
    <button type="button" onClick={handleClick} disabled={loading} className="inline-flex items-center gap-1 text-xs font-medium text-brand hover:underline disabled:opacity-50">
      <ReceiptRefundIcon className="h-4 w-4" /> {loading ? 'กำลังเปิด…' : 'ดูสลิป'}
    </button>
  )
}

/** "2 คิว × ฿1,500" — ยอดที่ freelancer ขอจาก LIFF (แอดมินแก้ยอดทีหลังได้ บรรทัดนี้ยังเป็นที่ขอ) */
function queueLabel(p: Payment): string {
  if (!p.queueCount || !p.ratePerQueue) return ''
  return `${p.queueCount.toLocaleString('th-TH')} คิว × ${formatCurrency(p.ratePerQueue)}`
}

const isOpen = (p: Payment) => p.status === 'pending' || p.status === 'approved'

export default function PaymentsPage() {
  // useSearchParams ใน static export ต้องอยู่ใต้ Suspense
  return <Suspense fallback={null}><PaymentsContent /></Suspense>
}

function PaymentsContent() {
  const params = useSearchParams()
  const { role } = useAuth()
  const [payments, setPayments] = useState<Payment[]>([])
  const [jobs, setJobs] = useState<Job[]>([])
  const [freelancers, setFreelancers] = useState<Freelancer[]>([])
  const [positions, setPositions] = useState<Position[]>([])
  const [loading, setLoading] = useState(true)
  // full = ประวัติครบทุกสถานะแล้ว · ก่อนหน้านั้นมีแค่รายการรออนุมัติ/รอโอน กับงานของรายการเหล่านั้น
  const [full, setFull] = useState(false)
  const [partial, setPartial] = useState(false)
  const [failed, setFailed] = useState(false)
  // ต้นทุนอื่นของงาน (รายจ่าย + แผนจัดของ) — null = ยังโหลดไม่เสร็จ
  const [otherCosts, setOtherCosts] = useState<Map<string, number> | null>(null)
  const [costFailed, setCostFailed] = useState(false)
  const loadSeq = useRef(0)
  const loaded = useRef<{ payments: Payment[]; jobs: Job[]; full: boolean }>({ payments: [], jobs: [], full: false })

  // ── Create form state ─────────────────────────────────────────────────────
  const [createOpen, setCreateOpen] = useState(false)
  const [newFreelancerId, setNewFreelancerId] = useState('')
  const [newJobId, setNewJobId] = useState('')
  const [newPosition, setNewPosition] = useState('')
  const [newWorkDates, setNewWorkDates] = useState<string[]>([])
  // ยอด = จำนวนคิว × ราคาต่อคิว (เหมือนฟอร์มเบิกใน LIFF)
  // จำนวนคิว: null = ตามจำนวนวันที่เลือก · กด +/− หรือพิมพ์เอง = ค่าที่ตั้ง (แก้รายการเดิม = ค่าที่บันทึกไว้)
  const [newQueuesOverride, setNewQueuesOverride] = useState<string | null>(null)
  const [newRate, setNewRate] = useState('')
  const [newNotes, setNewNotes] = useState('')
  const [newStatus, setNewStatus] = useState<'pending' | 'approved' | 'paid'>('pending')
  const [newShowExpense, setNewShowExpense] = useState(false)
  const [newExpenseAmount, setNewExpenseAmount] = useState('')
  const [newExpenseFile, setNewExpenseFile] = useState<File | null>(null)
  const [newExpensePreview, setNewExpensePreview] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const [createError, setCreateError] = useState('')

  // ── Edit form state ───────────────────────────────────────────────────────
  const [editOpen, setEditOpen] = useState(false)
  const [editPayment, setEditPayment] = useState<Payment | null>(null)
  const [editJobId, setEditJobId] = useState('')
  const [editPosition, setEditPosition] = useState('')
  const [editWorkDates, setEditWorkDates] = useState<string[]>([])
  const [editQueuesOverride, setEditQueuesOverride] = useState<string | null>(null)
  const [editRate, setEditRate] = useState('')
  const [editNotes, setEditNotes] = useState('')
  const [editShowExpense, setEditShowExpense] = useState(false)
  const [editExpenseAmount, setEditExpenseAmount] = useState('')
  const [editExpenseFile, setEditExpenseFile] = useState<File | null>(null)
  const [editExpensePreview, setEditExpensePreview] = useState<string | null>(null)
  const [editExpenseExistingPath, setEditExpenseExistingPath] = useState('')
  const [editSaving, setEditSaving] = useState(false)
  const [editError, setEditError] = useState('')

  const [search, setSearch] = useState('')
  const [filterStatus, setFilterStatus] = useState<PaymentStatus | 'all'>(() => STATUS_TABS.find((t) => t.value === params.get('status'))?.value ?? 'pending')
  const [viewMode, setViewMode] = useState<ViewMode>('grouped')
  const [selectedPayment, setSelectedPayment] = useState<Payment | null>(null)
  const [adminNotes, setAdminNotes] = useState('')
  const [editAmount, setEditAmount] = useState('')
  const [actionType, setActionType] = useState<'approve' | 'paid' | 'reject' | 'unapprove' | 'unpay' | null>(null)
  const [saving, setSaving] = useState(false)
  // แยก open ออกจากเป้าหมาย — ข้อความในกล่องยืนยันไม่หายระหว่างกล่องกำลังปิด
  const [deleteTarget, setDeleteTarget] = useState<Payment | null>(null)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [slipUrl, setSlipUrl] = useState<string | null>(null)
  const [showCelebration, setShowCelebration] = useState(false)
  const [toast, setToast] = useState<{ msg: string; type: 'success' | 'warning' | 'error' } | null>(null)
  const lastToast = useRef(toast)
  if (toast) lastToast.current = toast

  const showToast = (msg: string, type: 'success' | 'warning' | 'error' = 'success') => {
    setToast({ msg, type })
    setTimeout(() => setToast(null), 3000)
  }

  const load = async (silent = false) => {
    const seq = ++loadSeq.current // รอบเก่าที่ตอบช้า ห้ามทับรอบใหม่
    const show = (payments: Payment[], jobs: Job[], full: boolean) => {
      loaded.current = { payments, jobs, full }
      setPayments(payments)
      setJobs(jobs)
      setFull(full)
      setPartial(true)
    }
    if (!silent) setLoading(true)
    setFailed(false)
    try {
      // 1) รายการที่ต้องจัดการ — น้อยและใช้ทันที
      const [open, freelancerData, positionData] = await Promise.all([getOpenPayments(), getFreelancers(), getPositions()])
      const prev = loaded.current
      const openIds = new Set(open.map((p) => p.id))
      const known = new Set(prev.jobs.map((j) => j.id))
      const [settled, newJobs] = await Promise.all([
        // ที่เพิ่งโอน/ปฏิเสธไป → อ่านสถานะใหม่ ไม่ให้หายจากยอดระหว่างรอขั้น 2
        getPaymentsByIds(prev.payments.filter((p) => isOpen(p) && !openIds.has(p.id)).map((p) => p.id)),
        getJobsWithBudgetByIds(open.map((p) => p.jobId ?? '').filter((id) => !known.has(id))),
      ])
      if (seq !== loadSeq.current) return
      const fresh = [...open, ...settled]
      const freshIds = new Set(fresh.map((p) => p.id))
      setFreelancers(freelancerData)
      setPositions(positionData)
      show(
        [...fresh, ...prev.payments.filter((p) => !isOpen(p) && !freshIds.has(p.id))].sort((a, b) => b.requestedAt.localeCompare(a.requestedAt)),
        [...prev.jobs, ...newJobs],
        prev.full,
      )
      setLoading(false)
      // 2) ประวัติทั้งหมด + งานทั้งหมด ตามมาเบื้องหลัง
      const [all, allJobs] = await Promise.all([getPayments(), getJobsWithBudget()])
      if (seq === loadSeq.current) show(all, allJobs, true)
    } catch (e) {
      console.error(e)
      if (seq !== loadSeq.current) return
      if (loaded.current.full) showToast('โหลดรายการล่าสุดไม่สำเร็จ กรุณารีเฟรชหน้า', 'error')
      else setFailed(true)
    } finally {
      if (seq === loadSeq.current) setLoading(false)
    }
  }

  const jobsMap = useMemo(() => new Map(jobs.map((j) => [j.id, j])), [jobs])
  // ต้นทุนต่องาน = ค่าจ้าง + ค่าใช้จ่ายที่เบิก (ทุกสถานะ ไม่นับปฏิเสธ) + ต้นทุนอื่น — ไม่ขึ้นกับแท็บที่เปิดอยู่
  const costByJob = useMemo(() => {
    if (!full || !otherCosts) return null
    const out = new Map(otherCosts)
    for (const p of payments) {
      if (!p.jobId || p.status === 'rejected') continue
      out.set(p.jobId, round2((out.get(p.jobId) ?? 0) + p.amount + (p.expenseAmount ?? 0)))
    }
    return out
  }, [full, otherCosts, payments])
  // ทีมงานต่องาน แยกตามตำแหน่ง — นับหัวคน (เบิกหลายใบ = 1 คน) ทุกสถานะ ไม่นับปฏิเสธ
  const crewByJob = useMemo(() => {
    const out = new Map<string, { people: Set<string>; positions: Map<string, Set<string>> }>()
    if (!full) return out
    for (const p of payments) {
      if (!p.jobId || p.status === 'rejected') continue
      const crew = out.get(p.jobId) ?? { people: new Set<string>(), positions: new Map<string, Set<string>>() }
      const position = p.position?.trim() || 'ไม่ระบุตำแหน่ง'
      crew.people.add(p.freelancerId)
      crew.positions.set(position, (crew.positions.get(position) ?? new Set<string>()).add(p.freelancerId))
      out.set(p.jobId, crew)
    }
    return out
  }, [full, payments])
  const freelancersMap = useMemo(() => new Map(freelancers.map((f) => [f.id, f])), [freelancers])

  // วันทั้งหมดของงานที่เลือกใน create form
  const newJobDates = useMemo(() => {
    const job = jobsMap.get(newJobId)
    if (!job) return []
    return jobDays(job)
  }, [newJobId, jobsMap])

  // วันทั้งหมดของงานที่เลือกใน edit form
  const editJobDates = useMemo(() => {
    const job = jobsMap.get(editJobId)
    if (!job) return []
    return jobDays(job)
  }, [editJobId, jobsMap])
  const newQueues = newQueuesOverride ?? String(Math.max(1, newJobDates.length === 1 ? 1 : newWorkDates.length))
  const editQueues = editQueuesOverride ?? String(Math.max(1, editJobDates.length === 1 ? 1 : editWorkDates.length))

  const getJobTitle = (p: Payment) =>
    (p.jobId ? jobsMap.get(p.jobId)?.title : undefined) ?? p.workDescription ?? ''

  // ดึงข้อมูล freelancer จาก relation — fallback ไปยัง denormalized field เผื่อ backward compat
  const getFreelancerName = (p: Payment) =>
    freelancersMap.get(p.freelancerId)?.name ?? p.freelancerName ?? '-'
  const getBankName = (p: Payment) =>
    freelancersMap.get(p.freelancerId)?.bankName ?? p.bankName ?? '-'
  const getBankAccount = (p: Payment) =>
    freelancersMap.get(p.freelancerId)?.bankAccount ?? p.bankAccount ?? '-'

  const loadCosts = async () => {
    setCostFailed(false)
    try {
      const [expenses, plans] = await Promise.all([getExpenses(), getEquipmentPlans()])
      setOtherCosts(nonLaborCostByJob(expenses, plans))
    } catch (e) {
      console.error(e)
      setCostFailed(true)
    }
  }

  useEffect(() => { load(); loadCosts() }, [])

  const openAction = (payment: Payment, type: 'approve' | 'paid' | 'reject' | 'unapprove' | 'unpay') => {
    setSelectedPayment(payment)
    setAdminNotes('')
    setEditAmount(String(payment.amount))
    setActionType(type)
  }

  const handleAction = async (approval?: { changes: ApproveChanges; notes: string }) => {
    if (!selectedPayment || !actionType) return
    const finalAmount = parseFloat(editAmount)
    if (isNaN(finalAmount) || finalAmount <= 0) return
    setSaving(true)
    try {
      if (actionType === 'approve') {
        await approvePayment(selectedPayment.id, approval?.notes, approval?.changes)
      } else if (actionType === 'paid') {
        // อัปเดต amount ใน payments doc ก่อน ถ้า admin แก้ไข
        if (finalAmount !== selectedPayment.amount) {
          await updatePayment(selectedPayment.id, { amount: finalAmount })
        }
        await markPaymentPaid(selectedPayment.id, selectedPayment.freelancerId, finalAmount, adminNotes)
        // auto-create expense (ค่าจ้างทีมงาน) — fire-and-forget, ไม่ block flow
        syncExpenseFromPayment({
          ...selectedPayment,
          amount: finalAmount,
          adminNotes: adminNotes || selectedPayment.adminNotes,
          status: 'paid',
          taxDecimals: PAYMENT_TAX_DECIMALS, // ตรงกับที่ markPaymentPaid ประทับ
          paidAt: new Date().toISOString(),
        }).catch((err) => console.error('syncExpenseFromPayment failed:', err))
      } else if (actionType === 'unapprove') {
        await updatePayment(selectedPayment.id, { status: 'pending', approvedAt: deleteField() as unknown as string })
      } else if (actionType === 'unpay') {
        // ย้อนการยืนยันโอน: paid → approved (หักคืน totalEarned + ถอดสลิป) แล้วลบ Expense ที่ sync ไว้
        await revertPaymentPaid(selectedPayment.id, selectedPayment.freelancerId, selectedPayment.amount)
        removeExpenseForPayment(selectedPayment.id).catch((err) => console.error('removeExpenseForPayment failed:', err))
      } else {
        await rejectPayment(selectedPayment.id, adminNotes)
      }
      setSelectedPayment(null)
      setActionType(null)
      const label = actionType === 'approve' ? 'อนุมัติแล้ว' : actionType === 'paid' ? 'บันทึกการโอนแล้ว' : actionType === 'unapprove' ? 'ยกเลิกอนุมัติแล้ว' : actionType === 'unpay' ? 'ยกเลิกการโอนแล้ว' : 'ปฏิเสธแล้ว'
      const toastType = actionType === 'reject' ? 'error' : actionType === 'unapprove' || actionType === 'unpay' ? 'warning' : 'success'
      if (actionType === 'paid') setShowCelebration(true)
      else showToast(label, toastType)
      load(true)
    } catch (err) {
      console.error(err)
      showToast('บันทึกไม่สำเร็จ กรุณาตรวจรายการแล้วลองใหม่', 'error')
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async (payment: Payment) => {
    try {
      if (await deletePayment(payment.id) === 'not_pending') {
        showToast('ลบได้เฉพาะรายการที่รออนุมัติ — สถานะเปลี่ยนไปแล้ว', 'error')
        load(true)
        return
      }
      const rest = loaded.current.payments.filter((p) => p.id !== payment.id)
      loaded.current = { ...loaded.current, payments: rest }
      setPayments(rest)
      showToast('ลบรายการแล้ว')
      load(true)
    } catch (err) {
      console.error(err)
      showToast('ลบไม่สำเร็จ กรุณาลองใหม่', 'error')
      return
    }
    // เผื่อรายจ่ายที่ค้างจากการยกเลิกการโอน (ลบแบบ fire-and-forget) — ปกติไม่มี
    removeExpenseForPayment(payment.id).catch((err) => console.error('removeExpenseForPayment failed:', err))
  }

  const openEdit = (payment: Payment) => {
    setEditPayment(payment)
    setEditJobId(payment.jobId ?? '')
    setEditPosition(payment.position ?? '')
    setEditWorkDates(payment.workDates ?? [])
    // ข้อมูลเก่าไม่มีคิว → ตั้งจากวันที่ทำงาน (ถ้าหารลงตัว) ไม่งั้น 1 คิว × ยอดเดิม — ยอดรวมเท่าเดิมเสมอ
    const { queues, rate } = paymentQueues(payment)
    setEditQueuesOverride(String(queues))
    setEditRate(String(rate))
    setEditNotes(payment.notes ?? '')
    const hasExpense = !!(payment.expenseAmount && payment.expenseAmount > 0)
    setEditShowExpense(hasExpense)
    setEditExpenseAmount(hasExpense ? String(payment.expenseAmount) : '')
    setEditExpenseFile(null)
    setEditExpensePreview(null)
    setEditExpenseExistingPath(payment.expenseSlipPath ?? '')
    setEditError('')
    setEditOpen(true)
  }

  const handleEdit = async () => {
    if (!editPayment) return
    const { queues, rate, amount } = queueTotal(editQueues, editRate)
    if (!(queues > 0)) return setEditError('กรุณากรอกจำนวนคิว')
    if (!(rate > 0)) return setEditError('กรุณากรอกราคาต่อคิว')
    if (editShowExpense) {
      const expAmt = parseFloat(editExpenseAmount)
      if (!expAmt || expAmt <= 0) return setEditError('กรุณากรอกจำนวนค่าใช้จ่าย')
    }
    setEditSaving(true)
    setEditError('')
    try {
      let expenseSlipPath: string | undefined = editExpenseExistingPath || undefined
      if (editShowExpense && editExpenseFile) {
        expenseSlipPath = await uploadExpenseSlip(editPayment.freelancerId, editExpenseFile)
      }

      // สร้าง update object — กรอง undefined ออก
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const data: Record<string, any> = {
        jobId: editJobId || editPayment.jobId,
        position: editPosition || deleteField(),
        workDates: editWorkDates.length > 0 ? editWorkDates : deleteField(),
        amount,
        queueCount: queues,
        ratePerQueue: rate,
        notes: editNotes.trim() || deleteField(),
      }
      if (editShowExpense) {
        data.expenseAmount = parseFloat(editExpenseAmount)
        data.expenseSlipPath = expenseSlipPath ?? deleteField()
      } else {
        data.expenseAmount = deleteField()
        data.expenseSlipPath = deleteField()
      }

      await updatePayment(editPayment.id, data as Partial<Payment>)
      setEditOpen(false)
      showToast('แก้ไขการเบิกจ่ายแล้ว')
      load(true)
    } catch {
      setEditError('เกิดข้อผิดพลาด กรุณาลองใหม่')
    } finally {
      setEditSaving(false)
    }
  }

  const resetCreateForm = () => {
    setNewFreelancerId('')
    setNewJobId('')
    setNewPosition('')
    setNewWorkDates([])
    setNewQueuesOverride(null)
    setNewRate('')
    setNewNotes('')
    setNewStatus('pending')
    setNewShowExpense(false)
    setNewExpenseAmount('')
    setNewExpenseFile(null)
    setNewExpensePreview(null)
    setCreateError('')
  }

  const handleNewExpenseFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    setNewExpenseFile(file)
    setNewExpensePreview(URL.createObjectURL(file))
  }

  const handleCreate = async () => {
    const { queues, rate, amount } = queueTotal(newQueues, newRate)
    if (!newFreelancerId) return setCreateError('กรุณาเลือก Freelancer')
    if (!newJobId) return setCreateError('กรุณาเลือกงาน')
    if (!(queues > 0)) return setCreateError('กรุณากรอกจำนวนคิว')
    if (!(rate > 0)) return setCreateError('กรุณากรอกราคาต่อคิว')
    const expAmt = newShowExpense ? parseFloat(newExpenseAmount) : undefined
    if (newShowExpense && (!expAmt || expAmt <= 0)) return setCreateError('กรุณากรอกจำนวนค่าใช้จ่าย')
    if (newShowExpense && !newExpenseFile) return setCreateError('กรุณาแนบรูปสลิปค่าใช้จ่าย')
    setCreating(true)
    setCreateError('')
    try {
      let expenseSlipPath: string | undefined
      if (newShowExpense && newExpenseFile) {
        expenseSlipPath = await uploadExpenseSlip(newFreelancerId, newExpenseFile)
      }
      const freelancer = freelancersMap.get(newFreelancerId)
      const workDates = newJobDates.length === 1 ? newJobDates : newWorkDates.length > 0 ? newWorkDates : undefined
      const paymentId = await createPayment(
        Object.fromEntries(Object.entries({
          freelancerId: newFreelancerId,
          jobId: newJobId,
          amount,
          queueCount: queues,
          ratePerQueue: rate,
          status: 'pending' as const,
          position: newPosition || undefined,
          workDates,
          expenseAmount: expAmt,
          expenseSlipPath,
          notes: newNotes || undefined,
        }).filter(([, v]) => v !== undefined)) as Omit<Payment, 'id' | 'requestedAt'>,
        freelancer?.email,
      )
      if (newStatus === 'approved' || newStatus === 'paid') {
        await approvePayment(paymentId)
      }
      if (newStatus === 'paid') {
        await markPaymentPaid(paymentId, newFreelancerId, amount)
        // auto-create expense entry
        syncExpenseFromPayment({
          id: paymentId,
          freelancerId: newFreelancerId,
          jobId: newJobId,
          amount,
          status: 'paid',
          requestedAt: new Date().toISOString(),
          paidAt: new Date().toISOString(),
          position: newPosition || undefined,
          workDates,
          expenseAmount: expAmt,
          taxDecimals: PAYMENT_TAX_DECIMALS,
        } as Payment).catch((err) => console.error('syncExpenseFromPayment failed:', err))
      }
      setCreateOpen(false)
      resetCreateForm()
      showToast('สร้างการเบิกจ่ายแล้ว')
      load(true)
    } catch {
      setCreateError('เกิดข้อผิดพลาด กรุณาลองใหม่')
    } finally {
      setCreating(false)
    }
  }

  const q = search.trim().toLowerCase()
  const matched = payments.filter((p) => getFreelancerName(p).toLowerCase().includes(q) || getJobTitle(p).toLowerCase().includes(q))
  const byStatus = (status: PaymentStatus | 'all') => (status === 'all' ? matched : matched.filter((p) => p.status === status))
  const filtered = byStatus(filterStatus)
  // แท็บที่ข้อมูลยังมาไม่ครบ — ห้ามโชว์จำนวนหรือ "ไม่มีรายการ"
  const ready = (status: PaymentStatus | 'all') => full || (partial && (status === 'pending' || status === 'approved'))

  const actionTitle = actionType === 'approve' ? 'อนุมัติการเบิกจ่าย' : actionType === 'paid' ? 'ยืนยันการโอนเงิน' : actionType === 'unapprove' ? 'ยกเลิกอนุมัติ' : actionType === 'unpay' ? 'ยกเลิกการโอนเงิน' : 'ปฏิเสธการเบิกจ่าย'

  // Group by jobId — งานคนละ doc ต้องแยกกลุ่มเสมอ แม้ชื่องานจะซ้ำกัน
  // (payment เก่าที่ไม่มี jobId ค่อย fallback ไปจัดกลุ่มตามชื่อ)
  const grouped = filtered.reduce<Record<string, Payment[]>>((acc, p) => {
    const key = p.jobId ? `job:${p.jobId}` : `title:${getJobTitle(p) || 'ไม่ระบุงาน'}`
    if (!acc[key]) acc[key] = []
    acc[key].push(p)
    return acc
  }, {})

  const canSeeExpenses = role != null && canAccessPath(role, '/admin/accounting/expenses')
  const menuItems = (p: Payment): ActionMenuItem[] => {
    if (p.status === 'pending') return [
      { label: 'แก้ไข', icon: PencilSquareIcon, onClick: () => openEdit(p) },
      { label: 'ปฏิเสธ', icon: XCircleIcon, danger: true, onClick: () => openAction(p, 'reject') },
      { label: 'ลบ', icon: TrashIcon, danger: true, onClick: () => { setDeleteTarget(p); setDeleteOpen(true) } },
    ]
    if (p.status === 'approved') return [{ label: 'ยกเลิกอนุมัติ', icon: ArrowUturnLeftIcon, onClick: () => openAction(p, 'unapprove') }]
    if (p.status === 'paid') return [
      ...(canSeeExpenses ? [{ label: 'ดูรายจ่ายในบัญชี', icon: CreditCardIcon, href: `/admin/accounting/expenses?paymentId=${p.id}` }] : []),
      { label: 'ยกเลิกการโอน', icon: ArrowUturnLeftIcon, danger: true, onClick: () => openAction(p, 'unpay') },
    ]
    return []
  }

  const avatarOf = (p: Payment, className: string) => {
    const f = freelancersMap.get(p.freelancerId)
    return f ? <FreelancerAvatar freelancer={f} className={className} /> : null
  }

  /** แถวเดียวใช้ทั้งแบบตามงานและแบบรายการ — จอเล็กซ้อนลง ไม่เลื่อนแนวนอน · จอกว้าง (2xl) แยกวันเป็นคอลัมน์ แถวเตี้ยลง ไม่เหลือที่ว่างกลางแถว */
  const renderRow = (p: Payment, showJob: boolean) => {
    const tax = paymentTax(p).tax
    const worked = p.workDates?.length ? `ทำงาน ${workDatesLabel(p.workDates)}` : ''
    return (
      <li key={p.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-2 py-4 lg:grid-cols-[minmax(0,1fr)_150px_170px_132px] lg:items-start 2xl:grid-cols-[minmax(0,1.9fr)_minmax(0,1fr)_minmax(0,1.1fr)_200px_132px] 2xl:py-3">
        <div className="flex min-w-0 gap-3">
          {avatarOf(p, 'h-11 w-11 rounded-full text-base')}
          <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <p className="text-lg font-semibold leading-6 text-gray-900">{getFreelancerName(p)}</p>
            {filterStatus === 'all' && <PaymentStatusDot status={p.status} />}
          </div>
          {showJob && <p className="mt-0.5 line-clamp-2 text-sm text-gray-700">{getJobTitle(p) || 'ไม่ระบุงาน'}</p>}
          <p className="mt-0.5 text-sm text-gray-500">
            {p.position}
            {worked && <span className="2xl:hidden">{p.position && ' · '}{worked}</span>}
          </p>
          <p className="mt-0.5 text-xs text-gray-500 2xl:hidden">ขอเบิก {dayLabel(p.requestedAt)}</p>
          {p.notes && <p className="mt-1 text-sm text-gray-600">หมายเหตุ: {p.notes}</p>}
          </div>
        </div>

        <div className="hidden min-w-0 text-sm 2xl:block">
          <p className="leading-6 text-gray-700">{worked || 'ไม่ระบุวันทำงาน'}</p>
          <p className="mt-0.5 text-xs leading-5 text-gray-500">ขอเบิก {dayLabel(p.requestedAt)}</p>
        </div>

        <div className="order-3 col-span-2 min-w-0 text-sm text-gray-600 lg:order-none lg:col-span-1">
          <span className="lg:block">{getBankName(p)}</span>{' '}
          <span className="tabular-nums text-gray-900 lg:block">{getBankAccount(p)}</span>
        </div>

        {/* ยอดที่ต้องโอนจริงเป็นตัวใหญ่ ที่มาเป็นตัวเล็ก */}
        <div className="text-right">
          <p className="text-xl font-bold leading-6 tabular-nums text-gray-900">{formatCurrency(paymentPayout(p))}</p>
          <p className="text-xs tabular-nums text-gray-500">
            <span className="block 2xl:inline">{queueLabel(p) || `ค่าจ้าง ${formatCurrency(p.amount)}`}</span>
            <span className="hidden 2xl:inline"> · </span>
            <span className="block 2xl:inline">หักภาษี {formatCurrency(tax)}</span>
          </p>
          {!!p.expenseAmount && <p className="text-xs tabular-nums text-gray-500">ค่าใช้จ่าย +{formatCurrency(p.expenseAmount)}</p>}
          <SlipButton payment={p} onOpen={setSlipUrl} onError={() => showToast('เปิดสลิปไม่ได้', 'error')} />
        </div>

        <div className="order-4 col-span-2 flex items-center justify-between gap-1 lg:order-none lg:col-span-1 lg:justify-end">
          {p.status === 'pending' ? (
            <button onClick={() => openAction(p, 'approve')} className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg bg-brand px-3 text-sm font-medium text-white transition-colors hover:bg-brand-dark">
              <CheckCircleIcon className="h-4 w-4" /> อนุมัติ
            </button>
          ) : <span />}
          <ActionMenu label={`คำสั่งเพิ่มเติมของ ${getFreelancerName(p)}`} items={menuItems(p)} />
        </div>
      </li>
    )
  }

  return (
    <div className="space-y-6">
      {/* Toast */}
      <div className={`fixed bottom-6 left-1/2 -translate-x-1/2 z-[300] transition-all duration-300 ${toast ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-2 pointer-events-none'}`}>
        <div className={`text-white text-sm font-medium px-5 py-2.5 rounded-full shadow-lg ${lastToast.current?.type === 'success' ? 'bg-green-500' : lastToast.current?.type === 'warning' ? 'bg-yellow-500' : 'bg-red-500'}`}>
          {lastToast.current?.type === 'success' ? '✓' : lastToast.current?.type === 'warning' ? '↩' : '✕'} {lastToast.current?.msg}
        </div>
      </div>
      {/* ติดบนจอตอนเลื่อน — กดสร้างรายการได้จากทุกจุดของหน้า (มือถืออยู่ใต้แถบโลโก้ h-14) */}
      <div className="sticky top-14 z-20 -mx-4 -mt-3 mb-3 flex items-center justify-between gap-4 bg-white px-4 py-3 sm:-mx-6 sm:px-6 lg:top-0 lg:-mx-8 lg:px-8">
        <h1 className="text-3xl font-bold text-gray-900 sm:text-4xl">การเบิกจ่าย</h1>
        <button
          onClick={() => { resetCreateForm(); setCreateOpen(true) }}
          className="flex shrink-0 items-center gap-1.5 rounded-xl border border-gray-900 bg-white px-4 py-2.5 text-sm font-semibold text-gray-900 transition-colors hover:bg-gray-900 hover:text-white"
        >
          <PlusIcon className="h-4 w-4" /> สร้างรายการ
        </button>
      </div>

      <CountTabs
        label="สถานะการเบิกจ่าย"
        value={filterStatus}
        onChange={setFilterStatus}
        tabs={STATUS_TABS.map((t) => {
          const list = byStatus(t.value)
          if (!ready(t.value)) return t
          return { ...t, count: list.length, detail: t.value === 'all' ? 'ทุกสถานะ' : formatCurrency(sumPayout(list)) }
        })}
      />

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:w-auto sm:flex-1">
          <MagnifyingGlassIcon className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="ค้นหาการเบิกจ่าย"
            placeholder="ค้นหาชื่อทีมงานหรืองาน"
            className="field pl-9 pr-3"
          />
        </div>
        <FormListbox
          value={viewMode}
          onChange={(v) => setViewMode(v as ViewMode)}
          options={[{ value: 'grouped', label: 'จัดกลุ่มตามงาน' }, { value: 'list', label: 'เรียงเป็นรายการ' }]}
          buttonClassName="w-44"
        />
      </div>

      {!loading && filterStatus === 'approved' && filtered.length > 0 && (
        <Link href="/admin/payout" className="flex items-center justify-between gap-3 rounded-xl bg-brand px-5 py-3.5 font-semibold text-white transition-colors hover:bg-brand-dark">
          <span>โอนเงินและแนบสลิปที่หน้าเตรียมจ่ายเงิน</span><ChevronRightIcon className="h-4 w-4 shrink-0" />
        </Link>
      )}

      {costFailed && viewMode === 'grouped' && (
        <p className="text-sm text-gray-500">
          โหลดต้นทุนของงานไม่สำเร็จ <button type="button" onClick={loadCosts} className="font-semibold text-gray-900 underline">ลองใหม่</button>
        </p>
      )}

      {/* Content */}
      {failed && !ready(filterStatus) ? (
        <LoadFailed onRetry={() => load()} />
      ) : loading || !ready(filterStatus) ? (
        <div className="space-y-6 border-t-2 border-gray-900 pt-5">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="space-y-2"><Skeleton className="h-4 w-1/2 rounded-md" /><Skeleton className="h-3 w-1/3 rounded-md" /></div>
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <p className="border-t-2 border-gray-900 py-16 text-center text-gray-500">
          {q ? 'ไม่พบรายการที่ค้นหา' : filterStatus === 'pending' ? 'ไม่มีรายการรออนุมัติ' : 'ไม่มีรายการในสถานะนี้'}
        </p>
      ) : viewMode === 'list' ? (
        <ul className="divide-y divide-gray-200 border-t-2 border-gray-900">
          {filtered.map((p) => renderRow(p, true))}
        </ul>
      ) : (
        <div className="space-y-10">
          {Object.entries(grouped)
            .sort(([, a], [, b]) => {
              // เรียงกลุ่มตามวันของงาน (ใหม่ → เก่า); งานที่ไม่ระบุวันไว้ท้ายสุด
              const da = (a[0]?.jobId ? jobsMap.get(a[0].jobId)?.date : '') ?? ''
              const db = (b[0]?.jobId ? jobsMap.get(b[0].jobId)?.date : '') ?? ''
              if (db !== da) return db.localeCompare(da)
              return getJobTitle(a[0]).localeCompare(getJobTitle(b[0]))
            })
            .map(([groupKey, items]) => {
              const job = items[0].jobId ? jobsMap.get(items[0].jobId) : undefined
              const budget = job?.budget ?? 0
              const cost = job ? costByJob?.get(job.id) ?? 0 : 0
              const remaining = round2(budget - cost)
              const crew = job && crewByJob.get(job.id)
              return (
                <section key={groupKey} className="grid border-t-2 border-gray-900 xl:grid-cols-[17rem_minmax(0,1fr)] 2xl:grid-cols-[19rem_minmax(0,1fr)] xl:gap-x-8">
                  {/* งานอยู่ซ้าย คนที่เบิกอยู่ขวา — เลื่อนรายการยาวแล้วหัวงานยังเห็น */}
                  <div className="flex gap-4 py-4 xl:sticky xl:top-16 xl:self-start">
                    {job && <div className="w-20 shrink-0"><JobDateBlock job={job} month /></div>}
                    <div className="min-w-0 flex-1">
                      <h2 className="font-bold leading-snug text-gray-900">{getJobTitle(items[0]) || 'ไม่ระบุงาน'}</h2>
                      <p className="mt-1 text-sm text-gray-600">
                        {items.length} รายการ{filterStatus !== 'all' && <> · ยอดโอน <span className="font-semibold tabular-nums text-gray-900">{formatCurrency(sumPayout(items))}</span></>}
                      </p>
                      {job && costByJob && (
                        <dl className="mt-2 grid max-w-60 grid-cols-[auto_1fr] gap-x-4 gap-y-0.5 text-sm tabular-nums text-gray-500">
                          <dt>ราคาขาย</dt><dd className="text-right">{budget > 0 ? formatCurrency(budget) : 'ยังไม่ระบุ'}</dd>
                          <dt>ต้นทุน</dt><dd className="text-right">{formatCurrency(cost)}</dd>
                          {budget > 0 && <>
                            <dt>คงเหลือ</dt><dd className={`text-right font-semibold ${remaining < 0 ? 'text-red-600' : 'text-gray-900'}`}>{formatCurrency(remaining)}</dd>
                            {/* % ของราคาขาย (margin) ไม่ใช่ % ของต้นทุน */}
                            <dt>{remaining < 0 ? 'ขาดทุน' : 'กำไร'}</dt><dd className={`text-right font-semibold ${remaining < 0 ? 'text-red-600' : 'text-gray-900'}`}>{(Math.abs(remaining) / budget * 100).toLocaleString('th-TH', { maximumFractionDigits: 1 })}%</dd>
                          </>}
                        </dl>
                      )}
                      {crew && (
                        <dl className="mt-3 grid max-w-60 grid-cols-[1fr_auto] gap-x-4 gap-y-0.5 border-t border-gray-200 pt-3 text-sm tabular-nums text-gray-500">
                          <dt className="font-semibold text-gray-900">ทีมงาน</dt><dd className="text-right font-semibold text-gray-900">{crew.people.size} คน</dd>
                          {[...crew.positions]
                            .sort(([a, x], [b, y]) => y.size - x.size || a.localeCompare(b, 'th'))
                            .map(([position, people]) => (
                              <Fragment key={position}><dt>{position}</dt><dd className="text-right">{people.size} คน</dd></Fragment>
                            ))}
                        </dl>
                      )}
                    </div>
                  </div>
                  <ul className="divide-y divide-gray-200 border-t border-gray-200 xl:border-t-0">{items.map((p) => renderRow(p, false))}</ul>
                </section>
              )
            })}
        </div>
      )}

      <ConfirmDialog
        isOpen={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        onConfirm={() => { if (deleteTarget) handleDelete(deleteTarget) }}
        title="ลบการเบิกนี้?"
        message={deleteTarget ? `${getFreelancerName(deleteTarget)} · ${getJobTitle(deleteTarget) || 'ไม่ระบุงาน'} · ยอดโอน ${formatCurrency(paymentPayout(deleteTarget))} — ลบแล้วกู้คืนไม่ได้ และทีมงานจะไม่เห็นรายการนี้ในประวัติ` : ''}
        confirmLabel="ลบ"
        danger
      />

      {/* Action Modal */}
      <Modal
        isOpen={!!selectedPayment && !!actionType}
        onClose={() => { setSelectedPayment(null); setActionType(null) }}
        title={actionTitle}
        size={actionType === 'approve' ? 'md' : 'sm'}
      >
        {selectedPayment && (
          <div className="space-y-4">
            <div className="card p-4 space-y-2 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-gray-500">ทีมงาน</span>
                <span className="flex items-center gap-2 font-medium">{avatarOf(selectedPayment, 'h-8 w-8 rounded-full text-sm')}{getFreelancerName(selectedPayment)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-500">รายละเอียด</span>
                <span className="font-medium text-right max-w-[60%]">{getJobTitle(selectedPayment)}</span>
              </div>
              {selectedPayment.position && (
                <div className="flex justify-between">
                  <span className="text-gray-500">ตำแหน่ง</span>
                  <span className="text-gray-900">{selectedPayment.position}</span>
                </div>
              )}
              {actionType !== 'approve' && selectedPayment.workDates && selectedPayment.workDates.length > 0 && (
                <div className="flex justify-between gap-4">
                  <span className="text-gray-500 shrink-0">วันที่ทำงาน</span>
                  <span className="font-medium text-right">
                    {workDatesLabel(selectedPayment.workDates)}
                  </span>
                </div>
              )}
              {selectedPayment.notes && (
                <div className="flex justify-between gap-2">
                  <span className="text-gray-500 shrink-0">หมายเหตุ</span>
                  <span className="text-gray-700 text-right">{selectedPayment.notes}</span>
                </div>
              )}
              {selectedPayment.expenseAmount && (
                <div className="flex justify-between items-center">
                  <span className="text-gray-500">ค่าใช้จ่ายเพิ่มเติม <span className="text-xs text-gray-400">(ไม่หัก 3%)</span></span>
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-orange-600">{formatCurrency(selectedPayment.expenseAmount)}</span>
                    <SlipButton payment={selectedPayment} onOpen={setSlipUrl} onError={() => showToast('เปิดสลิปไม่ได้', 'error')} />
                  </div>
                </div>
              )}
              {actionType === 'paid' && (
                <div className="flex justify-between">
                  <span className="text-gray-500">บัญชี</span>
                  <span className="font-medium text-xs">{getBankName(selectedPayment)} {getBankAccount(selectedPayment)}</span>
                </div>
              )}
            </div>
            {actionType === 'approve' && (
              <ApprovePaymentForm
                key={selectedPayment.id}
                payment={selectedPayment}
                job={selectedPayment.jobId ? jobsMap.get(selectedPayment.jobId) : undefined}
                saving={saving}
                onCancel={() => { setSelectedPayment(null); setActionType(null) }}
                onApprove={(changes, notes) => handleAction({ changes, notes })}
              />
            )}
            {actionType !== 'approve' && <>
            {queueLabel(selectedPayment) && <p className="text-xs text-gray-500">ที่ขอเบิก: {queueLabel(selectedPayment)} = {formatCurrency(selectedPayment.queueCount! * selectedPayment.ratePerQueue!)}</p>}
            {/* Amount editor */}
            {actionType === 'paid' && (() => {
              const amt = parseFloat(editAmount) || 0
              const { tax, net } = calcTax(amt, paymentTaxDecimals({ status: 'approved' }))
              const isEdited = amt !== selectedPayment.amount
              return (
                <div className={`rounded-2xl p-5 text-white transition-colors bg-ink ${isEdited ? 'ring-2 ring-orange-400 ring-offset-2' : ''}`}>
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="text-sm text-white/70">จำนวนเงิน</span>
                      {isEdited && (
                        <>
                          <span className="text-xs text-white/50 line-through">{formatCurrency(selectedPayment.amount)}</span>
                          <button type="button" onClick={() => setEditAmount(String(selectedPayment.amount))} className="text-xs text-orange-300 underline hover:text-orange-200">รีเซ็ต</button>
                        </>
                      )}
                    </div>
                    <div className="flex items-center gap-1">
                      <span className="text-xl text-white/60">฿</span>
                      <input
                        type="number"
                        value={editAmount}
                        onChange={(e) => setEditAmount(e.target.value)}
                        min="1"
                        inputMode="numeric"
                        className="w-36 text-right text-3xl font-bold tabular-nums text-white bg-transparent border-b border-white/30 focus:border-white focus:outline-none transition-colors [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                      />
                    </div>
                  </div>
                  <div className="flex justify-between mt-4 pt-3 border-t border-white/15 text-sm text-white/70">
                    <span>ภาษี 3% −{formatCurrency(tax)}</span>
                    <span className={"font-semibold tabular-nums text-white"}>
                      โอนรวม {formatCurrency(net + (selectedPayment.expenseAmount ?? 0))}
                    </span>
                  </div>
                </div>
              )
            })()}

            {actionType === 'reject' && (
              <div className="flex items-baseline justify-between rounded-2xl bg-gray-50 px-4 py-3">
                <span className="text-sm text-gray-500">ยอดที่ขอเบิก</span>
                <span className="text-xl font-bold tabular-nums text-ink">{formatCurrency(selectedPayment.amount)}</span>
              </div>
            )}

            {actionType === 'unapprove' && (
              <p className="text-sm text-yellow-700 bg-yellow-50 border border-yellow-200 rounded-xl px-4 py-3">
                รายการนี้จะกลับสู่สถานะ <span className="font-semibold">รอดำเนินการ</span> เหมือนตอนที่ freelancer ขอเบิกเข้ามา
              </p>
            )}

            {actionType === 'unpay' && (
              <div className="text-sm text-yellow-700 bg-yellow-50 border border-yellow-200 rounded-xl px-4 py-3 space-y-1">
                <p>รายการนี้จะกลับสู่สถานะ <span className="font-semibold">อนุมัติแล้ว</span> และระบบจะย้อนให้อัตโนมัติ:</p>
                <ul className="list-disc list-inside text-xs space-y-0.5">
                  <li>หักยอดสะสม (totalEarned) ของ freelancer คืน {formatCurrency(selectedPayment.amount)}</li>
                  <li>ถอดสลิปการโอนที่แนบไว้ (ถ้ามี)</li>
                  <li>ลบรายจ่าย (Expense) ที่ระบบบัญชีสร้างอัตโนมัติ</li>
                </ul>
                <p className="text-xs">จากนั้นรายการจะกลับไปรอโอนที่หน้า Payout — ยืนยันโอนใหม่พร้อมแนบสลิปได้เลย</p>
              </div>
            )}

            {actionType !== 'unapprove' && actionType !== 'unpay' && <div>
              <label className="field-label">หมายเหตุ Admin</label>
              <textarea
                value={adminNotes}
                onChange={(e) => setAdminNotes(e.target.value)}
                rows={2}
                className="field"
                placeholder="หมายเหตุเพิ่มเติม (ถ้ามี)"
              />
            </div>}
            <div className="form-actions">
              <button
                onClick={() => { setSelectedPayment(null); setActionType(null) }}
                className="btn btn-quiet"
              >
                ยกเลิก
              </button>
              <button
                onClick={() => handleAction()}
                disabled={saving}
                className={`btn text-white ${
                  actionType === 'reject' ? 'bg-red-500 hover:bg-red-600' : actionType === 'unapprove' || actionType === 'unpay' ? 'bg-yellow-500 hover:bg-yellow-600' : 'bg-brand hover:bg-brand-dark'
                }`}
              >
                {saving && <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />}
                {actionType === 'paid' ? 'ยืนยันโอนเงิน' : actionType === 'unapprove' || actionType === 'unpay' ? 'ยืนยัน' : 'ปฏิเสธ'}
              </button>
            </div>
            </>}
          </div>
        )}
      </Modal>

      {/* Create Payment Modal */}
      <Modal
        isOpen={createOpen}
        onClose={() => { setCreateOpen(false); resetCreateForm() }}
        title="สร้างการเบิกจ่าย"
        size="md"
      >
        <div className="space-y-4">
          {/* Freelancer */}
          <div>
            <label className="field-label">Freelancer <span className="req">*</span></label>
            <FreelancerSelect
              freelancers={freelancers}
              value={newFreelancerId}
              onChange={(id) => {
                setNewFreelancerId(id)
                // ค่าตั้งต้นจากโปรไฟล์ freelancer: ราคาต่อคิว + ตำแหน่ง (ถ้ายังมีในรายการตำแหน่ง)
                const f = freelancersMap.get(id)
                setNewRate(f?.ratePerQueue ? String(f.ratePerQueue) : '')
                setNewPosition(f?.position && positions.some((p) => p.name === f.position) ? f.position : '')
              }}
            />
          </div>

          {/* Job */}
          <div>
            <label className="field-label">งาน <span className="req">*</span></label>
            <JobSelect
              value={newJobId}
              onChange={(v) => { setNewJobId(v); setNewWorkDates([]); setNewQueuesOverride(null) }}
              jobs={full ? jobs : []}
              disabled={!full}
              placeholder={full ? 'เลือกงาน…' : failed ? 'โหลดรายชื่องานไม่สำเร็จ' : 'กำลังโหลดงาน…'}
            />
          </div>

          {/* Work dates — แสดงเมื่อเลือกงานแล้ว */}
          {newJobDates.length > 1 && (
            <div>
              <label className="field-label">
                วันที่ทำงาน <span className="text-gray-400 font-normal">(เลือกได้หลายวัน)</span>
              </label>
              <WorkDatePicker days={newJobDates} value={newWorkDates} onChange={setNewWorkDates} />
            </div>
          )}

          {newJobDates.length === 1 && (
            <div className="flex items-center gap-2 text-sm text-gray-600 bg-gray-50 rounded-2xl px-3 py-2.5">
              <CalendarDaysIcon className="w-4 h-4 text-gray-400 shrink-0" />
              <span>{workDatesLabel(newJobDates)}</span>
            </div>
          )}

          {/* Position */}
          <div>
            <label className="field-label">ตำแหน่ง</label>
            <FormListbox
              value={newPosition}
              onChange={setNewPosition}
              options={[{ value: '', label: 'ไม่ระบุ' }, ...positions.map((p) => ({ value: p.name, label: p.name }))]}
            />
          </div>

          {/* จำนวนคิว × ราคาต่อคิว */}
          <QueueAmountInput
            queues={newQueues}
            onQueues={setNewQueuesOverride}
            autoHint={newQueuesOverride === null && newWorkDates.length > 1 ? `คิดจากวันที่เลือก ${newWorkDates.length} วัน — กด + / − ถ้าวันเดียวทำหลายคิว` : undefined}
            rate={newRate}
            onRate={setNewRate}
                        inputCls="field [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
            labelCls="field-label"
          />

          {/* Expense */}
          <div>
            <div className="flex items-center justify-between">
              <label className={`text-sm font-medium ${newShowExpense ? 'text-orange-500' : 'text-gray-700'}`}>
                ค่าใช้จ่ายเพิ่มเติม
                {!newShowExpense && <span className="ml-1 text-xs font-normal text-gray-400">(ไม่หัก 3%)</span>}
              </label>
              <button
                type="button"
                onClick={() => { setNewShowExpense(!newShowExpense); setNewExpenseAmount(''); setNewExpenseFile(null); setNewExpensePreview(null) }}
                className={`w-7 h-7 rounded-full flex items-center justify-center text-base font-bold transition-colors ${
                  newShowExpense ? 'bg-orange-100 text-orange-500 hover:bg-orange-200' : 'bg-gray-100 text-gray-500 hover:bg-gray-200'
                }`}
              >
                {newShowExpense ? '−' : '+'}
              </button>
            </div>
            {newShowExpense && (
              <div className="mt-2 space-y-3 p-3 bg-orange-50 rounded-xl border border-orange-100">
                <div>
                  <label className="field-label">จำนวนค่าใช้จ่าย (บาท)</label>
                  <input
                    type="number"
                    value={newExpenseAmount}
                    onChange={(e) => setNewExpenseAmount(e.target.value)}
                    min="1"
                    inputMode="numeric"
                    placeholder="0"
                    className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-orange-300 focus:border-orange-400 bg-white [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                  />
                </div>
                <div>
                  <label className="field-label">รูปสลิป / หลักฐานค่าใช้จ่าย</label>
                  {newExpensePreview ? (
                    <div className="relative">
                      <img src={newExpensePreview} alt="slip" className="w-full max-h-48 object-contain rounded-xl border border-orange-200 bg-white" />
                      <button
                        type="button"
                        onClick={() => { setNewExpenseFile(null); setNewExpensePreview(null) }}
                        className="absolute top-2 right-2 w-7 h-7 bg-white rounded-full shadow flex items-center justify-center text-gray-500 hover:text-red-500 text-sm font-bold"
                      >
                        ×
                      </button>
                    </div>
                  ) : (
                    <label className="flex flex-col items-center justify-center gap-2 w-full h-28 border-2 border-dashed border-orange-200 rounded-xl cursor-pointer bg-white hover:bg-orange-50 transition-colors">
                      <span className="text-3xl">📎</span>
                      <span className="text-xs text-gray-500">คลิกเพื่อเลือกรูป</span>
                      <input type="file" accept="image/*" className="hidden" onChange={handleNewExpenseFile} />
                    </label>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Notes */}
          <div>
            <label className="field-label">หมายเหตุ</label>
            <textarea
              value={newNotes}
              onChange={(e) => setNewNotes(e.target.value)}
              rows={2}
              placeholder="หมายเหตุเพิ่มเติม (ถ้ามี)"
              className="field py-2 resize-none"
            />
          </div>

          {/* Status */}
          <div>
            <label className="field-label">สร้างเป็นสถานะ</label>
            <div className="flex gap-2">
              {([
                { value: 'pending', label: 'รอดำเนินการ' },
                { value: 'approved', label: 'อนุมัติแล้ว' },
                { value: 'paid', label: 'จ่ายแล้ว' },
              ] as const).map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setNewStatus(opt.value)}
                  className={`flex-1 py-2 text-xs font-medium rounded-xl border transition-colors ${
                    newStatus === opt.value
                      ? 'bg-brand text-white border-brand'
                      : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {createError && <p className="text-xs text-red-500">{createError}</p>}

          <div className="flex gap-3 justify-end pt-1">
            <button
              onClick={() => { setCreateOpen(false); resetCreateForm() }}
              className="btn btn-quiet"
            >
              ยกเลิก
            </button>
            <button
              onClick={handleCreate}
              disabled={creating}
              className="btn btn-primary"
            >
              {creating && <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />}
              สร้างการเบิกจ่าย
            </button>
          </div>
        </div>
      </Modal>

      {/* Edit Payment Modal */}
      <Modal
        isOpen={editOpen}
        onClose={() => setEditOpen(false)}
        title="แก้ไขการเบิกจ่าย"
        size="md"
      >
        {editPayment && (
          <div className="space-y-4">
            {/* Freelancer — readonly */}
            <div className="flex items-center gap-3 bg-gray-50 rounded-2xl px-4 py-3">
              {avatarOf(editPayment, 'h-10 w-10 rounded-full text-base')}
              <div>
                <p className="text-sm font-medium text-gray-900">{getFreelancerName(editPayment)}</p>
                <p className="text-xs text-gray-400">{getBankName(editPayment)} · {getBankAccount(editPayment)}</p>
              </div>
            </div>

            {/* Job */}
            <div>
              <label className="field-label">งาน <span className="req">*</span></label>
              <JobSelect
                value={editJobId}
                onChange={(v) => { setEditJobId(v); setEditWorkDates([]); setEditQueuesOverride(null) }}
                jobs={jobs}
              />
              {!full && !failed && <p className="mt-1 text-xs text-gray-500">กำลังโหลดงานอื่น…</p>}
            </div>

            {/* Work dates */}
            {editJobDates.length > 1 && (
              <div>
                <label className="field-label">
                  วันที่ทำงาน <span className="text-gray-400 font-normal">(เลือกได้หลายวัน)</span>
                </label>
                <WorkDatePicker days={editJobDates} value={editWorkDates} onChange={setEditWorkDates} />
              </div>
            )}
            {editJobDates.length === 1 && (
              <div className="flex items-center gap-2 text-sm text-gray-600 bg-gray-50 rounded-2xl px-3 py-2.5">
                <CalendarDaysIcon className="w-4 h-4 text-gray-400 shrink-0" />
                <span>{workDatesLabel(editJobDates)}</span>
              </div>
            )}

            {/* Position */}
            <div>
              <label className="field-label">ตำแหน่ง</label>
              <FormListbox
                value={editPosition}
                onChange={setEditPosition}
                options={[{ value: '', label: 'ไม่ระบุ' }, ...positions.map((p) => ({ value: p.name, label: p.name }))]}
              />
            </div>

            {/* จำนวนคิว × ราคาต่อคิว */}
            <QueueAmountInput
              queues={editQueues}
              onQueues={setEditQueuesOverride}
              autoHint={editQueuesOverride === null && editWorkDates.length > 1 ? `คิดจากวันที่เลือก ${editWorkDates.length} วัน — กด + / − ถ้าวันเดียวทำหลายคิว` : undefined}
              rate={editRate}
              onRate={setEditRate}
              taxDecimals={editPayment ? paymentTaxDecimals(editPayment) : undefined}
                            inputCls="field [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
              labelCls="field-label"
            />

            {/* Expense */}
            <div>
              <div className="flex items-center justify-between">
                <label className={`text-sm font-medium ${editShowExpense ? 'text-orange-500' : 'text-gray-700'}`}>
                  ค่าใช้จ่ายเพิ่มเติม
                  {!editShowExpense && <span className="ml-1 text-xs font-normal text-gray-400">(ไม่หัก 3%)</span>}
                </label>
                <button
                  type="button"
                  onClick={() => { setEditShowExpense(!editShowExpense); setEditExpenseAmount(''); setEditExpenseFile(null); setEditExpensePreview(null) }}
                  className={`w-7 h-7 rounded-full flex items-center justify-center text-base font-bold transition-colors ${
                    editShowExpense ? 'bg-orange-100 text-orange-500 hover:bg-orange-200' : 'bg-gray-100 text-gray-500 hover:bg-gray-200'
                  }`}
                >
                  {editShowExpense ? '−' : '+'}
                </button>
              </div>
              {editShowExpense && (
                <div className="mt-2 space-y-3 p-3 bg-orange-50 rounded-xl border border-orange-100">
                  <div>
                    <label className="field-label">จำนวนค่าใช้จ่าย (บาท)</label>
                    <input
                      type="number"
                      value={editExpenseAmount}
                      onChange={(e) => setEditExpenseAmount(e.target.value)}
                      min="1"
                      inputMode="numeric"
                      placeholder="0"
                      className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-orange-300 focus:border-orange-400 bg-white [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                    />
                  </div>
                  <div>
                    <label className="field-label">รูปสลิป / หลักฐาน</label>
                    {editExpensePreview ? (
                      <div className="relative">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={editExpensePreview} alt="slip" className="w-full max-h-48 object-contain rounded-xl border border-orange-200 bg-white" />
                        <button
                          type="button"
                          onClick={() => { setEditExpenseFile(null); setEditExpensePreview(null) }}
                          className="absolute top-2 right-2 w-7 h-7 bg-white rounded-full shadow flex items-center justify-center text-gray-500 hover:text-red-500 text-sm font-bold"
                        >×</button>
                      </div>
                    ) : editExpenseExistingPath ? (
                      <div className="flex items-center gap-3 bg-white rounded-xl border border-orange-200 px-3 py-2.5">
                        <ReceiptRefundIcon className="w-4 h-4 text-orange-400 shrink-0" />
                        <span className="text-xs text-gray-600 flex-1">มีสลิปเดิมอยู่แล้ว</span>
                        <label className="text-xs text-brand font-medium cursor-pointer hover:underline">
                          เปลี่ยนรูป
                          <input type="file" accept="image/*" className="hidden" onChange={(e) => {
                            const file = e.target.files?.[0]
                            if (!file) return
                            setEditExpenseFile(file)
                            setEditExpensePreview(URL.createObjectURL(file))
                          }} />
                        </label>
                      </div>
                    ) : (
                      <label className="flex flex-col items-center justify-center gap-2 w-full h-28 border-2 border-dashed border-orange-200 rounded-xl cursor-pointer bg-white hover:bg-orange-50 transition-colors">
                        <span className="text-3xl">📎</span>
                        <span className="text-xs text-gray-500">คลิกเพื่อเลือกรูป</span>
                        <input type="file" accept="image/*" className="hidden" onChange={(e) => {
                          const file = e.target.files?.[0]
                          if (!file) return
                          setEditExpenseFile(file)
                          setEditExpensePreview(URL.createObjectURL(file))
                        }} />
                      </label>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Notes */}
            <div>
              <label className="field-label">หมายเหตุ (จาก Freelancer)</label>
              <textarea
                value={editNotes}
                onChange={(e) => setEditNotes(e.target.value)}
                rows={2}
                placeholder="หมายเหตุเพิ่มเติม (ถ้ามี)"
                className="field py-2 resize-none"
              />
            </div>

            {editError && <p className="text-xs text-red-500">{editError}</p>}

            <div className="flex gap-3 justify-end pt-1">
              <button
                onClick={() => setEditOpen(false)}
                className="btn btn-quiet"
              >
                ยกเลิก
              </button>
              <button
                onClick={handleEdit}
                disabled={editSaving}
                className="btn btn-primary"
              >
                {editSaving && <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />}
                บันทึกการแก้ไข
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Celebration overlay — แสดงเมื่อโอนเงินสำเร็จ */}
      {showCelebration && (
        <CelebrationOverlay onDone={() => { setShowCelebration(false); showToast('บันทึกการโอนแล้ว') }} />
      )}

      {/* Slip image modal */}
      <Modal isOpen={!!slipUrl} onClose={() => setSlipUrl(null)} title="สลิปค่าใช้จ่าย" size="md">
        {slipUrl && (
          <div className="flex flex-col items-center gap-4">
            <SkeletonImage src={slipUrl} alt="สลิปค่าใช้จ่าย" />
            <a
              href={slipUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-xs text-gray-400 hover:text-gray-600 underline"
            >
              เปิดในแท็บใหม่
            </a>
          </div>
        )}
      </Modal>
    </div>
  )
}
