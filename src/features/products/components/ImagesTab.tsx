import { useId, useRef, useState, type FormEvent } from 'react';

import { ConfirmDialog } from '@/components/admin/ConfirmDialog';
import { Card } from '@/components/admin/Layout';
import { FormAlert } from '@/components/feedback/FormAlert';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { CheckboxField, SelectField, TextField } from '@/components/ui/Field';
import { ReauthCancelled, useReauth } from '@/features/auth';
import { toProblem, type FormProblem } from '@/lib/forms';
import { usePermission } from '@/lib/permissions';

import { addImages, deleteImage, reorderImages, updateImage } from '../api';
import { useProductCache } from '../hooks';
import type { AdminProduct, ProductImage } from '../types';
import { UploadProblem, uploadProductImage } from '../upload';
import type { Notice } from './ProductBits';

const MAX_IMAGES = 30;

/** Images tab: upload (signed direct upload), alt text, main image, order, remove. */
export function ImagesTab({ product }: { product: AdminProduct }) {
  const canUpdate = usePermission('products.update');
  const withReauth = useReauth();
  const cache = useProductCache();
  const [notice, setNotice] = useState<Notice>(null);
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState<ProductImage | null>(null);
  const images = [...product.images].sort((a, b) => a.sortOrder - b.sortOrder);
  const variantName = (id: string | null) =>
    id === null ? null : (product.variants.find((v) => v.id === id)?.name ?? null);

  const act = async (operation: () => Promise<unknown>, done: string) => {
    setBusy(true);
    setNotice(null);
    try {
      await withReauth(operation);
      await cache.refresh(product.id);
      setNotice({ tone: 'success', text: done });
    } catch (error) {
      if (!(error instanceof ReauthCancelled)) {
        setNotice({ tone: 'error', text: toProblem(error).message });
      }
    } finally {
      setBusy(false);
    }
  };
  const move = (index: number, by: -1 | 1) => {
    const ids = images.map((i) => i.id);
    const [moved] = ids.splice(index, 1);
    if (moved === undefined) return;
    ids.splice(index + by, 0, moved);
    void act(() => reorderImages(product.id, ids), 'Order saved.');
  };

  return (
    <div className="max-w-5xl space-y-6">
      {notice !== null && <FormAlert tone={notice.tone}>{notice.text}</FormAlert>}
      <Card title={`Images (${images.length} of ${MAX_IMAGES})`}>
        {images.length === 0 ? (
          <p className="text-sm text-ink-600">
            No images yet. A product needs at least one image before it can be published.
          </p>
        ) : (
          <ol className="divide-y divide-line-200" aria-label="Images in display order">
            {images.map((image, index) => (
              <ImageRow
                key={image.id}
                image={image}
                position={index + 1}
                variantName={variantName(image.variantId)}
                product={product}
                canUpdate={canUpdate}
                busy={busy}
                isFirst={index === 0}
                isLast={index === images.length - 1}
                onMove={(by) => move(index, by)}
                onPrimary={() =>
                  void act(
                    () => updateImage(product.id, image.id, { isPrimary: true }),
                    'Main image changed.',
                  )
                }
                onSave={(body) =>
                  act(() => updateImage(product.id, image.id, body), 'Image details saved.')
                }
                onRemove={() => setRemoving(image)}
              />
            ))}
          </ol>
        )}
      </Card>
      {canUpdate && images.length < MAX_IMAGES && (
        <UploadCard product={product} onDone={setNotice} />
      )}
      {removing !== null && (
        <ConfirmDialog
          title="Remove this image?"
          consequences={[
            `“${removing.altText}” is taken off the product.`,
            removing.isPrimary
              ? 'The next image becomes the main image.'
              : 'The other images stay as they are.',
          ]}
          confirmLabel="Remove image"
          danger
          onClose={() => setRemoving(null)}
          onConfirm={async () => {
            await withReauth(() => deleteImage(product.id, removing.id));
            await cache.refresh(product.id);
            setNotice({ tone: 'success', text: 'Image removed.' });
          }}
        />
      )}
    </div>
  );
}

