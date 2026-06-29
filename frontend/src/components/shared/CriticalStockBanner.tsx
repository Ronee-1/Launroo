'use client';

import { InventoryItem } from '@/lib/types';
import { Alert } from '@/components/ui/Alert';

export function CriticalStockBanner({ items }: { items: InventoryItem[] }) {
  const critical = items.filter((i) => i.alert_level === 'critical');
  const warning = items.filter((i) => i.alert_level === 'warning');

  if (critical.length === 0 && warning.length === 0) return null;

  return (
    <div className="space-y-2 mb-4">
      {critical.map((item) => (
        <Alert key={item.id} tone="error" title="⚠ Stok Kritis" blink>
          <strong>{item.nama}</strong>: {item.qty} {item.unit} (batas aman: {item.min_qty} {item.unit})
        </Alert>
      ))}
      {warning.map((item) => (
        <Alert key={item.id} tone="warning" title="Stok Menipis">
          <strong>{item.nama}</strong>: {item.qty} {item.unit} — mendekati batas aman {item.min_qty} {item.unit}
        </Alert>
      ))}
    </div>
  );
}
