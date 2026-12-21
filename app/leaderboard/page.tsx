import type { Metadata } from 'next';
import { LeaderboardPanel } from '@/components/leaderboard/LeaderboardTable';

export const metadata: Metadata = {
  title: 'Klasemen — Remi Score Keeper',
  description:
    'Klasemen komunitas Remi: peringkat pemain berdasarkan menang, poin, dan game selesai.',
};

export default function LeaderboardPage() {
  return <LeaderboardPanel />;
}

export const runtime = 'edge';
