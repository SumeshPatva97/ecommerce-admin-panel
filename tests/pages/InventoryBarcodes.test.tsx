import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  IDS,
  inventoryApi,
  renderInventory,
  requireInventoryReauthOnce,
} from '../msw/inventoryApi';
import { callsTo, requests } from '../msw/server';
import { catalogManager, signedIn } from '../msw/session';

type User = ReturnType<typeof renderInventory>['user'];

afterEach(() => vi.restoreAllMocks());

async function scan(user: User, code: string) {
  await user.type(screen.getByLabelText(/^scan or enter sku/i), `${code}{Enter}`);
}

function catchDownloads() {
  const created = vi.fn((blob: Blob) => {
    void blob;
    return 'blob:labels';
  });
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: created, revokeObjectURL: vi.fn() }));
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
  return { created, click };
}

describe('barcodes and labels', () => {
  it('queues scanned variants and previews their labels', async () => {
    signedIn();
    inventoryApi();
    const { user } = renderInventory('/barcodes');
    await screen.findByLabelText(/^scan or enter sku/i);
    await scan(user, 'ear-meera-gld-s');
    expect(await screen.findByText('Added EAR-MEERA-GLD-S.')).toBeInTheDocument();
    await scan(user, 'EAR-MEERA-GLD-S');
    expect(await screen.findByText('EAR-MEERA-GLD-S: 2 copies.')).toBeInTheDocument();

    await user.type(screen.getByLabelText('Search by name'), 'tara');
    await user.click(screen.getByRole('button', { name: 'Search' }));
    const results = await screen.findByRole('list', { name: 'Search results' });
    expect(requests).toContain('/admin/inventory?limit=10&q=tara');
    await user.click(
      within(results).getByRole('button', { name: 'Add all variants of Tara Ring' }),
    );

    const queue = screen.getByRole('table', { name: 'Print queue' });
    expect(within(queue).getByText('All variants of this product')).toBeInTheDocument();
    await user.click(screen.getByLabelText('Selling price'));
    await user.click(screen.getByRole('button', { name: 'Preview' }));

    const preview = await screen.findByRole('region', { name: 'Label preview' });
    expect(within(preview).getByText(/3 labels/)).toBeInTheDocument();
    expect(
      within(preview).getByText(
        'EAR-MEERA-GLD-S: No barcode on file; the SKU is encoded and saved as the barcode when printed.',
      ),
    ).toBeInTheDocument();
    expect(within(preview).getByRole('img', { name: 'Barcode EAR-MEERA-GLD-S' })).toHaveAttribute(
      'src',
      expect.stringMatching(/^data:image\/svg\+xml/),
    );
    expect(callsTo('POST', '/admin/barcodes/preview')[0]?.body).toEqual({
      layout: 'THERMAL_50x25',
      items: [
        { variantId: IDS.meeraS, copies: 2 },
        { productId: IDS.tara, allVariants: true, copiesEach: 1 },
      ],
      fields: {
        productName: true,
        variantName: true,
        sku: true,
        mrp: true,
        sellingPrice: true,
        brandName: false,
      },
    });

    // Any change makes the preview out of date.
    await user.click(screen.getByRole('button', { name: 'Remove Tara Ring' }));
    expect(screen.queryByRole('region', { name: 'Label preview' })).not.toBeInTheDocument();
  });

  it('prints an A4 sheet from a start position', async () => {
    signedIn();
    const api = inventoryApi();
    const { created, click } = catchDownloads();
    const { user } = renderInventory('/barcodes?sku=EAR-MEERA-GLD-S,NCK-TEMPLE');
    const queue = await screen.findByRole('table', { name: 'Print queue' });
    await waitFor(() => expect(within(queue).getAllByRole('row')).toHaveLength(3));

    await user.click(screen.getByLabelText(/^a4 sheet/i));
    const startAt = screen.getByLabelText('Start at position');
    await user.clear(startAt);
    await user.type(startAt, '70');
    const copies = screen.getByLabelText('Copies of NCK-TEMPLE');
    await user.clear(copies);
    await user.type(copies, '0');
    await user.click(screen.getByRole('button', { name: 'Download PDF' }));
    expect(await screen.findByText('Enter a position from 1 to 65.')).toBeInTheDocument();
    expect(startAt).toHaveAccessibleDescription(/Enter a position from 1 to 65\./);
    expect(copies).toHaveAccessibleDescription('Enter a whole number from 1 to 500.');
    expect(callsTo('POST', '/admin/barcodes/labels')).toHaveLength(0);

    await user.clear(startAt);
    await user.type(startAt, '12');
    await user.clear(copies);
    await user.type(copies, '3');
    await user.click(screen.getByRole('button', { name: 'Download PDF' }));
    expect(await screen.findByText('The label PDF is downloading.')).toBeInTheDocument();
    expect(click).toHaveBeenCalledTimes(1);
    expect(created).toHaveBeenCalledTimes(1);
    expect(callsTo('POST', '/admin/barcodes/labels')[0]?.body).toEqual({
      layout: 'A4_SHEET_65',
      items: [
        { variantId: IDS.meeraS, copies: 1 },
        { variantId: IDS.templeStd, copies: 3 },
      ],
      fields: {
        productName: true,
        variantName: true,
        sku: true,
        mrp: true,
        sellingPrice: false,
        brandName: false,
      },
      startPosition: 12,
    });
    expect(api.variants.find((v) => v.variantId === IDS.meeraS)?.barcode).toBe('EAR-MEERA-GLD-S');
  });

  it('asks for the password before printing when the API wants it', async () => {
    signedIn();
    inventoryApi();
    requireInventoryReauthOnce();
    const { click } = catchDownloads();
    const { user } = renderInventory('/barcodes?sku=NCK-TEMPLE');
    const queue = await screen.findByRole('table', { name: 'Print queue' });
    await within(queue).findByText('NCK-TEMPLE');
    await user.click(screen.getByRole('button', { name: 'Download PDF' }));
    const dialog = await screen.findByRole('dialog', { name: 'Confirm it is you' });
    await user.type(within(dialog).getByLabelText(/^password/i), 'right one');
    await user.click(within(dialog).getByRole('button', { name: 'Confirm' }));
    await waitFor(() => expect(click).toHaveBeenCalledTimes(1));
    expect(callsTo('POST', '/admin/barcodes/labels')).toHaveLength(2);
    expect(callsTo('POST', '/admin/barcodes/labels')[1]?.body).not.toHaveProperty('startPosition');
  });

  it('lets a viewer preview but not print, and explains a missing search', async () => {
    signedIn(catalogManager, ['barcodes.view']);
    inventoryApi();
    const { user } = renderInventory('/barcodes');
    expect(
      await screen.findByText(/finding variants needs access to inventory/i),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText(/^scan or enter sku/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Download PDF' })).not.toBeInTheDocument();
    expect(screen.getByText('You can preview labels but not print them.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Preview' }));
    expect(await screen.findByText('Add at least one variant to the queue.')).toBeInTheDocument();
    expect(callsTo('POST', '/admin/barcodes/preview')).toHaveLength(0);
  });
});
