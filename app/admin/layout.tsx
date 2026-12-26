import { AuthProvider } from '@/lib/auth-context'
import AuthGuard from '@/components/admin/AuthGuard'
import AdminSidebar, { SectionTabs } from '@/components/admin/AdminSidebar'

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <AuthProvider>
      <AuthGuard>
        <div data-admin className="min-h-screen bg-white">
          <AdminSidebar />
          <main className="min-h-screen lg:ml-24 print:ml-0">
            {/* pb-24 บนมือถือ = เว้นที่ให้แถบเมนูล่าง */}
            <div className="p-4 pb-24 sm:p-6 sm:pb-24 lg:p-8 print:p-0">
              <SectionTabs />
              {children}
            </div>
          </main>
        </div>
      </AuthGuard>
    </AuthProvider>
  )
}
