import { useId, useState, type ChangeEvent, type ReactNode } from 'react';
import type { UseFormRegisterReturn } from 'react-hook-form';

import { FormAlert } from '@/components/feedback/FormAlert';
import { TextField } from '@/components/ui/Field';
import { toProblem, type FormProblem } from '@/lib/forms';

import { uploadCmsImage } from '../api';
import { isCloudinaryUrl, type CmsMediaPurpose } from '../types';

/**
 * Sends a file through the signed direct upload and hands back its https address. With the
 * API's mock provider it says plainly that upload is not set up.
 */
export function UploadButton({
  label,
  purpose,
  onUploaded,
  disabled = false,
}: {
  label: string;
  purpose: CmsMediaPurpose;
  onUploaded: (url: string) => void;
  disabled?: boolean;
}) {
  const id = useId();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<FormProblem | null>(null);

  const onFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file === undefined) return;
    setBusy(true);
    setProblem(null);
    try {
      onUploaded(await uploadCmsImage(file, purpose));
    } catch (error) {
      setProblem(toProblem(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-2">
      <label
        htmlFor={id}
        className="inline-flex min-h-9 cursor-pointer items-center rounded-sm border border-wine-700 px-4 text-xs font-medium uppercase tracking-label text-wine-700 hover:bg-wine-50"
      >
        {busy ? 'Uploading…' : label}
      </label>
      <input
        id={id}
        type="file"
        accept="image/*"
        className="sr-only"
        disabled={busy || disabled}
        onChange={(event) => void onFile(event)}
      />
      <FormAlert problem={problem} />
    </div>
  );
}

/** A small preview of an allowed image address, or an empty square. */
export function ImagePreview({ url, label }: { url: string; label: string }) {
  return isCloudinaryUrl(url.trim()) ? (
    <img
      src={url.trim()}
      alt={label}
      className="h-24 w-24 shrink-0 rounded-sm border border-line-200 object-cover"
    />
  ) : (
    <span
      aria-hidden="true"
      className="inline-flex h-24 w-24 shrink-0 items-center justify-center rounded-sm border border-dashed border-line-400 bg-stone-100 text-xs text-ink-600"
    >
      No image
    </span>
  );
}

/** An image address with its preview and, when allowed, an upload button that fills it. */
export function CmsImageField({
  label,
  field,
  preview,
  error,
  hint,
  required = false,
  upload,
}: {
  label: string;
  field: UseFormRegisterReturn;
  preview: string;
  error?: string;
  hint?: ReactNode;
  required?: boolean;
  upload?: { purpose: CmsMediaPurpose; onUploaded: (url: string) => void };
}) {
  return (
    <div className="flex flex-wrap items-start gap-4">
      <ImagePreview url={preview} label={`${label} preview`} />
      <div className="min-w-0 flex-1 space-y-3">
        <TextField
          label={label}
          type="url"
          inputMode="url"
          placeholder="https://res.cloudinary.com/…"
          required={required}
          hint={hint}
          error={error}
          {...field}
        />
        {upload !== undefined && (
          <UploadButton
            label={`Upload ${label.toLowerCase()}`}
            purpose={upload.purpose}
            onUploaded={upload.onUploaded}
          />
        )}
      </div>
    </div>
  );
}
