'use client'

import type { ComponentType, SVGProps } from 'react'
import Link from 'next/link'
import { Menu, MenuButton, MenuItem, MenuItems } from '@headlessui/react'
import { EllipsisHorizontalIcon } from '@heroicons/react/24/outline'

export type ActionMenuItem = {
  label: string
  icon: ComponentType<SVGProps<SVGSVGElement>>
  onClick?: () => void
  href?: string
  /** เปิดแท็บใหม่ (ลิงก์นอกระบบ) */
  external?: boolean
  /** ลบ/ปฏิเสธ — แยกไว้ล่างสุดหลังเส้นคั่น */
  danger?: boolean
}

const itemCls = (danger?: boolean) =>
  `flex w-full items-center gap-2.5 px-3 py-2 text-left text-sm data-focus:outline-none ${
    danger ? 'text-red-600 data-focus:bg-red-50' : 'text-gray-700 data-focus:bg-gray-100'
  }`

/** เมนู ⋯ รวมคำสั่งที่ใช้ไม่บ่อย — ทุกคำสั่งมีชื่อ ไม่ต้องเดาจากไอคอน */
export default function ActionMenu({ items, label }: { items: ActionMenuItem[]; label: string }) {
  if (items.length === 0) return null
  const ordered = [...items.filter((i) => !i.danger), ...items.filter((i) => i.danger)]
  const firstDanger = ordered.findIndex((i) => i.danger)

  return (
    <Menu>
      <MenuButton
        aria-label={label}
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-900 data-open:bg-gray-100"
      >
        <EllipsisHorizontalIcon className="h-5 w-5" />
      </MenuButton>
      <MenuItems
        anchor="bottom end"
        transition
        className="z-[200] min-w-52 rounded-xl border border-gray-200 bg-white py-1 shadow-lg [--anchor-gap:4px] origin-top-right transition duration-100 ease-out focus:outline-none data-closed:scale-95 data-closed:opacity-0"
      >
        {ordered.map((item, i) => {
          const Icon = item.icon
          const body = <><Icon className="h-4 w-4 shrink-0" /><span>{item.label}</span></>
          return (
            <div key={item.label} className={i === firstDanger && i > 0 ? 'mt-1 border-t border-gray-100 pt-1' : ''}>
              <MenuItem>
                {item.href && item.external ? (
                  <a href={item.href} target="_blank" rel="noopener noreferrer" onClick={item.onClick} className={itemCls(item.danger)}>{body}</a>
                ) : item.href ? (
                  <Link href={item.href} onClick={item.onClick} className={itemCls(item.danger)}>{body}</Link>
                ) : (
                  <button type="button" onClick={item.onClick} className={itemCls(item.danger)}>{body}</button>
                )}
              </MenuItem>
            </div>
          )
        })}
      </MenuItems>
    </Menu>
  )
}
