import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { IDS, productsApi, renderProductPages, requireReauthOnce } from '../msw/productsApi';
import { callsTo, requests } from '../msw/server';
import { catalogManager, signedIn } from '../msw/session';

type User = ReturnType<typeof renderProductPages>['user'];

const at = '2026-12-20T10:00:00.000Z';

afterEach(() => vi.restoreAllMocks());

async function confirmPassword(user: User) {
  const dialog = await screen.findByRole('dialog', { name: 'Confirm it is you' });
  await user.type(within(dialog).getByLabelText(/^password/i), 'right one');
  await user.click(within(dialog).getByRole('button', { name: 'Confirm' }));
}

describe('basics and details', () => {
  it('saves the basics with a stale-write guard', async () => {
    signedIn();
    productsApi();
    const { user } = renderProductPages(`/products/${IDS.jhumka}`);
    const name = await screen.findByLabelText('Name');
    expect(screen.getByRole('link', { name: 'Basics' })).toHaveAttribute('aria-current', 'page');
    await user.clear(name);
    await user.type(name, 'Kundan Pearl Jhumkas Gold');
    await user.click(screen.getByLabelText('Featured'));
    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByText('Saved.')).toBeInTheDocument();
    const [patch] = callsTo('PATCH', `/admin/products/${IDS.jhumka}`);
    expect(patch?.body).toMatchObject({
      name: 'Kundan Pearl Jhumkas Gold',
      slug: 'kundan-pearl-jhumkas',
      isFeatured: true,
      description: null,
      expectedUpdatedAt: at,
    });
    expect(
      screen.getByRole('heading', { level: 1, name: 'Kundan Pearl Jhumkas Gold' }),
    ).toBeInTheDocument();
  });

  it('reloads and explains when someone else saved first', async () => {
    signedIn();
    const { products } = productsApi();
    const { user } = renderProductPages(`/products/${IDS.jhumka}?tab=seo`);
    const title = await screen.findByLabelText(/^page title/i);
    const jhumka = products.find((p) => p.id === IDS.jhumka);
    if (jhumka === undefined) throw new Error('seed');
    jhumka.audit.updatedAt = '2026-12-21T08:00:00.000Z';
    jhumka.seo = { title: 'Changed elsewhere', description: null };
    await user.type(title, 'Jhumkas online');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText(/someone else changed this meanwhile/i)).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByLabelText(/^page title/i)).toHaveValue('Changed elsewhere'),
    );
  });

  it('asks for the password again when the API wants it, then saves', async () => {
    signedIn();
    productsApi();
    requireReauthOnce();
    const { user } = renderProductPages(`/products/${IDS.jhumka}?tab=pricing`);
    const hsn = await screen.findByLabelText(/^hsn code/i);
    expect(screen.getByText(/GST that applies/)).toHaveTextContent('3.00%');
    await user.clear(hsn);
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await confirmPassword(user);
    expect(await screen.findByText('Saved.')).toBeInTheDocument();
    expect(callsTo('PATCH', `/admin/products/${IDS.jhumka}`)).toHaveLength(2);
    expect(callsTo('PATCH', `/admin/products/${IDS.jhumka}`)[1]?.body).toMatchObject({
      hsnCode: null,
    });
    expect(screen.getByText(/No GST rate applies yet/)).toBeInTheDocument();
  });

  it('marks required attributes of the category and saves chosen values', async () => {
    signedIn();
    productsApi();
    const { user } = renderProductPages(`/products/${IDS.jhumka}?tab=category`);
    const material = await screen.findByRole('group', { name: /material/i });
    expect(within(material).getByText('Required')).toBeInTheDocument();
    await user.click(await within(material).findByLabelText('Brass'));
    await user.click(screen.getByRole('button', { name: 'Save attributes' }));
    expect(await screen.findAllByText('Saved.')).not.toHaveLength(0);
    expect(callsTo('PATCH', `/admin/products/${IDS.jhumka}`)[0]?.body).toEqual({
      attributeValueIds: [IDS.brass],
      expectedUpdatedAt: at,
    });
  });

  it('is read-only without products.update', async () => {
    signedIn(catalogManager, ['products.view']);
    productsApi();
    renderProductPages(`/products/${IDS.necklace}?tab=variants`);
    await screen.findByRole('table', { name: 'Variants' });
    expect(screen.getByText('You can see this product but not change it.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^edit/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Generate variants' })).not.toBeInTheDocument();
  });

  it('shows the not-found page for an unknown product', async () => {
    signedIn();
    productsApi();
    renderProductPages('/products/99999999-0000-4000-8000-000000000000');
    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent(/not found/i);
  });
});

