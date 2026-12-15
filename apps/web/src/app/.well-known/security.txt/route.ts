import { SUPPORT_EMAIL } from '@/lib/contact';
import { absoluteUrl } from '@/lib/seo';

export const dynamic = 'force-static';

/** RFC 9116 contact file. `Expires` must be renewed at least once a year. */
export function GET(): Response {
  const body = [
    `Contact: mailto:${SUPPORT_EMAIL}`,
    'Expires: 2027-06-30T00:00:00.000Z',
    'Preferred-Languages: en',
    `Canonical: ${absoluteUrl('/.well-known/security.txt')}`,
    '',
  ].join('\n');
  return new Response(body, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
}
