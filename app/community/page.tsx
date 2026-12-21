import type { Metadata } from 'next';
import { CommunityPanel } from '@/components/community/CommunityPanel';

export const metadata: Metadata = {
  title: 'Komunitas — Remi Score Keeper',
  description:
    'Kelola komunitas Remi, roster pemain, kode undangan, dan tautan akun anggota.',
};

export default function CommunityPage() {
  return <CommunityPanel />;
}

export const runtime = 'edge';
