'use client';

import { useEffect, useId, useState } from 'react';
import { BRAND_RULES, imageHash } from '@slidecraft/tools';
import type { BrandDeviation, BrandKit } from '@slidecraft/tools';
import { DropZone } from '@/components/DropZone';
import { aiItemNote } from '../ai-check/messages';
import { checkDeck, plural } from '../file-tools/messages';
import type { InFile } from '../file-tools/protocol';
import { SingleFileTool } from '../file-tools/SingleFileTool';
import type { ResultProps } from '../file-tools/SingleFileTool';
import { btnSecondary, btnSmall, Checkbox, Choice, DoneCard, Group, Lines } from '../file-tools/ui';
import { OptionsCard, SelectField } from '../fix-tools/common';
import {
  EMPTY_FORM,
  formFromKit,
  kitFromForm,
  kitHasRules,
  loadBrandKit,
  saveBrandKit,
} from './brand-kit';
import type { KitForm } from './brand-kit';
import { FixLink, IssueLine } from './common';

export interface BrandChoices {
  mode: 'reference' | 'kit';
  reference: InFile | null;
  form: KitForm;
  /** Save the kit in this browser when the check starts. */
  remember: boolean;
}

export const brandDefaults = (saved: BrandKit | null): BrandChoices => ({
  mode: saved ? 'kit' : 'reference',
  reference: null,
  form: saved ? formFromKit(saved) : EMPTY_FORM,
  remember: true,
});

/** The check can start: a reference deck is chosen, or the kit sets at least one rule. */
export function brandReady(c: BrandChoices): boolean {
  if (c.mode === 'reference') return c.reference !== null;
  try {
    return kitHasRules(kitFromForm(c.form));
  } catch {
    return false;
  }
}

/** Deviations by slide: the whole deck first, then slide by slide. */
export function bySlide(list: readonly BrandDeviation[]): Array<[number, BrandDeviation[]]> {
  const m = new Map<number, BrandDeviation[]>();
  for (const d of list) m.set(d.slide, [...(m.get(d.slide) ?? []), d]);
  return [...m].sort((a, b) => a[0] - b[0]);
}

function TextField({
  label,
  hint,
  value,
  onChange,
  placeholder,
  inputMode,
}: {
  label: string;
  hint?: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  inputMode?: 'decimal' | 'text';
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="font-medium text-ink">
        {label}
      </label>
      <input
        id={id}
        value={value}
        placeholder={placeholder}
        inputMode={inputMode}
        onChange={(e) => onChange(e.target.value)}
        aria-describedby={hint ? `${id}-hint` : undefined}
        className="min-w-0 rounded-md border border-line bg-surface px-2 py-1.5 text-ink sm:w-96"
      />
      {hint && (
        <p id={`${id}-hint`} className="text-sm text-muted">
          {hint}
        </p>
      )}
    </div>
  );
}

function Swatches({ colours }: { colours: string[] }) {
  if (colours.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-1.5" aria-hidden="true" data-testid="swatches">
      {colours.map((c) => (
        <span
          key={c}
          className="h-5 w-5 rounded border border-line"
          style={{ backgroundColor: `#${c}` }}
        />
      ))}
    </div>
  );
}

/** The form's valid colours (for the swatches). */
function formColours(form: KitForm): string[] {
  try {
    return kitFromForm(form).colours;
  } catch {
    return [];
  }
}

