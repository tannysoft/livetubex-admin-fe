'use client'

import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import {
  HomeIcon,
  VideoCameraIcon,
  UsersIcon,
  BanknotesIcon,
  BriefcaseIcon,
  ChartBarIcon,
  ChartBarSquareIcon,
  Cog6ToothIcon,
  SwatchIcon,
  Bars3Icon,
  XMarkIcon,
  QueueListIcon,
  ChatBubbleLeftRightIcon,
  EnvelopeIcon,
  UserGroupIcon,
  BuildingOffice2Icon,
  DocumentTextIcon,
  DocumentDuplicateIcon,
  ReceiptPercentIcon,
  ClipboardDocumentCheckIcon,
  TruckIcon,
  CreditCardIcon,
  TagIcon,
  PresentationChartLineIcon,
  CalculatorIcon,
  ScaleIcon,
  RectangleStackIcon,
  ShieldCheckIcon,
  CubeIcon,
  ClipboardDocumentListIcon,
  SparklesIcon,
  CalendarDaysIcon,
  CalendarIcon,
} from '@heroicons/react/24/outline'
import Logo from '@/components/ui/Logo'
import { useEffect, useState } from 'react'
import { adminLogout } from '@/lib/auth'
import { useAuth } from '@/lib/auth-context'
import { ROLE_LABELS, sectionForPath, canAccessSection, defaultLandingForRole } from '@/lib/roles'

type NavItemDef = {
  href: string
  label: string
  /** ชื่อย่อบนแถบเมนู (ที่แคบ) */
  short?: string
  icon: typeof HomeIcon
  exact?: boolean
}

type NavSection = { title: string; items: NavItemDef[] }
type NavGroup = { key: string; title: string; icon: typeof HomeIcon; sections: NavSection[] }

/** งานประจำวัน — กดครั้งเดียวถึง */
const mainItems: NavItemDef[] = [
  { href: '/admin', label: 'ภาพรวม', icon: HomeIcon, exact: true },
  { href: '/admin/jobs', label: 'งานถ่ายทอดสด', short: 'งาน', icon: VideoCameraIcon },
  { href: '/admin/calendar', label: 'ปฏิทินงาน', short: 'ปฏิทิน', icon: CalendarIcon },
  { href: '/admin/payments', label: 'การเบิกจ่าย', short: 'เบิกจ่าย', icon: BanknotesIcon },
  { href: '/admin/payout', label: 'เตรียมจ่ายเงิน', short: 'โอนเงิน', icon: QueueListIcon },
  { href: '/admin/freelancers', label: 'ทีมงาน', icon: UsersIcon },
  { href: '/admin/agent', label: 'ผู้ช่วย AI', icon: SparklesIcon },
]

/** ปุ่มบนแถบล่างของมือถือ (ที่เหลืออยู่ใน "เมนู") */
const MOBILE_TABS = ['/admin', '/admin/jobs', '/admin/payments', '/admin/payout']

