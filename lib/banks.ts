/** ตัวย่อ + สีประจำธนาคาร (ความหมายของข้อมูล ไม่ใช่สีแบรนด์ของ tenant) — เข้มพอให้ตัวหนังสือขาวอ่านออก */
const BANKS: { code: string; match: RegExp; color: string }[] = [
  { code: 'KBANK', match: /KBANK|กสิกร/i, color: '#128034' },
  { code: 'SCB', match: /SCB|ไทยพาณิชย์/i, color: '#4e2e7f' },
  { code: 'BAY', match: /\bBAY\b|กรุงศรี/i, color: '#6b5a3e' },
  { code: 'KTB', match: /KTB|กรุงไทย/i, color: '#0b77ab' },
  { code: 'BBL', match: /BBL|กรุงเทพ/i, color: '#1e4598' },
  { code: 'TTB', match: /TTB|TMB|ทหารไทย|ธนชาต/i, color: '#0a55c4' },
  { code: 'GSB', match: /GSB|ออมสิน/i, color: '#c5147a' },
  { code: 'BAAC', match: /BAAC|ธ\.?ก\.?ส|เกษตร/i, color: '#3c7d17' },
  { code: 'CIMB', match: /CIMB|ซีไอเอ็มบี/i, color: '#7e2f36' },
  { code: 'UOB', match: /UOB|ยูโอบี/i, color: '#0b3979' },
]

export function bankInfo(bankName?: string): { code: string; color: string; label: string } {
  const name = (bankName ?? '').trim()
  // "ธนาคารกสิกรไทย (KBANK)" → "กสิกรไทย" (ตัวย่ออยู่ในป้ายแล้ว)
  const label = name.replace(/\s*\([^)]*\)\s*$/, '').replace(/^ธนาคาร\s*/, '') || 'ไม่ระบุธนาคาร'
  const hit = BANKS.find((b) => b.match.test(name))
  return hit ? { code: hit.code, color: hit.color, label } : { code: 'BANK', color: '#4b5563', label }
}
