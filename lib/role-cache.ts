import type { AdminRole } from './types'

// role ล่าสุดของเครื่องนี้ — ให้เมนู/หน้าขึ้นทันทีโดยไม่รอ Firestore แล้วค่อยตรวจของจริงเบื้องหลัง
// ใช้แสดงผลเท่านั้น ไม่ใช่ตัวกันสิทธิ์ข้อมูล (นั่นคือ Firestore rules)
const key = (uid: string) => `admin_role_${uid}`
const ROLES: readonly string[] = ['owner', 'admin', 'accountant'] satisfies AdminRole[]

export function cachedRole(uid: string): AdminRole | null {
  try {
    const r = localStorage.getItem(key(uid))
    return r && ROLES.includes(r) ? (r as AdminRole) : null
  } catch { return null }
}

export function rememberRole(uid: string, role: AdminRole) {
  try { localStorage.setItem(key(uid), role) } catch { /* private mode */ }
}

export function forgetRole(uid: string) {
  try { localStorage.removeItem(key(uid)) } catch { /* private mode */ }
}