function KitFields({ form, set }: { form: KitForm; set: (f: KitForm) => void }) {
  const logoId = useId();
  const colours = formColours(form);
  return (
    <div className="flex flex-col gap-4" data-testid="brand-kit">
      <TextField
        label="Fonts"
        hint="Separate with commas, e.g. Inter, Georgia. Leave empty to skip."
        value={form.fonts}
        onChange={(fonts) => set({ ...form, fonts })}
      />
      <TextField
        label="Colours"
        hint="Hex codes separated with commas, e.g. #1A73E8, #FBBC04. Black, white and greys are always allowed."
        value={form.colours}
        onChange={(c) => set({ ...form, colours: c })}
      />
      <Swatches colours={colours} />
      <SelectField
        label="Slide size"
        value={form.slideSize}
        onChange={(v) => set({ ...form, slideSize: v as KitForm['slideSize'] })}
        options={[
          { value: 'any', label: 'Any size' },
          { value: '16:9', label: 'Widescreen 16:9' },
          { value: '4:3', label: 'Standard 4:3' },
        ]}
      />
      <div className="flex flex-col gap-4 sm:flex-row">
        <TextField
          label="Title size (pt)"
          value={form.title}
          inputMode="decimal"
          placeholder="Any"
          onChange={(title) => set({ ...form, title })}
        />
        <TextField
          label="Body size (pt)"
          value={form.body}
          inputMode="decimal"
          placeholder="Any"
          onChange={(body) => set({ ...form, body })}
        />
      </div>
      <div className="flex flex-col gap-1">
        <label htmlFor={logoId} className="font-medium text-ink">
          Logo picture
        </label>
        <input
          id={logoId}
          type="file"
          accept="image/png,image/jpeg,image/gif,image/svg+xml"
          data-testid="logo-input"
          className="text-sm text-muted file:mr-3 file:rounded-md file:border file:border-line file:bg-surface file:px-3 file:py-1 file:text-ink"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            if (!f) return;
            const hash = imageHash(new Uint8Array(await f.arrayBuffer()));
            set({ ...form, logo: { hash, name: f.name } });
          }}
        />
        <p className="text-sm text-muted">
          {form.logo
            ? `Every slide should show ${form.logo.name} (the same picture file).`
            : 'Optional: every slide should show this picture.'}
        </p>
        {form.logo && (
          <button
            type="button"
            className={`${btnSmall} w-fit`}
            onClick={() => set({ ...form, logo: null })}
          >
            Remove logo
          </button>
        )}
      </div>
    </div>
  );
}

function ReferencePicker({
  reference,
  onPick,
}: {
  reference: InFile | null;
  onPick: (f: InFile | null) => void;
}) {
  const [problem, setProblem] = useState<string | null>(null);
  if (reference)
    return (
      <div className="flex flex-col gap-2" data-testid="reference-chosen">
        <p className="text-sm text-ink">
          Reference deck: <span className="font-medium break-all">{reference.name}</span>
        </p>
        <button type="button" className={`${btnSmall} w-fit`} onClick={() => onPick(null)}>
          Choose another reference deck
        </button>
      </div>
    );
  return (
    <div className="flex flex-col gap-2">
      <DropZone
        title="Drop your reference deck here"
        hint="A deck that is on brand: its fonts, colours, logo and slide size become the rules."
        button="Choose reference deck"
        onFile={async (f) => {
          const p = checkDeck(f);
          if (p) return setProblem(p.title);
          setProblem(null);
          onPick({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) });
        }}
      />
      {problem && (
        <p className="text-sm text-danger" role="alert">
          {problem}
        </p>
      )}
    </div>
  );
}