describe('variants', () => {
  it('saves only the changed fields of a variant', async () => {
    signedIn();
    productsApi();
    const { user } = renderProductPages(`/products/${IDS.jhumka}?tab=variants`);
    await user.click(await screen.findByRole('button', { name: 'Edit Kundan Pearl Jhumkas' }));
    const form = screen.getByRole('region', { name: 'Edit Kundan Pearl Jhumkas' });
    const price = within(form).getByLabelText(/^selling price/i);
    await user.clear(price);
    await user.type(price, '1399');
    await user.click(within(form).getByRole('button', { name: 'Save variant' }));
    expect(await screen.findByText('Variant KPJ-001 saved.')).toBeInTheDocument();
    expect(callsTo('PATCH', `/admin/product-variants/${IDS.jhumkaVariant}`)[0]?.body).toEqual({
      sellingPrice: '1399',
      expectedUpdatedAt: at,
    });
    expect(
      within(screen.getByRole('table', { name: 'Variants' })).getByText('₹1,399'),
    ).toBeVisible();
  });

  it('generates variants from a preview with an edited SKU', async () => {
    signedIn();
    productsApi();
    const { user } = renderProductPages(`/products/${IDS.anklet}?tab=variants`);
    const card = await screen.findByRole('region', { name: 'Generate variants' });
    await user.click(await within(card).findByLabelText('Size'));
    const sizes = await within(card).findByRole('group', { name: 'Size values' });
    await user.click(await within(sizes).findByLabelText('Small'));
    await user.click(within(sizes).getByLabelText('Medium'));
    expect(within(card).getByText('2 combinations')).toBeInTheDocument();
    await user.type(within(card).getByLabelText(/^mrp/i), '999');
    await user.type(within(card).getByLabelText(/^selling price/i), '899');
    await user.type(within(card).getByLabelText(/^sku start/i), 'ank');
    await user.click(within(card).getByRole('button', { name: 'Preview' }));

    const preview = await within(card).findByRole('table', { name: 'Preview of variants' });
    expect(within(preview).getByLabelText('SKU for Small')).toHaveValue('ANK-SMALL');
    const medium = within(preview).getByLabelText('SKU for Medium');
    await user.clear(medium);
    await user.type(medium, 'ank-m');
    await user.click(within(card).getByRole('button', { name: 'Create 2 variants' }));

    expect(await screen.findByText('2 variants created.')).toBeInTheDocument();
    const [previewCall, commitCall] = callsTo(
      'POST',
      `/admin/products/${IDS.anklet}/variants/generate`,
    );
    expect(previewCall?.body).toEqual({
      axes: [{ attributeId: IDS.size, valueIds: [IDS.small, IDS.medium] }],
      defaults: {
        mrp: '999',
        sellingPrice: '899',
        compareAtPrice: null,
        costPrice: null,
        weightGrams: null,
        status: 'ACTIVE',
      },
      skuBase: 'ANK',
    });
    expect(commitCall?.body).toMatchObject({
      previewToken: 'pvw_1',
      overrides: [{ combinationKey: IDS.medium, sku: 'ANK-M' }],
    });
    const table = await screen.findByRole('table', { name: 'Variants' });
    expect(within(table).getByText('ANK-M')).toBeInTheDocument();
    expect(within(table).getByText('ANK-SMALL')).toBeInTheDocument();
  });

  it('adds one variant by hand for the existing options', async () => {
    signedIn();
    productsApi();
    const { user } = renderProductPages(`/products/${IDS.necklace}?tab=variants`);
    await user.click(await screen.findByRole('button', { name: 'Add one variant' }));
    const form = screen.getByRole('region', { name: 'Add a variant' });
    await user.click(within(form).getByRole('button', { name: 'Add variant' }));
    expect(await within(form).findByText('Enter a SKU.')).toBeInTheDocument();
    await user.type(within(form).getByLabelText('SKU'), 'tn-gold-2');
    await user.type(within(form).getByLabelText(/^mrp/i), '2100');
    await user.type(within(form).getByLabelText(/^selling price/i), '1800');
    await user.click(within(form).getByRole('button', { name: 'Add variant' }));
    expect(await within(form).findByText('Choose a value for every option.')).toBeInTheDocument();
    const colour = within(form).getByLabelText('Colour');
    await within(colour).findByRole('option', { name: 'Gold' });
    await user.selectOptions(colour, IDS.gold);
    await user.click(within(form).getByRole('button', { name: 'Add variant' }));
    expect(await within(form).findByText('This combination already exists.')).toBeInTheDocument();
    expect(callsTo('POST', `/admin/products/${IDS.necklace}/variants`)[0]?.body).toMatchObject({
      sku: 'TN-GOLD-2',
      mrp: '2100',
      sellingPrice: '1800',
      attributeValueIds: [IDS.gold],
    });
  });

  it('deletes a variant after confirmation', async () => {
    signedIn();
    productsApi();
    const { user } = renderProductPages(`/products/${IDS.necklace}?tab=variants`);
    await user.click(await screen.findByRole('button', { name: 'Delete Silver' }));
    const dialog = screen.getByRole('dialog', { name: 'Delete Silver?' });
    await user.click(within(dialog).getByRole('button', { name: 'Delete variant' }));
    expect(await screen.findByText('Variant TN-SILVER deleted.')).toBeInTheDocument();
    expect(callsTo('DELETE', `/admin/product-variants/${IDS.necklaceSilver}`)).toHaveLength(1);
    await waitFor(() =>
      expect(
        within(screen.getByRole('table', { name: 'Variants' })).queryByText('TN-SILVER'),
      ).not.toBeInTheDocument(),
    );
  });
});