/** กลุ่มที่เปิดเป็นแผงข้างแถบเมนู */
const navGroups: NavGroup[] = [
  {
    key: 'report', title: 'รายงาน', icon: ChartBarIcon,
    sections: [{
      title: 'รายงาน',
      items: [
        { href: '/admin/report', label: 'รายงานการจ่ายเงิน', icon: ChartBarIcon },
        { href: '/admin/earnings', label: 'รายได้ทีมงานรายเดือน', icon: ChartBarSquareIcon },
        { href: '/admin/line-messages', label: 'ข้อความ LINE ที่ส่ง', icon: ChatBubbleLeftRightIcon },
      ],
    }],
  },
  {
    key: 'equipment', title: 'อุปกรณ์', icon: CubeIcon,
    sections: [{
      title: 'อุปกรณ์ OB',
      items: [
        { href: '/admin/equipment/inventory', label: 'สต็อกอุปกรณ์', icon: CubeIcon },
        { href: '/admin/equipment/availability', label: 'ของเหลือตามวันที่', icon: CalendarDaysIcon },
        { href: '/admin/equipment/plans', label: 'แผนจัดของ / ผังระบบ', icon: ClipboardDocumentListIcon },
      ],
    }],
  },
  {
    key: 'accounting', title: 'บัญชี', icon: CalculatorIcon,
    sections: [
      {
        title: 'ขายและรับเงิน',
        items: [
          { href: '/admin/accounting/customers', label: 'ลูกค้า', icon: UserGroupIcon },
          { href: '/admin/accounting/quotations', label: 'ใบเสนอราคา', icon: DocumentTextIcon },
          { href: '/admin/accounting/invoices', label: 'ใบแจ้งหนี้', icon: DocumentDuplicateIcon },
          { href: '/admin/accounting/tax-invoices', label: 'ใบกำกับภาษี', icon: ReceiptPercentIcon },
          { href: '/admin/accounting/receipts', label: 'ใบเสร็จรับเงิน', icon: ClipboardDocumentCheckIcon },
        ],
      },
      {
        title: 'รายจ่าย',
        items: [
          { href: '/admin/accounting/expenses', label: 'รายจ่าย', icon: CreditCardIcon },
          { href: '/admin/accounting/vendors', label: 'ผู้ขาย', icon: TruckIcon },
          { href: '/admin/accounting/expense-categories', label: 'หมวดค่าใช้จ่าย', icon: TagIcon },
          { href: '/admin/accounting/expense-report', label: 'รายงานรายจ่าย', icon: PresentationChartLineIcon },
        ],
      },
      {
        title: 'งบและภาษี',
        items: [
          { href: '/admin/accounting/profit-loss', label: 'งบกำไรขาดทุน', icon: ScaleIcon },
          { href: '/admin/accounting/cash-flow', label: 'งบกระแสเงินสด', icon: BanknotesIcon },
          { href: '/admin/accounting/project-costs', label: 'ต้นทุนต่อโปรเจกต์', icon: RectangleStackIcon },
          { href: '/admin/accounting/tax-reports/vat', label: 'ภ.พ.30 (VAT)', icon: ReceiptPercentIcon },
          { href: '/admin/accounting/tax-reports/wht', label: 'ภ.ง.ด.3/53 (หัก ณ ที่จ่าย)', icon: CalculatorIcon },
        ],
      },
    ],
  },
  {
    key: 'settings', title: 'ตั้งค่า', icon: Cog6ToothIcon,
    sections: [
      {
        title: 'ระบบ',
        items: [
          { href: '/admin/settings', label: 'ตั้งค่าระบบ', icon: Cog6ToothIcon, exact: true },
          { href: '/admin/settings/brand', label: 'แบรนด์ / โลโก้', icon: SwatchIcon },
          { href: '/admin/settings/line', label: 'LINE', icon: ChatBubbleLeftRightIcon },
          { href: '/admin/settings/mail', label: 'อีเมล', icon: EnvelopeIcon },
          { href: '/admin/equipment/agent-settings', label: 'ผู้ช่วย AI จัดอุปกรณ์', icon: SparklesIcon },
          { href: '/admin/users', label: 'ผู้ใช้และสิทธิ์', icon: ShieldCheckIcon },
        ],
      },
      {
        title: 'ข้อมูลหลัก',
        items: [
          { href: '/admin/accounting/company-settings', label: 'ข้อมูลบริษัท', icon: BuildingOffice2Icon },
          { href: '/admin/positions', label: 'ตำแหน่งงาน', icon: BriefcaseIcon },
          { href: '/admin/accounting-statuses', label: 'สถานะทางบัญชี', icon: TagIcon },
        ],
      },
    ],
  },
]

/** usePathname คืน "/admin/" (trailingSlash) — ตัดท้ายก่อนเทียบ ไม่งั้นเมนูที่เทียบตรงตัวไม่ไฮไลต์ */
const cleanPath = (pathname: string) => pathname.replace(/\/+$/, '') || '/'
const isActive = (pathname: string, { href, exact }: NavItemDef) => {
  const path = cleanPath(pathname)
  return path === href || (!exact && path.startsWith(`${href}/`))
}
const inGroup = (pathname: string, group: NavGroup) => group.sections.some((s) => s.items.some((i) => isActive(pathname, i)))

