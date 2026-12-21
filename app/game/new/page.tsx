import type { Metadata } from 'next';
import { SetupForm } from '@/components/game/SetupForm';

export const metadata: Metadata = {
  title: 'Buat Game — Remi Score Keeper',
  description:
    'Atur pemain, mode skor, dan target skor untuk meja Remi baru.',
};

export default function NewGamePage() {
  return <SetupForm />;
}

export const runtime = 'edge';
