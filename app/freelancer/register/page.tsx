'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { CameraIcon, CheckCircleIcon, PhotoIcon, XMarkIcon } from '@heroicons/react/24/outline'
import { Controller, useForm, useWatch } from 'react-hook-form'
import FormListbox from '@/components/ui/FormListbox'
import BankMark from '@/components/admin/BankMark'
import LiffShell from '@/components/liff/LiffShell'
import { LiffError, LiffLoading, LiffLogin, LiffMessage } from '@/components/liff/LiffScreen'
import { SkeletonImage } from '@/components/ui/Skeleton'
import { initLiff, isLiffLoggedIn, signInFirebaseWithLiff } from '@/lib/line-liff'
import { getFreelancerByLineId, upsertFreelancerByLineId, updateFreelancer, generateFreelancerDocId, getPositions } from '@/lib/firebase-utils'
import type { Position } from '@/lib/types'
import { uploadIdCardImage, getStorageDownloadUrl } from '@/lib/firebase-storage'

type FormData = {
  namePrefix: string
  firstName: string
  lastName: string
  phone: string
  email: string
  bankName: string
  bankAccount: string
  position: string
  nickname: string
}

const bankOptions = [
  'ธนาคารกสิกรไทย (KBANK)',
  'ธนาคารไทยพาณิชย์ (SCB)',
  'ธนาคารกรุงเทพ (BBL)',
  'ธนาคารกรุงไทย (KTB)',
  'ธนาคารกรุงศรีอยุธยา (BAY)',
  'ธนาคารทหารไทยธนชาต (TTB)',
  'ธนาคารออมสิน (GSB)',
  'ธนาคาร ธ.ก.ส.',
  'ธนาคารซีไอเอ็มบี (CIMB)',
  'ธนาคารยูโอบี (UOB)',
]

const namePrefixOptions = [
  { value: 'นาย', label: 'นาย' },
  { value: 'นาง', label: 'นาง' },
  { value: 'นางสาว', label: 'นางสาว' },
]

const bankListboxOptions = bankOptions.map((b) => ({ value: b, label: b }))

const MAX_FILE_SIZE = 10 * 1024 * 1024 // 10 MB
const ACCEPT_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif']

type PageState = 'loading' | 'not-logged-in' | 'form' | 'saving' | 'success' | 'error'

