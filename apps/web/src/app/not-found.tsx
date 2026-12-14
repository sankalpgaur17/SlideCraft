import type { Metadata } from 'next';
import Link from 'next/link';
import { Icon } from '@/components/Icon';

export const metadata: Metadata = { title: 'Page not found', robots: { index: false } };

export default function NotFound() {
  return (
    <section className="relative py-10 text-center sm:py-16">
      <div className="hero-glow" aria-hidden="true" />
      <div className="relative">
        <p className="eyebrow">
          <Icon name="compass" className="h-4 w-4 text-brand-text" />
          404
        </p>
        <h1 className="page-title mt-5">Page not found</h1>
        <p className="lead mx-auto mt-3 max-w-[44ch]">
          The page you are looking for does not exist or has moved.
        </p>
        <div className="mt-8 flex flex-col justify-center gap-2 sm:flex-row">
          <Link href="/" className="btn btn-primary">
            Back to home
          </Link>
          <Link href="/tools" className="btn btn-secondary">
            See all tools
          </Link>
        </div>
      </div>
    </section>
  );
}
