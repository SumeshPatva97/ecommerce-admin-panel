import { useId, useState } from 'react';

import { FormAlert } from '@/components/feedback/FormAlert';
import { Button } from '@/components/ui/Button';
import { TextField } from '@/components/ui/Field';
import { cn } from '@/lib/cn';

import {
  BLOCK_KINDS,
  blocksToHtml,
  emptyBlock,
  htmlToBlocks,
  type BlockKind,
  type EditorBlock,
} from '../richText';
import { ImagePreview, UploadButton } from './ImageInputs';
import { RichTextPreview } from './RichTextPreview';

const areaClasses =
  'w-full rounded-sm border border-line-400 bg-white p-3 font-body text-base text-ink-900 disabled:bg-stone-100';
const kindLabel = (kind: BlockKind) => BLOCK_KINDS.find((k) => k.value === kind)?.label ?? kind;

/**
 * A simple structured editor for rich text. It keeps the HTML the API stores (`value`) and shows
 * it as blocks (headings, paragraphs, lists, quotes, images) that write only the tags the API
 * and the storefront accept. HTML the blocks cannot hold (a table) opens in the HTML view, where
 * it is edited as plain text. The preview is rebuilt safely, never injected.
 */
export function RichTextEditor({
  label,
  value,
  onChange,
  error,
  disabled = false,
  canUpload = false,
}: {
  label: string;
  value: string;
  onChange: (html: string) => void;
  error?: string;
  disabled?: boolean;
  /** Image upload with purpose CMS (needs cms.update). */
  canUpload?: boolean;
}) {
  const htmlId = useId();
  const [initial] = useState(() => htmlToBlocks(value));
  const [mode, setMode] = useState<'blocks' | 'html'>(initial.lossless ? 'blocks' : 'html');
  const [blocks, setBlocks] = useState<EditorBlock[]>(() =>
    initial.lossless && initial.blocks.length > 0 ? initial.blocks : [emptyBlock('p')],
  );
  const [addKind, setAddKind] = useState<BlockKind>('p');
  const [preview, setPreview] = useState(false);
  const [notice, setNotice] = useState<string | null>(
    initial.lossless
      ? null
      : 'This content has parts the block editor cannot keep, such as a table. Edit it as HTML.',
  );

  const commit = (next: EditorBlock[]) => {
    setBlocks(next);
    onChange(blocksToHtml(next));
  };
  const change = (index: number, block: EditorBlock) =>
    commit(blocks.map((b, i) => (i === index ? block : b)));
  const move = (index: number, by: -1 | 1) => {
    const next = [...blocks];
    const [moved] = next.splice(index, 1);
    if (moved === undefined) return;
    next.splice(index + by, 0, moved);
    commit(next);
  };
  const remove = (index: number) => {
    const next = blocks.filter((_, i) => i !== index);
    commit(next.length > 0 ? next : [emptyBlock('p')]);
  };
  const setKind = (index: number, kind: BlockKind) => {
    const block = blocks[index];
    if (block === undefined) return;
    if (kind === 'img') change(index, { id: block.id, kind, src: '', alt: '' });
    else change(index, { id: block.id, kind, text: block.kind === 'img' ? block.alt : block.text });
  };

  const showBlocks = () => {
    const read = htmlToBlocks(value);
    if (!read.lossless) {
      setNotice(
        'This HTML has parts the block editor cannot keep, such as a table. Stay in the HTML view to keep them.',
      );
      return;
    }
    setNotice(null);
    setBlocks(read.blocks.length > 0 ? read.blocks : [emptyBlock('p')]);
    setMode('blocks');
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-sm font-semibold text-ink-900">{label}</h3>
        <div className="flex flex-wrap gap-2" role="group" aria-label={`${label} view`}>
          <Button
            size="sm"
            variant={mode === 'blocks' ? 'primary' : 'secondary'}
            aria-pressed={mode === 'blocks'}
            onClick={mode === 'blocks' ? undefined : showBlocks}
          >
            Blocks
          </Button>
          <Button
            size="sm"
            variant={mode === 'html' ? 'primary' : 'secondary'}
            aria-pressed={mode === 'html'}
            onClick={() => {
              setNotice(null);
              setMode('html');
            }}
          >
            HTML
          </Button>
          <Button
            size="sm"
            variant="ghost"
            aria-pressed={preview}
            onClick={() => setPreview((v) => !v)}
          >
            {preview ? 'Hide preview' : 'Show preview'}
          </Button>
        </div>
      </div>
      {notice !== null && <FormAlert tone="info">{notice}</FormAlert>}

      {mode === 'html' ? (
        <div>
          <label htmlFor={htmlId} className="mb-1.5 block text-sm font-medium text-ink-900">
            {label} HTML
          </label>
          <textarea
            id={htmlId}
            rows={14}
            value={value}
            disabled={disabled}
            spellCheck={false}
            aria-invalid={error !== undefined ? true : undefined}
            aria-describedby={`${htmlId}-hint`}
            onChange={(event) => onChange(event.target.value)}
            className={cn(areaClasses, 'font-mono text-sm')}
          />
          <p id={`${htmlId}-hint`} className="mt-1.5 text-[13px] text-ink-600">
            Allowed: p, h2–h4, ul, ol, li, strong, em, a, br, blockquote, tables and images from
            res.cloudinary.com. Anything else is removed when the page is saved.
          </p>
        </div>
      ) : (
        <>
          <p className="text-[13px] text-ink-600">
            Formatting inside a text: **bold**, *italic*, [link words](/path). In a paragraph, a
            blank line starts a new paragraph. In a list, each line is one item.
          </p>
          <ol className="space-y-4" aria-label={`${label} blocks`}>
            {blocks.map((block, index) => (
              <li key={block.id}>
                <BlockEditor
                  number={index + 1}
                  block={block}
                  first={index === 0}
                  last={index === blocks.length - 1}
                  disabled={disabled}
                  canUpload={canUpload}
                  onChange={(next) => change(index, next)}
                  onKind={(kind) => setKind(index, kind)}
                  onMove={(by) => move(index, by)}
                  onRemove={() => remove(index)}
                />
              </li>
            ))}
          </ol>
          {!disabled && (
            <div className="flex flex-wrap items-end gap-3">
              <label className="flex flex-col gap-1 text-sm">
                New block
                <select
                  value={addKind}
                  onChange={(event) => setAddKind(event.target.value as BlockKind)}
                  className="h-11 rounded-sm border border-line-400 bg-white px-3 text-sm"
                >
                  {BLOCK_KINDS.map((kind) => (
                    <option key={kind.value} value={kind.value}>
                      {kind.label}
                    </option>
                  ))}
                </select>
              </label>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => commit([...blocks, emptyBlock(addKind)])}
              >
                Add block
              </Button>
            </div>
          )}
        </>
      )}
      {error !== undefined && <p className="text-[13px] text-danger-600">{error}</p>}
      {preview && <RichTextPreview html={value} label={`${label} preview`} />}
    </div>
  );
}