function kitLines(kit: BrandKit): string[] {
  const out: string[] = [];
  if (kit.fonts.length) out.push(`Fonts: ${kit.fonts.join(', ')}`);
  if (kit.colours.length) out.push(`Colours: ${kit.colours.map((c) => `#${c}`).join(', ')}`);
  if (kit.logo) out.push(`Logo: ${kit.logo.name}`);
  if (kit.slideSize)
    out.push(
      `Slide size: ${Math.round((kit.slideSize.cx / 914400) * 100) / 100} × ${Math.round((kit.slideSize.cy / 914400) * 100) / 100} in`,
    );
  if (kit.sizes?.title) out.push(`Titles: ${kit.sizes.title} pt`);
  if (kit.sizes?.body) out.push(`Body text: ${kit.sizes.body} pt`);
  return out;
}

/** "fonts (12), colours (40)": the biggest kinds of deviation, in one phrase. */
function topKinds(list: readonly { rule: string }[]): string {
  const n = new Map<string, number>();
  for (const d of list) n.set(d.rule, (n.get(d.rule) ?? 0) + 1);
  return [...n]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(
      ([rule, c]) =>
        `${(BRAND_RULES as Record<string, { title: string }>)[rule]?.title.toLowerCase() ?? rule} (${c})`,
    )
    .join(', ');
}

function BrandResult({ result, download, reset, aiDetails }: ResultProps) {
  const [saved, setSaved] = useState<null | boolean>(null);
  if (result.summary.tool !== 'brand') return null;
  const { result: r, kit, from } = result.summary;
  const groups = bySlide(r.deviations);
  return (
    <DoneCard
      title={
        r.deviations.length === 0
          ? 'On brand - no deviations found'
          : `${plural(r.deviations.length, 'deviation')} found`
      }
      download={download}
      label="Download report"
      onReset={reset}
      resetLabel="Check another file"
      details={
        <>
          {groups.map(([slide, list], i) => (
            <Group
              key={slide}
              title={slide === 0 ? 'Whole deck' : `Slide ${slide}`}
              count={list.length}
              open={i < 3}
              testId={`brand-slide-${slide}`}
            >
              <ul className="divide-y divide-line">
                {list.map((d, j) => (
                  <IssueLine
                    key={j}
                    slide={d.slide}
                    text=""
                    detail={`${d.detail}${aiItemNote(d.ai)}`}
                    fix={<FixLink slug={d.fixTool} />}
                  />
                ))}
              </ul>
            </Group>
          ))}
          <Group title="Brand rules used" count={kitLines(kit).length} testId="brand-rules">
            <Lines items={kitLines(kit)} empty="No rules." />
            {from === 'reference' && (
              <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center">
                <button
                  type="button"
                  className={btnSecondary}
                  onClick={() => setSaved(saveBrandKit(kit))}
                >
                  Save these rules as my brand kit
                </button>
                {saved !== null && (
                  <p className="text-sm text-muted" role="status">
                    {saved
                      ? 'Saved in this browser only.'
                      : 'This browser does not allow saving; nothing was stored.'}
                  </p>
                )}
              </div>
            )}
          </Group>
          {aiDetails}
        </>
      }
    >
      {r.slidesOnBrand} of {plural(r.slides, 'slide')} on brand.
      {r.deviations.length > 0 && ` Mostly: ${topKinds(r.deviations)}.`} Nothing in your file was
      changed.
    </DoneCard>
  );
}

export function BrandTool() {
  const [saved, setSaved] = useState<BrandKit | null>(null);
  useEffect(() => setSaved(loadBrandKit()), []);
  return (
    <SingleFileTool<BrandChoices>
      aiCheck
      testId="brand-tool"
      initialOptions={brandDefaults(saved)}
      toJob={(file, o) =>
        o.mode === 'reference' && o.reference
          ? { tool: 'brand', file, kit: null, reference: o.reference }
          : { tool: 'brand', file, kit: kitFromForm(o.form) }
      }
      busyLabel="Checking your deck against the brand…"
      doneStatus="Check finished. Your report is ready."
      privacy="Your files never leave your device - they are checked right here in your browser. A brand kit is kept in this browser only."
      renderOptions={({ file, info, options, setOptions, start, reset, ai }) => (
        <OptionsCard
          file={file}
          info={info}
          heading="Check it against your brand"
          startLabel="Check brand"
          start={() => {
            if (options.mode === 'kit' && options.remember) {
              const kit = kitFromForm(options.form);
              saveBrandKit(kit);
              setSaved(kit);
            }
            start();
          }}
          reset={reset}
          ai={ai}
          testId="brand-options"
          disabled={!brandReady(options)}
          inputs={
            <>
              <Choice
                legend="Rules from"
                value={options.mode}
                onChange={(mode) => setOptions({ ...options, mode })}
                options={[
                  {
                    value: 'reference',
                    label: 'A reference deck',
                    hint: 'Use a deck that is already on brand.',
                  },
                  {
                    value: 'kit',
                    label: 'A brand kit',
                    hint: saved
                      ? 'Your saved brand kit is filled in.'
                      : 'Fonts, colours, logo and sizes.',
                  },
                ]}
              />
              {options.mode === 'reference' ? (
                <ReferencePicker
                  reference={options.reference}
                  onPick={(reference) => setOptions({ ...options, reference })}
                />
              ) : (
                <KitFields form={options.form} set={(form) => setOptions({ ...options, form })} />
              )}
            </>
          }
        >
          {options.mode === 'kit' ? (
            <Checkbox
              label="Remember this brand kit in this browser"
              hint="Kept on this device only; never uploaded."
              checked={options.remember}
              onChange={(remember) => setOptions({ ...options, remember })}
            />
          ) : null}
        </OptionsCard>
      )}
      renderResult={(p) => <BrandResult {...p} />}
    />
  );
}
