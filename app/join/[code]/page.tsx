import type { Metadata } from 'next';
import { JoinForm } from '@/components/game/JoinForm';

export const metadata: Metadata = {
  title: 'Gabung Game — Remi Score Keeper',
  description:
    'Gabung ke lobby game Remi online dengan kode gabung dan ambil kursimu.',
};

export default function JoinPage({ params }: { params: { code: string } }) {
  return <JoinForm code={params.code} />;
}

export const runtime = 'edge';