export default function FreelancerRegisterPage() {
  const router = useRouter()
  const [pageState, setPageState] = useState<PageState>('loading')
  const [liffProfile, setLiffProfile] = useState<{
    userId: string
    displayName: string
    pictureUrl?: string
  } | null>(null)
  const [isEdit, setIsEdit] = useState(false)
  const [freelancerDocId, setFreelancerDocId] = useState<string>('')
  const [errorMsg, setErrorMsg] = useState('')

  // ID card image states
  const [idCardFile, setIdCardFile] = useState<File | null>(null)
  const [idCardPreview, setIdCardPreview] = useState<string>('') // blob URL or fetched URL for display
  const [existingIdCardUrl, setExistingIdCardUrl] = useState<string>('')   // URL สำหรับ preview รูปเดิม
  const [existingIdCardPath, setExistingIdCardPath] = useState<string>('') // storage path รูปเดิม
  const [idCardError, setIdCardError] = useState('')
  const [uploadProgress, setUploadProgress] = useState(false)
  const [positions, setPositions] = useState<Position[]>([])
  const fileInputRef = useRef<HTMLInputElement>(null)       // gallery
  const cameraInputRef = useRef<HTMLInputElement>(null)     // camera

  const {
    register,
    control,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<FormData>({
    defaultValues: { namePrefix: 'นาย', firstName: '', lastName: '', phone: '', email: '', bankName: '', bankAccount: '', position: '', nickname: '' },
  })
  const currentPosition = useWatch({ control, name: 'position' })
  const bankName = useWatch({ control, name: 'bankName' })

  useEffect(() => {
    async function init() {
      try {
        const liffReady = await initLiff()
        if (!liffReady) {
          setErrorMsg('ไม่สามารถโหลด LINE LIFF ในหน้านี้ได้ กรุณาเปิดจากลิงก์พอร์ทัล Freelancer')
          setPageState('error')
          return
        }
        const loggedIn = await isLiffLoggedIn()
        if (!loggedIn) {
          setPageState('not-logged-in')
          return
        }

        const profile = await signInFirebaseWithLiff()
        setLiffProfile(profile)
        getPositions().then(setPositions).catch(() => {})

        const existing = await getFreelancerByLineId(profile.userId)
        if (existing) {
          setIsEdit(true)
          setFreelancerDocId(existing.id)
          reset({
            namePrefix: existing.namePrefix || 'นาย',
            firstName: existing.firstName || '',
            lastName: existing.lastName || '',
            phone: existing.phone,
            email: existing.email ?? '',
            bankName: existing.bankName,
            bankAccount: existing.bankAccount,
            position: existing.position ?? '',
            nickname: existing.nickname ?? '',
          })
          if (existing.idCardImagePath) {
            setExistingIdCardPath(existing.idCardImagePath)
            try {
              const url = await getStorageDownloadUrl(existing.idCardImagePath)
              setExistingIdCardUrl(url)
              setIdCardPreview(url)
            } catch {
              // ไม่สามารถโหลด preview ได้ — ข้ามไป
            }
          } else if (existing.idCardImageUrl) {
            // backward compat: ข้อมูลเก่าที่เก็บ URL โดยตรง
            setExistingIdCardUrl(existing.idCardImageUrl)
            setIdCardPreview(existing.idCardImageUrl)
          }
        } else {
          // Pre-generate Firestore doc ID ก่อน เพื่อให้ storage path ตรงกับ freelancerId
          setFreelancerDocId(generateFreelancerDocId())
        }

        setPageState('form')
      } catch (err: unknown) {
        setErrorMsg(err instanceof Error ? err.message : 'เกิดข้อผิดพลาด')
        setPageState('error')
      }
    }
    init()
  }, [reset])

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    setIdCardError('')

    if (!ACCEPT_TYPES.includes(file.type)) {
      setIdCardError('รองรับเฉพาะไฟล์รูปภาพ (JPG, PNG, WEBP, HEIC)')
      return
    }
    if (file.size > MAX_FILE_SIZE) {
      setIdCardError('ขนาดไฟล์ต้องไม่เกิน 10 MB')
      return
    }

    setIdCardFile(file)
    const blobUrl = URL.createObjectURL(file)
    setIdCardPreview(blobUrl)
  }

  const handleRemoveImage = () => {
    setIdCardFile(null)
    setIdCardPreview(existingIdCardUrl) // คืนรูปเดิม (ถ้ามี)
    setIdCardError('')
    if (fileInputRef.current) fileInputRef.current.value = ''
    if (cameraInputRef.current) cameraInputRef.current.value = ''
  }

  const onSubmit = async (data: FormData) => {
    if (!liffProfile) return

    // Validate: ถ้าเป็นการสมัครใหม่ ต้องมีรูปบัตร
    if (!isEdit && !idCardFile) {
      setIdCardError('กรุณาอัพโหลดสำเนาบัตรประชาชน')
      return
    }

    setErrorMsg('')
    setPageState('saving')
    try {
      // Step 1: Upsert Firestore doc ก่อนเสมอ (ไม่ส่ง idCardImagePath ถ้าจะ upload ใหม่)
      // → ทำให้ storage rules ยืนยัน ownership ได้ทันทีตอน upload
      const savedId = await upsertFreelancerByLineId(liffProfile.userId, {
        lineDisplayName: liffProfile.displayName,
        linePictureUrl: liffProfile.pictureUrl,
        namePrefix: data.namePrefix,
        firstName: data.firstName,
        lastName: data.lastName,
        phone: data.phone,
        email: data.email,
        bankAccount: data.bankAccount,
        bankName: data.bankName,
        position: data.position,
        nickname: data.nickname,
        idCardImagePath: idCardFile ? (existingIdCardPath || undefined) : (existingIdCardPath || undefined),
      }, !isEdit ? freelancerDocId : undefined)

      // Step 2: upload รูปบัตร — ใช้ lineUserId (= auth.uid) เป็น folder
      // ไม่ต้องพึ่ง Firestore cross-lookup ใน Storage rule → ไม่มี race condition
      if (idCardFile) {
        setUploadProgress(true)
        const newPath = await uploadIdCardImage(liffProfile.userId, idCardFile)
        setUploadProgress(false)
        await updateFreelancer(savedId, { idCardImagePath: newPath })
      }

      setPageState('success')
    } catch (err: unknown) {
      setUploadProgress(false)
      setErrorMsg(err instanceof Error ? err.message : 'บันทึกข้อมูลไม่สำเร็จ')
      // อยู่ที่ฟอร์มเดิม ข้อมูลที่กรอกไว้ไม่หาย
      setPageState('form')
    }
  }

  if (pageState === 'loading') return <LiffLoading />
  if (pageState === 'not-logged-in') return <LiffLogin text="เข้าสู่ระบบด้วย LINE เพื่อลงทะเบียนเป็นทีมงาน" />
  if (pageState === 'error') return <LiffError message={errorMsg} />
  if (pageState === 'success') {
    return (
      <LiffMessage
        icon={<CheckCircleIcon className="h-16 w-16 text-green-600" />}
        title={isEdit ? 'บันทึกแล้ว' : 'ลงทะเบียนแล้ว'}
        text={isEdit ? 'ข้อมูลของคุณอัปเดตเรียบร้อย' : 'ขอเบิกเงินและดูรายได้ได้เลย'}
      >
        <button type="button" onClick={() => router.push('/freelancer')} className="btn btn-primary h-12 w-full">ไปหน้าหลัก</button>
      </LiffMessage>
    )
  }

  const saving = pageState === 'saving'
  const positionOptions = positions.map((p) => ({ value: p.name, label: p.name }))
  // ตำแหน่งเดิมที่ถูกลบออกจากระบบแล้ว ยังต้องเห็นค่าเดิม
  if (currentPosition && !positions.some((p) => p.name === currentPosition)) positionOptions.unshift({ value: currentPosition, label: currentPosition })

  const form = (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="px-4 pt-5">
      <fieldset disabled={saving} className="space-y-3">
        <Section title="ชื่อและการติดต่อ">
          <div className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-3">
            <div>
              <p className="field-label">คำนำหน้า</p>
              <Controller name="namePrefix" control={control} render={({ field }) => (
                <FormListbox value={field.value} onChange={field.onChange} options={namePrefixOptions} />
              )} />
            </div>
            <Field id="firstName" label="ชื่อ" required error={errors.firstName?.message}>
              <input id="firstName" autoComplete="given-name" className="field" {...register('firstName', { required: 'กรุณากรอกชื่อ' })} />
            </Field>
          </div>
          <Field id="lastName" label="นามสกุล" required error={errors.lastName?.message}>
            <input id="lastName" autoComplete="family-name" className="field" {...register('lastName', { required: 'กรุณากรอกนามสกุล' })} />
          </Field>
          <Field id="nickname" label="ชื่อเล่น">
            <input id="nickname" maxLength={40} className="field" {...register('nickname')} />
          </Field>
          <Field id="phone" label="เบอร์โทรศัพท์" required error={errors.phone?.message}>
            <input id="phone" type="tel" inputMode="numeric" autoComplete="tel" className="field tabular-nums" {...register('phone', {
              required: 'กรุณากรอกเบอร์โทรศัพท์',
              pattern: { value: /^[0-9]{9,10}$/, message: 'ใส่ตัวเลข 9-10 หลัก ไม่ต้องมีขีด' },
            })} />
          </Field>
          <Field id="email" label="อีเมล" hint="ใส่ไว้ถ้าอยากรับสรุปทางอีเมล" error={errors.email?.message}>
            <input id="email" type="email" autoComplete="email" className="field" {...register('email', {
              pattern: { value: /^[^\s@]+@[^\s@]+\.[^\s@]+$/, message: 'รูปแบบอีเมลไม่ถูกต้อง' },
            })} />
          </Field>
          {positions.length > 0 && (
            <Field label="ตำแหน่งงานหลัก" required error={errors.position?.message}>
              <Controller name="position" control={control} rules={{ required: 'กรุณาเลือกตำแหน่งงาน' }} render={({ field }) => (
                <FormListbox value={field.value} onChange={field.onChange} options={positionOptions} placeholder="เลือกตำแหน่ง" invalid={!!errors.position} />
              )} />
            </Field>
          )}
        </Section>

        <Section title="บัญชีรับเงิน" aside={bankName ? <BankMark bankName={bankName} /> : undefined}>
          <Field label="ธนาคาร" required error={errors.bankName?.message}>
            <Controller name="bankName" control={control} rules={{ required: 'กรุณาเลือกธนาคาร' }} render={({ field }) => (
              <FormListbox value={field.value} onChange={field.onChange} options={bankListboxOptions} placeholder="เลือกธนาคาร" invalid={!!errors.bankName} />
            )} />
          </Field>
          <Field id="bankAccount" label="เลขบัญชี" required error={errors.bankAccount?.message}>
            <input id="bankAccount" inputMode="numeric" className="field tabular-nums" {...register('bankAccount', {
              required: 'กรุณากรอกเลขบัญชี',
              pattern: { value: /^[0-9\-]{10,}$/, message: 'เลขบัญชีต้องมีอย่างน้อย 10 หลัก' },
            })} />
          </Field>
        </Section>

        <Section title="สำเนาบัตรประชาชน">
          <input ref={cameraInputRef} type="file" accept="image/*" capture="environment" onChange={handleFileChange} className="hidden" />
          <input ref={fileInputRef} type="file" accept={ACCEPT_TYPES.join(',')} onChange={handleFileChange} className="hidden" />
          {idCardPreview ? (
            <div className="relative">
              <SkeletonImage src={idCardPreview} alt="สำเนาบัตรประชาชน" className="max-h-64 w-full rounded-2xl object-contain" />
              {idCardFile && (
                <button type="button" onClick={handleRemoveImage} aria-label="ยกเลิกรูปที่เลือก" className="absolute top-2 right-2 grid h-10 w-10 place-items-center rounded-full bg-white text-ink shadow">
                  <XMarkIcon className="h-5 w-5" />
                </button>
              )}
            </div>
          ) : (
            <p className="text-sm text-gray-600">{existingIdCardPath ? 'มีรูปในระบบแล้ว ถ่ายใหม่ได้ถ้าต้องการเปลี่ยน' : 'ถ่ายด้านหน้าบัตรให้เห็นตัวหนังสือชัด'}</p>
          )}
          <div className="grid grid-cols-2 gap-3">
            <button type="button" onClick={() => cameraInputRef.current?.click()} className="btn btn-line h-12"><CameraIcon className="h-5 w-5" /> ถ่ายรูป</button>
            <button type="button" onClick={() => fileInputRef.current?.click()} className="btn btn-line h-12"><PhotoIcon className="h-5 w-5" /> เลือกรูป</button>
          </div>
          {idCardError && <p role="alert" className="field-error">{idCardError}</p>}
        </Section>
      </fieldset>

      {errorMsg && <p role="alert" className="mt-4 rounded-2xl bg-red-50 px-4 py-3 text-sm text-red-700">{errorMsg}</p>}
      <button type="submit" disabled={saving} className="btn btn-primary mt-5 h-12 w-full text-base">
        {saving ? (uploadProgress ? 'กำลังอัปโหลดรูป...' : 'กำลังบันทึก...') : isEdit ? 'บันทึกการเปลี่ยนแปลง' : 'ลงทะเบียน'}
      </button>
    </form>
  )

  // ยังไม่ลงทะเบียน = ยังไม่มีหน้าอื่นให้ไป จึงไม่โชว์เมนูล่าง
  if (isEdit) return <LiffShell title="ข้อมูลของฉัน">{form}</LiffShell>
  return (
    <div className="mx-auto min-h-dvh max-w-lg pb-10">
      <header className="px-4 pt-8">
        <h1 className="text-2xl font-bold text-ink">ลงทะเบียนทีมงาน</h1>
        <p className="mt-1 text-sm text-gray-600">กรอกครั้งเดียว แล้วขอเบิกเงินผ่าน LINE ได้เลย</p>
      </header>
      {form}
    </div>
  )
}

function Section({ title, aside, children }: { title: string; aside?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="space-y-4 rounded-3xl border border-gray-200 bg-white p-5">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-bold text-ink">{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  )
}

function Field({ id, label, required, hint, error, children }: {
  id?: string
  label: string
  required?: boolean
  hint?: string
  error?: string
  children: React.ReactNode
}) {
  return (
    <div>
      <label htmlFor={id} className="field-label">{label} {required && <span className="req">*</span>}</label>
      {children}
      {error ? <p role="alert" className="field-error">{error}</p> : hint && <p className="field-hint">{hint}</p>}
    </div>
  )
}