function ImageRow({
  image,
  position,
  variantName,
  product,
  canUpdate,
  busy,
  isFirst,
  isLast,
  onMove,
  onPrimary,
  onSave,
  onRemove,
}: {
  image: ProductImage;
  position: number;
  variantName: string | null;
  product: AdminProduct;
  canUpdate: boolean;
  busy: boolean;
  isFirst: boolean;
  isLast: boolean;
  onMove: (by: -1 | 1) => void;
  onPrimary: () => void;
  onSave: (body: { altText?: string; variantId?: string | null }) => Promise<void>;
  onRemove: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [altText, setAltText] = useState(image.altText);
  const [variantId, setVariantId] = useState(image.variantId ?? '');
  const [error, setError] = useState<string | null>(null);
  const label = `image ${position}`;

  const save = async (event: FormEvent) => {
    event.preventDefault();
    const text = altText.trim();
    if (text === '') {
      setError('Describe the image for people who cannot see it.');
      return;
    }
    const body: { altText?: string; variantId?: string | null } = {};
    if (text !== image.altText) body.altText = text;
    const nextVariant = variantId === '' ? null : variantId;
    if (nextVariant !== image.variantId) body.variantId = nextVariant;
    if (Object.keys(body).length > 0) await onSave(body);
    setEditing(false);
  };

  return (
    <li className="flex flex-wrap items-start gap-4 py-4">
      <img
        src={image.thumbUrl}
        alt={image.altText}
        width={96}
        height={96}
        loading="lazy"
        className="h-24 w-24 border border-line-200 object-cover"
      />
      <div className="min-w-0 flex-1 text-sm">
        {editing ? (
          <form onSubmit={(event) => void save(event)} noValidate className="space-y-3">
            <TextField
              label="Alt text"
              required
              maxLength={160}
              value={altText}
              error={error ?? undefined}
              onChange={(event) => {
                setAltText(event.target.value);
                setError(null);
              }}
            />
            {product.productType === 'VARIABLE' && product.variants.length > 0 && (
              <SelectField
                label="Shown for variant"
                value={variantId}
                onChange={(event) => setVariantId(event.target.value)}
              >
                <option value="">All variants</option>
                {product.variants.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name}
                  </option>
                ))}
              </SelectField>
            )}
            <div className="flex gap-3">
              <Button type="submit" size="sm" disabled={busy}>
                Save
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setAltText(image.altText);
                  setVariantId(image.variantId ?? '');
                  setEditing(false);
                }}
              >
                Cancel
              </Button>
            </div>
          </form>
        ) : (
          <>
            <p className="flex flex-wrap items-center gap-2">
              <span className="font-semibold">{position}.</span> {image.altText}
              {image.isPrimary && <Badge tone="info">Main image</Badge>}
            </p>
            {variantName !== null && <p className="text-ink-600">For {variantName}</p>}
            {image.width !== null && image.height !== null && (
              <p className="text-ink-600">
                {image.width} × {image.height}
                {image.format !== null ? ` · ${image.format}` : ''}
              </p>
            )}
          </>
        )}
      </div>
      {canUpdate && !editing && (
        <div className="flex flex-wrap gap-2">
          <Button
            variant="ghost"
            size="sm"
            disabled={busy || isFirst}
            aria-label={`Move ${label} up`}
            onClick={() => onMove(-1)}
          >
            Up
          </Button>
          <Button
            variant="ghost"
            size="sm"
            disabled={busy || isLast}
            aria-label={`Move ${label} down`}
            onClick={() => onMove(1)}
          >
            Down
          </Button>
          {!image.isPrimary && (
            <Button
              variant="secondary"
              size="sm"
              disabled={busy}
              aria-label={`Make ${label} the main image`}
              onClick={onPrimary}
            >
              Make main
            </Button>
          )}
          <Button
            variant="secondary"
            size="sm"
            disabled={busy}
            aria-label={`Edit ${label}`}
            onClick={() => setEditing(true)}
          >
            Edit
          </Button>
          <Button
            variant="ghost"
            size="sm"
            disabled={busy}
            aria-label={`Remove ${label}`}
            onClick={onRemove}
          >
            Remove
          </Button>
        </div>
      )}
    </li>
  );
}

