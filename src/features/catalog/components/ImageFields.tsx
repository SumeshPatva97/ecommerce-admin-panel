import { useId, useState, type ChangeEvent } from 'react';
import type { UseFormRegisterReturn } from 'react-hook-form';

import { FormAlert } from '@/components/feedback/FormAlert';
import { TextField } from '@/components/ui/Field';
import { toProblem, type FormProblem } from '@/lib/forms';

import { uploadImage } from '../api';
import type { MediaPurpose } from '../types';

type FieldError = { message?: string } | undefined;

/**
 * An image of a catalog master: its https address and Cloudinary public id (the API stores
 * both). With `upload`, a file can also be sent through the signed direct upload, which fills
 * both fields.
 */
export function ImageFields({
  legend,
  url,
  publicId,
  errors,
  preview,
  disabled = false,
  upload,
}: {
  legend: string;
  url: UseFormRegisterReturn;
  publicId: UseFormRegisterReturn;
  errors?: { url?: FieldError; publicId?: FieldError };
  preview: string;
  disabled?: boolean;
  upload?: {
    purpose: MediaPurpose;
    entityId?: string;
    onUploaded: (image: { url: string; publicId: string }) => void;
  };
}) {
  const fileId = useId();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<FormProblem | null>(null);

  const onFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file === undefined || upload === undefined) return;
    setBusy(true);
    setProblem(null);
    try {
      upload.onUploaded(await uploadImage(file, upload.purpose, upload.entityId));
    } catch (error) {
      setProblem(toProblem(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <fieldset className="space-y-3" disabled={disabled}>
      <legend className="mb-2 text-sm font-semibold text-ink-900">{legend}</legend>
      <div className="flex flex-wrap items-start gap-4">
        {/^https:\/\//.test(preview) ? (
          <img
            src={preview}
            alt={`${legend} preview`}
            className="h-24 w-24 rounded-sm border border-line-200 object-cover"
          />
        ) : (
          <span
            aria-hidden="true"
            className="inline-flex h-24 w-24 items-center justify-center rounded-sm border border-dashed border-line-400 bg-stone-100 text-xs text-ink-600"
          >
            No image
          </span>
        )}
        <div className="min-w-0 flex-1 space-y-3">
          <TextField
            label={`${legend} address`}
            type="url"
            inputMode="url"
            placeholder="https://"
            error={errors?.url?.message}
            {...url}
          />
          <TextField
            label={`${legend} public id`}
            hint="The Cloudinary public id of the image (filled in by an upload)."
            error={errors?.publicId?.message}
            {...publicId}
          />
          {upload !== undefined && (
            <div>
              <label
                htmlFor={fileId}
                className="inline-flex min-h-9 cursor-pointer items-center rounded-sm border border-wine-700 px-4 text-xs font-medium uppercase tracking-label text-wine-700 hover:bg-wine-50"
              >
                {busy ? 'Uploading…' : `Upload ${legend.toLowerCase()}`}
              </label>
              <input
                id={fileId}
                type="file"
                accept="image/*"
                className="sr-only"
                disabled={busy || disabled}
                onChange={(event) => void onFile(event)}
              />
            </div>
          )}
          <FormAlert problem={problem} />
        </div>
      </div>
    </fieldset>
  );
}