/** เมนูที่ role นี้เข้าได้ — กลุ่มที่ไม่เหลือรายการถูกซ่อน */
function useVisibleNav() {
  const { role } = useAuth()
  const allowed = (item: NavItemDef) => role != null && canAccessSection(role, sectionForPath(item.href))
  return {
    main: mainItems.filter(allowed),
    groups: navGroups
      .map((g) => ({ ...g, sections: g.sections.map((s) => ({ ...s, items: s.items.filter(allowed) })).filter((s) => s.items.length > 0) }))
      .filter((g) => g.sections.length > 0),
  }
}

/** แท็บของหน้าในหมวดเดียวกัน — ข้ามไปหน้าข้างๆ ได้โดยไม่ต้องเปิดเมนู (ไม่โชว์ในหน้าย่อย เช่น ฟอร์ม/พิมพ์) */
export function SectionTabs() {
  const pathname = usePathname()
  const { groups } = useVisibleNav()
  const path = cleanPath(pathname)
  const section = groups.flatMap((g) => g.sections).find((s) => s.items.some((i) => i.href === path))
  if (!section || section.items.length < 2) return null
  return (
    <nav aria-label={section.title} className="-mx-4 mb-6 flex gap-x-5 overflow-x-auto border-b border-gray-200 px-4 [scrollbar-width:none] sm:-mx-6 sm:px-6 lg:-mx-8 lg:-mt-8 lg:px-8 print:hidden">
      {section.items.map((item) => (
        <Link
          key={item.href}
          href={item.href}
          aria-current={item.href === path ? 'page' : undefined}
          className={`shrink-0 whitespace-nowrap border-b-2 py-3.5 text-sm transition-colors ${
            item.href === path ? 'border-brand font-semibold text-gray-900' : 'border-transparent text-gray-500 hover:text-gray-900'
          }`}
        >
          {item.label}
        </Link>
      ))}
    </nav>
  )
}

const railCls = (active: boolean, open = false) =>
  `flex w-full flex-col items-center gap-1 rounded-xl py-2 text-xs transition-colors ${
    active ? 'bg-brand font-semibold text-white ring-1 ring-white/20' : open ? 'bg-white/15 text-white' : 'text-white/70 hover:bg-white/10 hover:text-white'
  }`

