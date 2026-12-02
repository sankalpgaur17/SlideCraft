import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = { title: 'Page not found', robots: { index: false } };

export default function NotFound() {
  return (
    <section className="py-8">
      <p className="text-sm font-medium text-muted">404</p>
      <h1 className="mt-2 text-[28px] leading-tight font-bold tracking-tight text-ink">
        Page not found
      </h1>
      <p className="mt-3 text-muted">The page you are looking for does not exist or has moved.</p>
      <Link
        href="/"
        className="mt-6 inline-block rounded-md bg-brand px-4 py-2 font-medium text-on-brand hover:bg-brand-hover"
      >
        Back to home
      </Link>
    </section>
  );
}