function UploadCard({
  product,
  onDone,
}: {
  product: AdminProduct;
  onDone: (notice: Notice) => void;
}) {
  const withReauth = useReauth();
  const cache = useProductCache();
  const fileRef = useRef<HTMLInputElement>(null);
  const fileId = useId();
  const [file, setFile] = useState<File | null>(null);
  const [altText, setAltText] = useState('');
  const [variantId, setVariantId] = useState('');
  const [primary, setPrimary] = useState(product.images.length === 0);
  const [errors, setErrors] = useState<{ file?: string; altText?: string }>({});
  const [problem, setProblem] = useState<FormProblem | null>(null);
  const [uploading, setUploading] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const next: { file?: string; altText?: string } = {};
    if (file === null) next.file = 'Choose an image file.';
    if (altText.trim() === '') next.altText = 'Describe the image for people who cannot see it.';
    setErrors(next);
    if (file === null || Object.keys(next).length > 0) return;
    setProblem(null);
    setUploading(true);
    try {
      const uploaded = await withReauth(() => uploadProductImage(product.id, file));
      await withReauth(() =>
        addImages(product.id, [
          {
            publicId: uploaded.publicId,
            altText: altText.trim(),
            ...(variantId !== '' ? { variantId } : {}),
            ...(primary ? { isPrimary: true } : {}),
          },
        ]),
      );
      await cache.refresh(product.id);
      setFile(null);
      setAltText('');
      setVariantId('');
      setPrimary(false);
      if (fileRef.current !== null) fileRef.current.value = '';
      onDone(
        uploaded.mock
          ? {
              tone: 'info',
              text: 'Image added in test mode: the server has no image service set up, so the file itself was not uploaded and the picture will not show.',
            }
          : { tone: 'success', text: 'Image added.' },
      );
    } catch (error) {
      if (error instanceof ReauthCancelled) return;
      setProblem(
        error instanceof UploadProblem
          ? { message: error.message, requestId: null }
          : toProblem(error),
      );
    } finally {
      setUploading(false);
    }
  };

  return (
    <Card title="Add an image">
      <form onSubmit={(event) => void submit(event)} noValidate className="space-y-4">
        <FormAlert problem={problem} />
        <div>
          <label htmlFor={fileId} className="mb-1.5 block text-sm font-medium text-ink-900">
            Image file
          </label>
          <input
            ref={fileRef}
            id={fileId}
            type="file"
            accept="image/*"
            aria-invalid={errors.file !== undefined ? true : undefined}
            aria-describedby={`${fileId}-hint${errors.file !== undefined ? ` ${fileId}-error` : ''}`}
            onChange={(event) => {
              setFile(event.target.files?.[0] ?? null);
              setErrors((e) => ({ ...e, file: undefined }));
            }}
            className="block text-sm"
          />
          <p id={`${fileId}-hint`} className="mt-1.5 text-[13px] text-ink-600">
            Square photos of at least 800 px look best. The server tells the allowed formats and
            size.
          </p>
          {errors.file !== undefined && (
            <p id={`${fileId}-error`} className="mt-1.5 text-[13px] text-danger-600">
              {errors.file}
            </p>
          )}
        </div>
        <TextField
          label="Alt text"
          required
          maxLength={160}
          value={altText}
          hint="What the photo shows, for screen readers and search engines."
          error={errors.altText}
          onChange={(event) => {
            setAltText(event.target.value);
            setErrors((e) => ({ ...e, altText: undefined }));
          }}
        />
        {product.productType === 'VARIABLE' && product.variants.length > 0 && (
          <SelectField
            label="Shown for variant"
            value={variantId}
            onChange={(event) => setVariantId(event.target.value)}
          >
            <option value="">All variants</option>
            {product.variants.map((v) => (
              <option key={v.id} value={v.id}>
                {v.name}
              </option>
            ))}
          </SelectField>
        )}
        <CheckboxField
          label="Make it the main image"
          checked={primary}
          onChange={(event) => setPrimary(event.target.checked)}
        />
        <Button type="submit" size="sm" disabled={uploading}>
          {uploading ? 'Uploading…' : 'Upload image'}
        </Button>
      </form>
    </Card>
  );
}
