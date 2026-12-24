import { useState } from 'react';

import { saveBlob } from '@/lib/download';
import { toProblem, type FormProblem } from '@/lib/forms';

import { documentFilename, downloadOrderDocument } from './api';
import type { OrderInvoice } from './types';

/** Downloads a tax invoice or credit note of the order; one at a time. */
export function useDocumentDownload(orderId: string) {
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<FormProblem | null>(null);
  const download = async (invoice: OrderInvoice) => {
    setBusy(invoice.id);
    setProblem(null);
    try {
      const blob = await downloadOrderDocument(orderId, invoice.type, invoice.invoiceNumber);
      saveBlob(blob, documentFilename(invoice.invoiceNumber));
    } catch (error) {
      setProblem(toProblem(error));
    } finally {
      setBusy(null);
    }
  };
  return { busy, problem, download };
}
