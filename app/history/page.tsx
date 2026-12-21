import type { Metadata } from 'next';
import { HistoryPanel } from '@/components/history/HistoryList';

export const metadata: Metadata = {
  title: 'Riwayat — Remi Score Keeper',
  description:
    'Riwayat game Remi yang pernah dimainkan, lengkap dengan pemain, pemenang, dan total akhir.',
};

function firstParam(value: string | string[] | undefined): string {
  const raw = Array.isArray(value) ? value[0] : value;
  return (raw ?? '').trim();
}

export default function HistoryPage({
  searchParams,
}: {
  searchParams?: { community?: string | string[] };
}) {
  const initialCommunityId = firstParam(searchParams?.community);

  return <HistoryPanel initialCommunityId={initialCommunityId} />;
}

export const runtime = 'edge';
