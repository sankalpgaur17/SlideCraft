'use client';

import { useState } from 'react';
import { SUPPORT_EMAIL } from '@/lib/contact';
import { TOOLS } from '@/lib/tools';

const KINDS = ['Something broke', 'Result looked wrong', 'Idea or request', 'Praise', 'Other'];

/** Builds an email to us from the form; nothing is sent by the website itself. */
export function FeedbackForm() {
  const [kind, setKind] = useState(KINDS[0]!);
  const [tool, setTool] = useState('');
  const [message, setMessage] = useState('');
  const [email, setEmail] = useState('');
  const [opened, setOpened] = useState(false);

  const subject = `SlideDeck beta feedback: ${kind}${tool ? ` (${tool})` : ''}`;
  const body = `${message.trim()}\n\n---\nKind: ${kind}\nTool: ${tool || 'not specified'}${
    email.trim() ? `\nReply to: ${email.trim()}` : ''
  }`;
  const href = `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;

  const field = 'mt-1 w-full rounded-md border border-line bg-surface-2 px-3 py-2 text-ink';
  return (
    <form
      className="mt-6 max-w-lg space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!message.trim()) return;
        setOpened(true);
        window.location.href = href;
      }}
    >
      <div>
        <label htmlFor="fb-kind" className="block text-sm font-medium text-ink">
          What is it about?
        </label>
        <select
          id="fb-kind"
          value={kind}
          onChange={(e) => setKind(e.target.value)}
          className={field}
        >
          {KINDS.map((k) => (
            <option key={k}>{k}</option>
          ))}
        </select>
      </div>
      <div>
        <label htmlFor="fb-tool" className="block text-sm font-medium text-ink">
          Which tool? (optional)
        </label>
        <select
          id="fb-tool"
          value={tool}
          onChange={(e) => setTool(e.target.value)}
          className={field}
        >
          <option value="">Not about one tool</option>
          {TOOLS.filter((t) => t.live).map((t) => (
            <option key={t.slug}>{t.name}</option>
          ))}
        </select>
      </div>
      <div>
        <label htmlFor="fb-message" className="block text-sm font-medium text-ink">
          Your feedback
        </label>
        <textarea
          id="fb-message"
          required
          rows={6}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          className={field}
        />
      </div>
      <div>
        <label htmlFor="fb-email" className="block text-sm font-medium text-ink">
          Your email, if you want a reply (optional)
        </label>
        <input
          id="fb-email"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className={field}
        />
      </div>
      <button
        type="submit"
        className="rounded-md bg-brand px-4 py-2 text-sm font-medium text-white"
      >
        Send feedback
      </button>
      {opened && (
        <p role="status" className="text-sm text-muted">
          Your email app should open with the message ready to send. If nothing opened, write to{' '}
          <a className="underline" href={`mailto:${SUPPORT_EMAIL}`}>
            {SUPPORT_EMAIL}
          </a>
          .
        </p>
      )}
    </form>
  );
}
