export default function CourierLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="courier-surface min-h-screen min-w-[360px]">
      {children}
    </div>
  );
}