describe('images', () => {
  it('uploads in test mode when the server has no image service', async () => {
    signedIn();
    productsApi();
    const { user } = renderProductPages(`/products/${IDS.jhumka}?tab=images`);
    await user.click(await screen.findByRole('button', { name: 'Upload image' }));
    expect(await screen.findByText('Choose an image file.')).toBeInTheDocument();
    await user.upload(
      screen.getByLabelText('Image file'),
      new File(['jpeg'], 'jhumka.jpg', { type: 'image/jpeg' }),
    );
    await user.type(screen.getByLabelText('Alt text'), 'Gold jhumkas on a tray');
    await user.click(screen.getByRole('button', { name: 'Upload image' }));

    expect(await screen.findByText(/added in test mode/i)).toBeInTheDocument();
    expect(callsTo('POST', '/admin/media/upload-signature')[0]?.body).toEqual({
      purpose: 'PRODUCT_IMAGE',
      entityId: IDS.jhumka,
      fileName: 'jhumka.jpg',
    });
    expect(callsTo('POST', `/admin/products/${IDS.jhumka}/images`)[0]?.body).toEqual({
      images: [
        {
          publicId: `shop/products/${IDS.jhumka}/up1`,
          altText: 'Gold jhumkas on a tray',
          isPrimary: true,
        },
      ],
    });
    const list = await screen.findByRole('list', { name: 'Images in display order' });
    expect(within(list).getByText('Main image')).toBeInTheDocument();
  });

  it('uploads the file to the image service when one is set up', async () => {
    signedIn();
    productsApi({ media: 'live' });
    // jsdom files cannot pass through the test fetch with MSW (a Vitest limitation), so the
    // image service is answered here; every other request still goes to the mock API.
    const realFetch = globalThis.fetch;
    const sent: { url: string; fields: string[] }[] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      const url = input instanceof Request ? input.url : String(input);
      if (!url.startsWith('https://api.cloudinary.com/')) return realFetch(input, init);
      const form = init?.body as FormData;
      sent.push({ url, fields: [...form.keys()] });
      return Promise.resolve(
        Response.json({
          public_id: `${String(form.get('folder'))}/${String(form.get('public_id'))}`,
        }),
      );
    });
    const { user } = renderProductPages(`/products/${IDS.jhumka}?tab=images`);
    await user.upload(
      await screen.findByLabelText('Image file'),
      new File(['png'], 'side.png', { type: 'image/png' }),
    );
    await user.type(screen.getByLabelText('Alt text'), 'Side view');
    await user.click(screen.getByRole('button', { name: 'Upload image' }));
    expect(await screen.findByText('Image added.')).toBeInTheDocument();
    expect(sent).toEqual([
      {
        url: 'https://api.cloudinary.com/v1_1/democloud/image/upload',
        fields: [
          'api_key',
          'timestamp',
          'signature',
          'folder',
          'public_id',
          'allowed_formats',
          'file',
        ],
      },
    ]);
    expect(callsTo('POST', `/admin/products/${IDS.jhumka}/images`)[0]?.body).toMatchObject({
      images: [{ publicId: `shop/products/${IDS.jhumka}/up1`, altText: 'Side view' }],
    });
  });

  it('refuses a file type the server does not allow', async () => {
    signedIn();
    productsApi();
    const { user } = renderProductPages(`/products/${IDS.jhumka}?tab=images`);
    await user.upload(
      await screen.findByLabelText('Image file'),
      new File(['gif'], 'anim.gif', { type: 'image/gif' }),
    );
    await user.type(screen.getByLabelText('Alt text'), 'Animation');
    await user.click(screen.getByRole('button', { name: 'Upload image' }));
    expect(
      await screen.findByText('Use one of these formats: jpg, png, webp.'),
    ).toBeInTheDocument();
    expect(callsTo('POST', `/admin/products/${IDS.jhumka}/images`)).toHaveLength(0);
  });

  it('changes the main image, the order, and removes an image', async () => {
    signedIn();
    productsApi();
    const { user } = renderProductPages(`/products/${IDS.necklace}?tab=images`);
    await user.click(await screen.findByRole('button', { name: 'Make image 2 the main image' }));
    expect(await screen.findByText('Main image changed.')).toBeInTheDocument();
    expect(
      callsTo('PATCH', `/admin/products/${IDS.necklace}/images/${IDS.necklaceImage2}`)[0]?.body,
    ).toEqual({ isPrimary: true });

    await user.click(screen.getByRole('button', { name: 'Move image 2 up' }));
    expect(await screen.findByText('Order saved.')).toBeInTheDocument();
    expect(callsTo('PUT', `/admin/products/${IDS.necklace}/images/order`)[0]?.body).toEqual({
      imageIds: [IDS.necklaceImage2, IDS.necklaceImage],
    });

    await user.click(screen.getByRole('button', { name: 'Remove image 2' }));
    const dialog = screen.getByRole('dialog', { name: 'Remove this image?' });
    await user.click(within(dialog).getByRole('button', { name: 'Remove image' }));
    expect(await screen.findByText('Image removed.')).toBeInTheDocument();
    expect(
      callsTo('DELETE', `/admin/products/${IDS.necklace}/images/${IDS.necklaceImage}`),
    ).toHaveLength(1);
  });
});

