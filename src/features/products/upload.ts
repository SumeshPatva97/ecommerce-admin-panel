/**
 * Product image upload (BACKEND_STRUCTURE.md §17): the API signs, the browser posts the file
 * straight to Cloudinary with exactly the signed parameters, then the API attaches the public id.
 *
 * Without a configured image service the API answers with a clearly marked mock signature
 * (`mock: true`, an `example.invalid` upload address). Nothing can be uploaded then; the screen
 * attaches the issued public id as a placeholder so the rest of the editor can be tried locally.
 */
import { getUploadSignature } from './api';
import type { UploadSignature } from './types';

export class UploadProblem extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'UploadProblem';
  }
}

const extensionOf = (name: string): string => name.split('.').pop()?.toLowerCase() ?? '';

/** Checks the file against the limits the API sent with the signature. */
export function checkFile(file: File, signature: UploadSignature): string | null {
  if (file.size > signature.maxFileSizeBytes) {
    const mb = Math.round(signature.maxFileSizeBytes / (1024 * 1024));
    return `The file is larger than ${mb} MB.`;
  }
  const allowed = signature.allowedFormats.map((f) => f.toLowerCase());
  const extension = extensionOf(file.name);
  const allowedExtension =
    allowed.includes(extension) || (extension === 'jpeg' && allowed.includes('jpg'));
  if (allowed.length > 0 && !allowedExtension) {
    return `Use one of these formats: ${allowed.join(', ')}.`;
  }
  return null;
}

export type UploadResult = { publicId: string; mock: boolean };

/** Signs, checks and uploads one file; returns the public id to attach. */
export async function uploadProductImage(productId: string, file: File): Promise<UploadResult> {
  const signature = await getUploadSignature(productId, file.name);
  const problem = checkFile(file, signature);
  if (problem !== null) throw new UploadProblem(problem);
  if (signature.mock) return { publicId: signature.publicId, mock: true };

  const form = new FormData();
  for (const [key, value] of Object.entries(signature.uploadParams)) {
    form.append(key, String(value));
  }
  form.append('file', file);
  let response: Response;
  try {
    response = await fetch(signature.uploadUrl, { method: 'POST', body: form });
  } catch {
    throw new UploadProblem('The image could not be uploaded. Check your connection and retry.');
  }
  const body = (await response.json().catch(() => undefined)) as
    { public_id?: string; error?: { message?: string } } | undefined;
  if (!response.ok) {
    throw new UploadProblem(
      body?.error?.message !== undefined
        ? `The image service refused the file: ${body.error.message}`
        : 'The image service refused the file.',
    );
  }
  return { publicId: body?.public_id ?? signature.publicId, mock: false };
}
