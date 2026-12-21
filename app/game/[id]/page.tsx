import type { Metadata } from 'next';
import { ScoreBoard } from '@/components/game/ScoreBoard';

export const metadata: Metadata = {
  title: 'Papan Skor — Remi Score Keeper',
  description:
    'Catat skor round Remi, pantau total pemain, dan selesaikan game.',
};

export default function GamePage({ params }: { params: { id: string } }) {
  return <ScoreBoard gameId={params.id} />;
}

export const runtime = 'edge';
