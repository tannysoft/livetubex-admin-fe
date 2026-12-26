'use client'

import { Listbox, ListboxButton, ListboxOption, ListboxOptions } from '@headlessui/react'
import { ChevronDownIcon } from '@heroicons/react/20/solid'

export type FormListboxOption = { value: string; label: string }

type FormListboxProps = {
  value: string
  onChange: (next: string) => void
  options: FormListboxOption[]
  placeholder?: string
  /** Merged into ListboxButton (e.g. `w-28 shrink-0` for compact prefix) */
  buttonClassName?: string
  disabled?: boolean
  invalid?: boolean
  /** ต่อท้าย class ของรายการตัวเลือก เช่น `min-w-48` เมื่อปุ่มแคบ */
  optionsClassName?: string
}

export default function FormListbox({
  value,
  onChange,
  options,
  placeholder = 'เลือก…',
  buttonClassName = '',
  disabled = false,
  invalid = false,
  optionsClassName = '',
}: FormListboxProps) {
  const selected = options.find((o) => o.value === value)
  const display = selected?.label ?? placeholder
  const isPlaceholder = value === ''

  return (
    <Listbox value={value} onChange={onChange} disabled={disabled} invalid={invalid}>
      <div className="relative">
        <ListboxButton
          className={[
            'field relative flex items-center justify-between gap-2 text-left',
            isPlaceholder ? 'text-gray-500' : 'text-gray-900',
            buttonClassName,
          ].join(' ')}
        >
          <span className="block min-w-0 flex-1 truncate">{display}</span>
          <ChevronDownIcon className="h-4 w-4 shrink-0 text-gray-400" aria-hidden />
        </ListboxButton>
        <ListboxOptions
          anchor="bottom start"
          transition
          className={`z-[200] max-h-60 w-[var(--button-width)] overflow-auto rounded-2xl border border-gray-200 bg-white p-1.5 text-sm shadow-xl outline-1 -outline-offset-1 outline-black/5 [--anchor-gap:4px] origin-top transition duration-150 ease-out data-closed:scale-95 data-closed:opacity-0 ${optionsClassName}`}
        >
          {options.map((opt) => (
            <ListboxOption
              key={opt.value === '' ? '__empty' : opt.value}
              value={opt.value}
              className="flex cursor-pointer select-none items-center rounded-xl px-3 py-2.5 text-gray-900 data-focus:bg-brand-soft data-focus:outline-none data-selected:font-semibold data-selected:text-brand"
            >
              {/* ตัวเลือกตัดบรรทัดได้ — ชื่องานยาวๆ บนมือถือไม่ถูกตัดจนแยกไม่ออก */}
              <span className="block min-w-0 break-words">{opt.label}</span>
            </ListboxOption>
          ))}
        </ListboxOptions>
      </div>
    </Listbox>
  )
}
