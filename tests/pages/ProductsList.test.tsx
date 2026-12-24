import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { IDS, productsApi, renderProductPages } from '../msw/productsApi';
import { callsTo, requests } from '../msw/server';
import { catalogManager, signedIn } from '../msw/session';

type User = ReturnType<typeof renderProductPages>['user'];

async function fillSimpleProduct(user: User, name: string) {
  await user.type(await screen.findByLabelText(/^name/i), name);
  const category = screen.getByLabelText('Category');
  await within(category).findByRole('option', { name: /jhumkas/i });
  await user.selectOptions(category, IDS.jhumkas);
  await user.type(screen.getByLabelText('SKU'), 'kpj-002');
  await user.type(screen.getByLabelText(/^mrp/i), '1999');
}

describe('product list', () => {
  it('lists products 30 a page and keeps filters in the address', async () => {
    signedIn();
    productsApi();
    const { user, location } = renderProductPages('/products');
    const table = await screen.findByRole('table', { name: 'Products' });
    expect(within(table).getAllByRole('row')).toHaveLength(31);
    expect(screen.getByText('34 products')).toBeInTheDocument();
    expect(within(table).getByRole('link', { name: 'Kundan Pearl Jhumkas' })).toHaveAttribute(
      'href',
      `/products/${IDS.jhumka}`,
    );
    expect(within(table).getByText('₹1,299 – ₹1,499')).toBeInTheDocument();
    expect(requests).toContain('/admin/products?limit=30&page=1');
    expect(screen.getByRole('link', { name: 'Next' })).toHaveAttribute('href', '/products?page=2');

    await user.selectOptions(screen.getByLabelText('Status'), 'ACTIVE');
    await waitFor(() => expect(location()).toBe('/products?status=ACTIVE'));
    expect(await screen.findByText('1 product')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Temple Necklace' })).toBeInTheDocument();

    await user.type(screen.getByLabelText('Search'), 'KPJ');
    await user.click(screen.getByRole('button', { name: 'Search' }));
    await waitFor(() => expect(location()).toBe('/products?status=ACTIVE&q=KPJ'));
    expect(await screen.findByText('No products match these filters')).toBeInTheDocument();
    expect(requests).toContain('/admin/products?limit=30&page=1&q=KPJ&status=ACTIVE');

    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    await waitFor(() => expect(location()).toBe('/products'));
    expect(await screen.findByText('34 products')).toBeInTheDocument();
  });

  it('reads filters, sort and page from the address and ignores unknown values', async () => {
    signedIn();
    productsApi();
    renderProductPages(`/products?categoryId=${IDS.earrings}&sort=name&page=2&status=BOGUS`);
    expect(await screen.findByText('32 products')).toBeInTheDocument();
    expect(requests).toContain(
      `/admin/products?categoryId=${IDS.earrings}&limit=30&page=2&sort=name`,
    );
    const category = screen.getByLabelText('Category');
    await within(category).findByRole('option', { name: /necklaces/i });
    expect(category).toHaveValue(IDS.earrings);
    expect(screen.getByLabelText('Sort')).toHaveValue('name');
    expect(screen.getByLabelText('Status')).toHaveValue('');
  });

  it('shows only what the role allows', async () => {
    signedIn(catalogManager, ['products.view']);
    productsApi();
    renderProductPages('/products');
    await screen.findByRole('table', { name: 'Products' });
    expect(screen.queryByRole('link', { name: 'New product' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Category')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Brand')).not.toBeInTheDocument();
    expect(requests.some((r) => r.startsWith('/admin/categories'))).toBe(false);
  });

  it('refuses the new-product page without products.create', async () => {
    signedIn(catalogManager, ['products.view']);
    productsApi();
    renderProductPages('/products/new');
    expect(
      await screen.findByRole('heading', { name: 'You do not have access to this page' }),
    ).toBeInTheDocument();
  });
});

describe('new product', () => {
  it('creates a simple product as a draft and opens its images', async () => {
    signedIn();
    productsApi();
    const { user, location } = renderProductPages('/products/new');
    await fillSimpleProduct(user, 'Pearl Drop Earrings');
    await user.type(screen.getByLabelText(/^selling price/i), '1499.5');
    await user.selectOptions(await screen.findByLabelText(/^brand/i), IDS.brand);
    await user.click(screen.getByRole('button', { name: 'Save as draft' }));

    await waitFor(() => expect(location()).toMatch(/^\/products\/[0-9a-f-]{36}\?tab=images$/));
    const [post] = callsTo('POST', '/admin/products');
    expect(post?.body).toEqual({
      productType: 'SIMPLE',
      name: 'Pearl Drop Earrings',
      categoryId: IDS.jhumkas,
      brandId: IDS.brand,
      shortDescription: null,
      hsnCode: null,
      status: 'DRAFT',
      variant: {
        sku: 'KPJ-002',
        barcode: null,
        mrp: '1999',
        sellingPrice: '1499.5',
        compareAtPrice: null,
        costPrice: null,
        weightGrams: null,
        status: 'ACTIVE',
      },
    });
    expect(await screen.findByText('Product saved as a draft.')).toBeInTheDocument();
    expect(screen.getByText('Add at least one image before publishing.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Pearl Drop Earrings' })).toBeVisible();
  });

  it('checks prices before sending', async () => {
    signedIn();
    productsApi();
    const { user } = renderProductPages('/products/new');
    await fillSimpleProduct(user, 'Pearl Drop Earrings');
    await user.type(screen.getByLabelText(/^selling price/i), '2500');
    await user.click(screen.getByRole('button', { name: 'Save as draft' }));
    expect(
      await screen.findByText('Selling price cannot be more than the MRP.'),
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/^selling price/i)).toHaveAttribute('aria-invalid', 'true');
    expect(callsTo('POST', '/admin/products')).toHaveLength(0);
  });

  it('warns about a taken name early and shows the API refusal on the field', async () => {
    signedIn();
    productsApi();
    const { user } = renderProductPages('/products/new');
    await fillSimpleProduct(user, 'Kundan Pearl Jhumkas');
    expect(
      await screen.findByText('“Kundan Pearl Jhumkas” already uses this name in this category.'),
    ).toBeInTheDocument();
    await user.type(screen.getByLabelText(/^selling price/i), '1499');
    await user.click(screen.getByRole('button', { name: 'Save as draft' }));
    expect(
      await screen.findByText(
        'A product named "Kundan Pearl Jhumkas" already exists in this category.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/^name/i)).toHaveAttribute('aria-invalid', 'true');
  });

  it('creates a product with variants and opens the Variants tab', async () => {
    signedIn();
    productsApi();
    const { user, location } = renderProductPages('/products/new');
    await user.click(await screen.findByLabelText(/with variants/i));
    expect(screen.queryByLabelText('SKU')).not.toBeInTheDocument();
    await user.type(screen.getByLabelText(/^name/i), 'Layered Choker');
    const category = screen.getByLabelText('Category');
    await within(category).findByRole('option', { name: /necklaces/i });
    await user.selectOptions(category, IDS.necklaces);
    await user.click(screen.getByRole('button', { name: 'Save as draft' }));
    await waitFor(() => expect(location()).toMatch(/\?tab=variants$/));
    expect(callsTo('POST', '/admin/products')[0]?.body).toMatchObject({
      productType: 'VARIABLE',
      name: 'Layered Choker',
      status: 'DRAFT',
    });
    expect(
      await screen.findByText('Generate or add variants before publishing.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Generate variants' })).toBeInTheDocument();
  });
});
