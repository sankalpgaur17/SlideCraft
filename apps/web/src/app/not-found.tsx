import type { Metadata } from 'next';
import Link from 'next/link';
import { Marker } from '@/components/Marker';

export const metadata: Metadata = { title: 'Page not found', robots: { index: false } };

export default function NotFound() {
  return (
    <section className="py-10 sm:py-16">
      <div>
        <p className="font-display text-[96px] leading-none text-accent italic" aria-hidden="true">
          404
        </p>
        <h1 className="page-title mt-6">
          Page <Marker>not found</Marker>
        </h1>
        <p className="lead mt-4 max-w-[44ch]">
          The page you are looking for does not exist or has moved.
        </p>
        <div className="mt-8 flex flex-col gap-2 sm:flex-row">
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
