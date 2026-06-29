'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Truck, Package, Wallet, LayoutDashboard, ClipboardList, Settings } from 'lucide-react';

type Role = 'admin' | 'owner' | 'courier';

const navConfig: Record<Role, { href: string; label: string; icon: React.ReactNode }[]> = {
  admin: [
    { href: '/admin', label: 'Overview', icon: <LayoutDashboard className="h-4 w-4" /> },
    { href: '/admin/orders', label: 'Logistik & Order', icon: <ClipboardList className="h-4 w-4" /> },
    { href: '/admin/inventory', label: 'Inventaris', icon: <Package className="h-4 w-4" /> },
    { href: '/admin/finance', label: 'Pengeluaran', icon: <Wallet className="h-4 w-4" /> },
  ],
  owner: [
    { href: '/owner', label: 'Dashboard', icon: <LayoutDashboard className="h-4 w-4" /> },
    { href: '/owner/budgets', label: 'Pagu Anggaran', icon: <Settings className="h-4 w-4" /> },
    { href: '/owner/audits', label: 'Audit & Rekonsiliasi', icon: <ClipboardList className="h-4 w-4" /> },
  ],
  courier: [],
};

export function AppShell({ role, title, children }: { role: Role; title: string; children: React.ReactNode }) {
  const pathname = usePathname();
  const links = navConfig[role];

  return (
    <div className="min-h-screen flex flex-col">
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white shadow-sm">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3">
          <Link href="/" className="flex items-center gap-2 font-bold text-teal-700">
            <Truck className="h-6 w-6" />
            <span className="hidden sm:inline">Laundro Truck</span>
          </Link>
          <h1 className="text-sm font-semibold text-slate-600 truncate">{title}</h1>
          <Link href="/" className="text-xs text-slate-500 hover:text-teal-600 whitespace-nowrap">
            Ganti Peran
          </Link>
        </div>
        {links.length > 0 && (
          <nav className="border-t border-slate-100 bg-slate-50">
            <div className="mx-auto flex max-w-7xl gap-1 overflow-x-auto px-2 py-1">
              {links.map((link) => {
                const active = pathname === link.href;
                return (
                  <Link
                    key={link.href}
                    href={link.href}
                    className={`flex items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-2 text-xs font-semibold transition-colors ${
                      active ? 'bg-teal-600 text-white' : 'text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {link.icon}
                    {link.label}
                  </Link>
                );
              })}
            </div>
          </nav>
        )}
      </header>
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6">{children}</main>
    </div>
  );
}