export default function AdminSidebar() {
  const pathname = usePathname()
  // แผงที่เปิดอยู่: key ของกลุ่ม หรือ 'all' (มือถือ) — ปิดเองเมื่อเปลี่ยนหน้า
  const [panel, setPanel] = useState<string | null>(null)
  const close = () => setPanel(null)
  const router = useRouter()
  const { user, role } = useAuth()
  // โลโก้ไปหน้าแรกของหลังบ้านตรง ๆ — ห้ามใช้ '/' (ใน LINE จะเด้งไป /freelancer)
  const homeHref = role ? defaultLandingForRole(role) : '/admin'
  const { main, groups } = useVisibleNav()

  useEffect(() => {
    if (!panel) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setPanel(null) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [panel])

  const handleLogout = async () => {
    await adminLogout()
    router.replace('/login')
  }

  const tabs = main.filter((i) => MOBILE_TABS.includes(i.href))
  const shown = panel === 'all'
    ? [{ key: 'main', title: 'งานประจำวัน', sections: [{ title: 'งานประจำวัน', items: main }] }, ...groups]
    : groups.filter((g) => g.key === panel)
  const inTabs = tabs.some((i) => isActive(pathname, i))

  return (
    <div className="print:hidden">
      {/* มือถือ: โลโก้บน + แถบเมนูล่าง */}
      <div className="sticky top-0 z-40 flex h-14 items-center bg-ink px-4 lg:hidden">
        {/* Logo มีลิงก์ในตัวแล้ว — ห้ามครอบ <Link> ซ้ำ (a ซ้อน a) */}
        <Logo width={124} height={19} href={homeHref} white />
      </div>
      <nav aria-label="เมนูหลัก" className="fixed inset-x-0 bottom-0 z-40 flex border-t border-gray-200 bg-white pb-[env(safe-area-inset-bottom)] lg:hidden">
        {tabs.map((item) => {
          const on = isActive(pathname, item) && panel !== 'all'
          const Icon = item.icon
          return (
            <Link key={item.href} href={item.href} onClick={close} aria-current={on ? 'page' : undefined}
              className={`flex flex-1 flex-col items-center gap-0.5 border-t-2 py-2 text-xs ${on ? 'border-brand font-semibold text-gray-900' : 'border-transparent text-gray-500'}`}>
              <Icon className="h-6 w-6" />{item.short ?? item.label}
            </Link>
          )
        })}
        <button type="button" aria-expanded={panel === 'all'} onClick={() => setPanel(panel === 'all' ? null : 'all')}
          className={`flex flex-1 flex-col items-center gap-0.5 border-t-2 py-2 text-xs ${panel === 'all' || !inTabs ? 'border-brand font-semibold text-gray-900' : 'border-transparent text-gray-500'}`}>
          {panel === 'all' ? <XMarkIcon className="h-6 w-6" /> : <Bars3Icon className="h-6 w-6" />}เมนู
        </button>
      </nav>

      {/* จอใหญ่: แถบเมนูเข้ม */}
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-24 flex-col bg-ink lg:flex">
        <div className="flex h-16 shrink-0 items-center justify-center"><Logo width={80} height={12} href={homeHref} white /></div>
        <nav aria-label="เมนูหลัก" className="flex-1 space-y-0.5 overflow-y-auto px-2 pb-3 [scrollbar-width:none]">
          {main.map((item) => {
            const on = isActive(pathname, item)
            const Icon = item.icon
            return (
              <Link key={item.href} href={item.href} title={item.label} onClick={close} aria-current={on ? 'page' : undefined} className={railCls(on)}>
                <Icon className="h-5 w-5" />{item.short ?? item.label}
              </Link>
            )
          })}
          <div className="mx-3 !my-2 border-t border-white/15" />
          {groups.map((group) => {
            const Icon = group.icon
            return (
              <button key={group.key} type="button" aria-expanded={panel === group.key} onClick={() => setPanel(panel === group.key ? null : group.key)} className={railCls(inGroup(pathname, group), panel === group.key)}>
                <Icon className="h-5 w-5" />{group.title}
              </button>
            )
          })}
        </nav>
        <button type="button" aria-label="บัญชีผู้ใช้" aria-expanded={panel === 'user'} onClick={() => setPanel(panel === 'user' ? null : 'user')} className="flex h-16 shrink-0 items-center justify-center">
          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-white text-sm font-bold uppercase text-gray-900">{user?.email?.[0] ?? 'A'}</span>
        </button>
      </aside>

      {/* แผงเมนูของกลุ่ม */}
      {panel && (
        <>
          <div className="fixed inset-0 z-30 bg-black/40" onClick={close} />
          <div className={`fixed inset-x-0 bottom-[calc(3.75rem+env(safe-area-inset-bottom))] top-14 z-30 flex flex-col overflow-y-auto bg-white p-4 lg:inset-y-0 lg:left-24 lg:right-auto lg:w-72 lg:p-5 ${panel === 'user' ? 'lg:justify-end' : ''}`}>
            {shown.map((group) => (
              <div key={group.key} className="mb-6">
                <p className="mb-2 px-2 text-xl font-bold text-gray-900">{group.title}</p>
                {group.sections.map((section) => (
                  <div key={section.title} className="mb-4">
                    {group.sections.length > 1 && <p className="px-2 pb-1 text-sm text-gray-500">{section.title}</p>}
                    {section.items.map((item) => {
                      const on = isActive(pathname, item)
                      const Icon = item.icon
                      return (
                        <Link key={item.href} href={item.href} onClick={close} aria-current={on ? 'page' : undefined}
                          className={`flex items-center gap-3 rounded-lg px-2 py-2 text-sm transition-colors ${on ? 'bg-brand-soft font-semibold text-gray-900' : 'text-gray-700 hover:bg-gray-100'}`}>
                          <Icon className={`h-5 w-5 shrink-0 ${on ? 'text-brand' : 'text-gray-500'}`} />{item.label}
                        </Link>
                      )
                    })}
                  </div>
                ))}
              </div>
            ))}
            {(panel === 'user' || panel === 'all') && (
              <div className="border-t border-gray-200 px-2 pt-4 text-sm">
                <p className="break-all font-medium text-gray-900">{user?.email ?? 'Admin'}</p>
                {role && <p className="text-gray-500">{ROLE_LABELS[role]}</p>}
                <button onClick={handleLogout} className="mt-3 font-medium text-gray-900 underline underline-offset-4 hover:text-brand">ออกจากระบบ</button>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  )
}
