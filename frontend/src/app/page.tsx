import Link from 'next/link';
import { Truck, ClipboardList, Crown, ArrowRight } from 'lucide-react';

const roles = [
  {
    href: '/admin',
    title: 'Admin Operasional',
    desc: 'Input order WA manual, generate batch/rute, inventaris, pengeluaran operasional.',
    icon: ClipboardList,
    color: 'border-teal-200 bg-teal-50 hover:bg-teal-100',
    iconColor: 'text-teal-600',
  },
  {
    href: '/owner',
    title: 'Owner / Pemilik',
    desc: 'Dashboard keuangan, pagu anggaran bulanan, audit & rekonsiliasi kas.',
    icon: Crown,
    color: 'border-amber-200 bg-amber-50 hover:bg-amber-100',
    iconColor: 'text-amber-600',
  },
  {
    href: '/courier',
    title: 'Kurir (Tugas Harian)',
    desc: 'Manifest rute harian, navigasi Google Maps, update status pickup/delivery.',
    icon: Truck,
    color: 'border-sky-200 bg-sky-50 hover:bg-sky-100',
    iconColor: 'text-sky-600',
  },
];

export default function HomePage() {
  return (
    <div className="min-h-screen flex flex-col">
      <header className="border-b border-slate-200 bg-white px-4 py-8 text-center">
        <div className="mx-auto max-w-2xl">
          <div className="inline-flex items-center gap-2 rounded-full bg-teal-100 px-4 py-1 text-sm font-semibold text-teal-800 mb-4">
            <Truck className="h-4 w-4" />
            Single-Outlet MIS
          </div>
          <h1 className="text-3xl font-bold text-slate-900 sm:text-4xl">Laundro Truck</h1>
          <p className="mt-3 text-slate-600 text-sm sm:text-base">
            Sistem manajemen logistik kurir, inventaris bahan baku, dan keuangan operasional — sesuai UU PDP No. 27/2022.
          </p>
        </div>
      </header>

      <main className="flex-1 mx-auto w-full max-w-3xl px-4 py-10">
        <h2 className="text-sm font-bold uppercase tracking-wide text-slate-500 mb-4">Pilih Peran Akses</h2>
        <div className="grid gap-4">
          {roles.map((role) => (
            <Link
              key={role.href}
              href={role.href}
              className={`group flex items-start gap-4 rounded-2xl border-2 p-5 transition-colors ${role.color}`}
            >
              <div className={`rounded-xl bg-white p-3 shadow-sm ${role.iconColor}`}>
                <role.icon className="h-6 w-6" />
              </div>
              <div className="flex-1 min-w-0">
                <h3 className="font-bold text-slate-900 flex items-center gap-2">
                  {role.title}
                  <ArrowRight className="h-4 w-4 opacity-0 group-hover:opacity-100 transition-opacity" />
                </h3>
                <p className="text-sm text-slate-600 mt-1">{role.desc}</p>
              </div>
            </Link>
          ))}
        </div>

        <p className="mt-10 text-center text-xs text-slate-400">
          MVP — Manual input WhatsApp · Zoning regional · Tanpa validasi berat kendaraan saat jemput
        </p>
      </main>
    </div>
  );
}