describe('status', () => {
  it('shows why a product cannot be published yet', async () => {
    signedIn();
    productsApi();
    const { user } = renderProductPages(`/products/${IDS.jhumka}?tab=status`);
    expect(await screen.findByText(/At least one image/)).toHaveTextContent('Missing');
    await user.click(screen.getByRole('button', { name: 'Publish' }));
    const dialog = screen.getByRole('dialog', { name: 'Publish Kundan Pearl Jhumkas?' });
    await user.click(within(dialog).getByRole('button', { name: 'Publish' }));
    expect(
      await within(dialog).findByText('Add at least one image before publishing.'),
    ).toBeInTheDocument();
    expect(callsTo('PATCH', `/admin/products/${IDS.jhumka}/status`)[0]?.body).toEqual({
      status: 'ACTIVE',
    });
  });

  it('archives with a reason and unpublishes', async () => {
    signedIn();
    productsApi();
    const { user } = renderProductPages(`/products/${IDS.necklace}?tab=status`);
    await user.click(await screen.findByRole('button', { name: 'Unpublish' }));
    let dialog = screen.getByRole('dialog', { name: 'Unpublish Temple Necklace?' });
    await user.click(within(dialog).getByRole('button', { name: 'Unpublish' }));
    expect(await screen.findByText('Status changed to Inactive.')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Archive' }));
    dialog = screen.getByRole('dialog', { name: 'Archive Temple Necklace?' });
    await user.click(within(dialog).getByRole('button', { name: 'Archive' }));
    expect(within(dialog).getByText('Give a reason; it is kept in the audit log.')).toBeVisible();
    await user.type(within(dialog).getByLabelText('Reason'), 'Discontinued design');
    await user.click(within(dialog).getByRole('button', { name: 'Archive' }));
    expect(await screen.findByText('Status changed to Archived.')).toBeInTheDocument();
    expect(callsTo('PATCH', `/admin/products/${IDS.necklace}/status`).map((c) => c.body)).toEqual([
      { status: 'INACTIVE' },
      { status: 'ARCHIVED', reason: 'Discontinued design' },
    ]);
    expect(screen.getByRole('button', { name: 'Restore as draft' })).toBeInTheDocument();
  });

  it('deletes the product and goes back to the list', async () => {
    signedIn();
    productsApi();
    const { user, location } = renderProductPages(`/products/${IDS.jhumka}?tab=status`);
    await user.click(await screen.findByRole('button', { name: 'Delete product' }));
    const dialog = screen.getByRole('dialog', { name: 'Delete Kundan Pearl Jhumkas?' });
    const detailReads = () => requests.filter((r) => r === `/admin/products/${IDS.jhumka}`).length;
    const readsBefore = detailReads();
    await user.click(within(dialog).getByRole('button', { name: 'Delete product' }));
    await waitFor(() => expect(location()).toBe('/products'));
    expect(callsTo('DELETE', `/admin/products/${IDS.jhumka}`)).toHaveLength(1);
    expect(await screen.findByText('33 products')).toBeInTheDocument();
    // The deleted product is not fetched again (the live check saw a 404 from that).
    expect(detailReads()).toBe(readsBefore);
  });
});