function BlockEditor({
  number,
  block,
  first,
  last,
  disabled,
  canUpload,
  onChange,
  onKind,
  onMove,
  onRemove,
}: {
  number: number;
  block: EditorBlock;
  first: boolean;
  last: boolean;
  disabled: boolean;
  canUpload: boolean;
  onChange: (block: EditorBlock) => void;
  onKind: (kind: BlockKind) => void;
  onMove: (by: -1 | 1) => void;
  onRemove: () => void;
}) {
  const id = useId();
  const name = `block ${number}`;
  return (
    <fieldset className="border border-line-200 bg-white p-4" disabled={disabled}>
      <legend className="px-1 text-sm font-semibold text-ink-900">Block {number}</legend>
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <label className="flex flex-col gap-1 text-sm">
          Type
          <select
            value={block.kind}
            onChange={(event) => onKind(event.target.value as BlockKind)}
            className="h-11 rounded-sm border border-line-400 bg-white px-3 text-sm"
          >
            {BLOCK_KINDS.map((kind) => (
              <option key={kind.value} value={kind.value}>
                {kind.label}
              </option>
            ))}
          </select>
        </label>
        <span className="flex flex-wrap gap-1">
          <Button
            variant="ghost"
            size="sm"
            aria-label={`Move ${name} up`}
            disabled={first}
            onClick={() => onMove(-1)}
          >
            Up
          </Button>
          <Button
            variant="ghost"
            size="sm"
            aria-label={`Move ${name} down`}
            disabled={last}
            onClick={() => onMove(1)}
          >
            Down
          </Button>
          <Button variant="ghost" size="sm" aria-label={`Remove ${name}`} onClick={onRemove}>
            Remove
          </Button>
        </span>
      </div>
      {block.kind === 'img' ? (
        <div className="flex flex-wrap items-start gap-4">
          <ImagePreview url={block.src} label={`Image of ${name}`} />
          <div className="min-w-0 flex-1 space-y-3">
            <TextField
              label="Image address"
              type="url"
              inputMode="url"
              required
              placeholder="https://res.cloudinary.com/…"
              hint="Only images on res.cloudinary.com are kept."
              value={block.src}
              onChange={(event) => onChange({ ...block, src: event.target.value })}
            />
            <TextField
              label="Alt text"
              required
              maxLength={200}
              value={block.alt}
              onChange={(event) => onChange({ ...block, alt: event.target.value })}
            />
            {canUpload && !disabled && (
              <UploadButton
                label="Upload image"
                purpose="CMS"
                onUploaded={(src) => onChange({ ...block, src })}
              />
            )}
          </div>
        </div>
      ) : (
        <div>
          <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-ink-900">
            {block.kind === 'ul' || block.kind === 'ol'
              ? 'Items, one per line'
              : `${kindLabel(block.kind)} text`}
          </label>
          <textarea
            id={id}
            rows={block.kind === 'p' || block.kind === 'ul' || block.kind === 'ol' ? 5 : 2}
            value={block.text}
            onChange={(event) => onChange({ ...block, text: event.target.value })}
            className={areaClasses}
          />
        </div>
      )}
    </fieldset>
  );
}
