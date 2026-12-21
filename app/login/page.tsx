import type { Metadata } from 'next';
import { AuthForm } from '@/components/auth/AuthForm';

export const metadata: Metadata = {
  title: 'Masuk — Remi Score Keeper',
  description: 'Masuk atau daftar akun untuk komunitas dan papan peringkat Remi.',
};

function sanitizeNextPath(value: string | string[] | undefined): string | undefined {
  const raw = Array.isArray(value) ? value[0] : value;
  if (!raw) return undefined;
  if (!raw.startsWith('/') || raw.startsWith('//') || raw.startsWith('/\\')) {
    return undefined;
  }
  return raw;
}

export default function LoginPage({
  searchParams,
}: {
  searchParams?: { next?: string | string[] };
}) {
  const nextPath = sanitizeNextPath(searchParams?.next);

  return <AuthForm nextPath={nextPath} />;
}

export const runtime = 'edge';
