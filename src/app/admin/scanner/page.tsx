"use client";

import { Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import UdharScanner from '@/components/UdharScanner';

function ScannerPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const customerId = searchParams.get('customerId') || '';

  return (
    <div className="animate-in fade-in slide-in-from-bottom-4 duration-500">
      <UdharScanner
        initialCustomerId={customerId}
        onSaved={(result) => {
          if (result?.touchedCustomerIds?.length === 1) {
            // Keep result visible so user can review or scan another page,
            // or let them click Customers anytime.
          }
        }}
      />
      <div className="mt-6 flex justify-end">
        <button
          type="button"
          onClick={() => router.push('/admin/customers')}
          className="px-5 py-2.5 rounded-2xl bg-card border border-border/50 text-xs font-black hover:border-primary/40 transition-all"
        >
          Go to Udhar Customers →
        </button>
      </div>
    </div>
  );
}

export default function AdminScannerPage() {
  return (
    <Suspense fallback={<div className="h-64 shimmer rounded-3xl" />}>
      <ScannerPageContent />
    </Suspense>
  );
}
