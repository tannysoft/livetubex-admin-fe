'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { BanknotesIcon, ChartBarIcon, HomeIcon, UserIcon } from '@heroicons/react/24/outline'
import {
  BanknotesIcon as BanknotesSolid,
  ChartBarIcon as ChartBarSolid,
  HomeIcon as HomeSolid,
  UserIcon as UserSolid,
} from '@heroicons/react/24/solid'

const TABS = [
  { href: '/freelancer', label: 'หน้าหลัก', icon: HomeIcon, active: HomeSolid },
  { href: '/freelancer/payments', label: 'การเบิก', icon: BanknotesIcon, active: BanknotesSolid },
  { href: '/freelancer/earnings', label: 'รายได้', icon: ChartBarIcon, active: ChartBarSolid },
  { href: '/freelancer/register', label: 'ข้อมูลของฉัน', icon: UserIcon, active: UserSolid },
]

/** โครงหน้า LIFF: หัวข้อใหญ่ + เนื้อหา + เมนูล่าง 4 ปุ่ม (นิ้วโป้งถึงทุกหน้า) */
export default function LiffShell({ title, action, children }: {
  title?: string
  action?: React.ReactNode
  children: React.ReactNode
}) {
  const pathname = usePathname().replace(/\/$/, '')
  return (
    <div className="mx-auto min-h-dvh max-w-lg pb-[calc(6rem+env(safe-area-inset-bottom))]">
      {title && (
        <header className="flex min-h-11 items-center justify-between gap-3 px-4 pt-6">
          <h1 className="text-2xl font-bold text-ink">{title}</h1>
          {action}
        </header>
      )}
      {children}
      <nav aria-label="เมนูหลัก" className="fixed inset-x-0 bottom-0 z-30 border-t border-gray-200 bg-white pb-[env(safe-area-inset-bottom)]">
        <ul className="mx-auto grid max-w-lg grid-cols-4">
          {TABS.map((tab) => {
            const on = pathname === tab.href
            const Icon = on ? tab.active : tab.icon
            return (
              <li key={tab.href}>
                <Link
                  href={tab.href}
                  aria-current={on ? 'page' : undefined}
                  className={`flex h-16 flex-col items-center justify-center gap-1 text-xs whitespace-nowrap ${on ? 'font-bold text-ink' : 'text-gray-500'}`}
                >
                  <Icon className="h-6 w-6" />
                  {tab.label}
                </Link>
              </li>
            )
          })}
        </ul>
      </nav>
    </div>
  )
}
