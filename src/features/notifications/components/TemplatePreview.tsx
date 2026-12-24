import { previewDocument, previewSubject } from '../placeholders';

/**
 * How an email template looks, with `[name]` standing in for each placeholder. The API has no
 * preview endpoint, so it is drawn here: the body goes into a frame with an empty `sandbox`
 * (no scripts, no forms, no same-origin access) and a document policy that loads nothing. The
 * template's HTML never enters the admin page itself.
 */
export function EmailPreview({ subject, body }: { subject: string; body: string }) {
  return (
    <div className="space-y-3">
      <p className="text-sm">
        <span className="text-ink-600">Subject: </span>
        <span className="font-medium">{previewSubject(subject) || '—'}</span>
      </p>
      <iframe
        title="Email preview"
        sandbox=""
        referrerPolicy="no-referrer"
        srcDoc={previewDocument(body)}
        className="h-96 w-full border border-line-200 bg-white"
      />
      <p className="text-[13px] text-ink-600">
        Sample values are shown in brackets. Images and links do not load in the preview.
      </p>
    </div>
  );
}

/** WhatsApp text is shown as plain text: it must match the approved provider template. */
export function PlainTextBody({ text, label }: { text: string | null; label: string }) {
  if (text === null || text.trim() === '') return <p className="text-sm text-ink-600">No text.</p>;
  return (
    <pre
      aria-label={label}
      className="whitespace-pre-wrap break-words rounded-sm border border-line-200 bg-stone-100 p-3 font-mono text-sm"
    >
      {text}
    </pre>
  );
}
