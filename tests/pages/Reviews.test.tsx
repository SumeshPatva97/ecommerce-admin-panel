import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import {
  CUSTOMERS,
  PRODUCTS,
  REVIEW_IDS,
  renderReviewPages,
  requireReauthOnce,
  reviewsApi,
} from '../msw/reviewsApi';
import { callsTo, requests } from '../msw/server';
import { catalogManager, signedIn } from '../msw/session';

type User = ReturnType<typeof renderReviewPages>['user'];

const card = (name: string) => screen.findByRole('article', { name });
const buttonNames = (el: HTMLElement) =>
  within(el)
    .queryAllByRole('button')
    .map((b) => b.textContent);

async function confirmPassword(user: User) {
  const dialog = await screen.findByRole('dialog', { name: 'Confirm it is you' });
  await user.type(within(dialog).getByLabelText(/^password/i), 'right one');
  await user.click(within(dialog).getByRole('button', { name: 'Confirm' }));
}

describe('review moderation', () => {
  it('shows the pending queue 25 a page with product, customer and order', async () => {
    signedIn();
    reviewsApi();
    const { user } = renderReviewPages('/reviews');
    const list = await screen.findByRole('list', { name: 'Reviews' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(25);
    expect(screen.getByText('26 reviews')).toBeInTheDocument();
    expect(requests).toContain('/admin/reviews?limit=25&page=1&status=PENDING');
    expect(screen.getByRole('link', { name: 'Pending' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Next' })).toHaveAttribute('href', '/reviews?page=2');

    const first = await card('Lovely earrings');
    expect(within(first).getByText('Rated 4 out of 5')).toBeInTheDocument();
    expect(within(first).getByText('Pending')).toBeInTheDocument();
    expect(within(first).getByRole('link', { name: 'Gold Earrings' })).toHaveAttribute(
      'href',
      `/products/${PRODUCTS.earrings.id}`,
    );
    expect(within(first).getByRole('link', { name: 'Meera Iyer' })).toHaveAttribute(
      'href',
      `/customers/${CUSTOMERS.meera.id}`,
    );
    expect(within(first).getByText('meera@example.com')).toBeInTheDocument();
    expect(within(first).getByRole('link', { name: 'ORD-261212-00002' })).toHaveAttribute(
      'href',
      '/orders?q=ORD-261212-00002',
    );
    expect(first).toHaveTextContent('Gold / Small');
    // Customer text is shown as typed, never as markup.
    expect(first).toHaveTextContent('These earrings are <b>not bold</b>');
    expect(first.querySelector('b')).toBeNull();
    expect(first).not.toHaveTextContent('The ending sentence');
    const more = within(first).getByRole('button', { name: 'Show full review' });
    await user.click(more);
    expect(first).toHaveTextContent('The ending sentence is only visible after expanding.');
    expect(within(first).getByRole('button', { name: 'Show less' })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    expect(buttonNames(first)).toEqual(['Show less', 'Approve', 'Reject', 'Delete']);
    expect(await card('No title')).toBeInTheDocument();
  });

  it('switches status views and filters by rating and words, keeping them in the address', async () => {
    signedIn();
    reviewsApi();
    const { user, location } = renderReviewPages('/reviews');
    await screen.findByRole('list', { name: 'Reviews' });

    await user.click(screen.getByRole('link', { name: 'Approved' }));
    await waitFor(() => expect(location()).toBe('/reviews?status=APPROVED'));
    expect(await screen.findByText('3 reviews')).toBeInTheDocument();
    expect(buttonNames(await card('Perfect gift'))).toEqual(['Reject', 'Delete']);

    await user.selectOptions(screen.getByLabelText('Rating'), '5');
    await waitFor(() => expect(location()).toBe('/reviews?status=APPROVED&rating=5'));
    expect(await screen.findByText('2 reviews')).toBeInTheDocument();

    await user.type(screen.getByLabelText('Search'), 'g');
    await user.click(screen.getByRole('button', { name: 'Search' }));
    expect(await screen.findByText('Enter at least 2 characters.')).toBeVisible();
    await user.type(screen.getByLabelText('Search'), 'ift');
    await user.click(screen.getByRole('button', { name: 'Search' }));
    await waitFor(() => expect(location()).toBe('/reviews?status=APPROVED&rating=5&q=gift'));
    expect(await screen.findByText('1 review')).toBeInTheDocument();
    expect(requests).toContain('/admin/reviews?limit=25&page=1&q=gift&rating=5&status=APPROVED');

    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    await waitFor(() => expect(location()).toBe('/reviews?status=APPROVED'));
    expect(await screen.findByText('3 reviews')).toBeInTheDocument();

    await user.click(screen.getByRole('link', { name: 'Rejected' }));
    await waitFor(() => expect(location()).toBe('/reviews?status=REJECTED'));
    expect(buttonNames(await card('Spam link'))).toEqual(['Approve', 'Delete']);
    await user.click(screen.getByRole('link', { name: 'All' }));
    expect(await screen.findByText('31 reviews')).toBeInTheDocument();
  });

  it('limits the list to one product and back', async () => {
    signedIn();
    reviewsApi();
    const { user, location } = renderReviewPages('/reviews');
    const first = await card('Lovely earrings');
    await user.click(within(first).getByRole('link', { name: 'Only this product' }));
    await waitFor(() => expect(location()).toBe(`/reviews?productId=${PRODUCTS.earrings.id}`));
    expect(await screen.findByText('1 review')).toBeInTheDocument();
    expect(screen.getByText(/Showing reviews of one product/)).toBeInTheDocument();
    await user.click(screen.getByRole('link', { name: 'Show all products' }));
    await waitFor(() => expect(location()).toBe('/reviews'));
    expect(await screen.findByText('26 reviews')).toBeInTheDocument();
  });

  it('approves a review, which leaves the pending queue', async () => {
    signedIn();
    reviewsApi();
    const { user } = renderReviewPages('/reviews');
    await user.click(
      within(await card('Lovely earrings')).getByRole('button', { name: 'Approve' }),
    );
    expect(
      await screen.findByText('Review approved. It now shows on the product page.'),
    ).toBeInTheDocument();
    expect(callsTo('POST', `/admin/reviews/${REVIEW_IDS.long}/approve`)).toHaveLength(1);
    expect(await screen.findByText('25 reviews')).toBeInTheDocument();
    expect(screen.queryByRole('article', { name: 'Lovely earrings' })).not.toBeInTheDocument();
  });

  it('rejects a review with a reason', async () => {
    signedIn();
    reviewsApi();
    const { user } = renderReviewPages('/reviews');
    await user.click(within(await card('No title')).getByRole('button', { name: 'Reject' }));
    const dialog = await screen.findByRole('dialog', { name: 'Reject this review?' });
    await user.click(within(dialog).getByRole('button', { name: 'Reject review' }));
    expect(
      await within(dialog).findByText('Write a reason of at least 3 characters.'),
    ).toBeVisible();
    expect(within(dialog).getByLabelText('Reason')).toHaveAttribute('aria-invalid', 'true');
    expect(callsTo('POST', `/admin/reviews/${REVIEW_IDS.clasp}/reject`)).toHaveLength(0);

    await user.type(within(dialog).getByLabelText('Reason'), '  Not about the product ');
    await user.click(within(dialog).getByLabelText('The reason may be shared with the customer'));
    await user.click(within(dialog).getByRole('button', { name: 'Reject review' }));
    expect(
      await screen.findByText('Review rejected. It is not shown on the store.'),
    ).toBeInTheDocument();
    expect(callsTo('POST', `/admin/reviews/${REVIEW_IDS.clasp}/reject`)[0]?.body).toEqual({
      reason: 'Not about the product',
      shareWithCustomer: true,
    });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(await screen.findByText('25 reviews')).toBeInTheDocument();
  });

  it('deletes a review after confirmation', async () => {
    signedIn();
    reviewsApi();
    const { user } = renderReviewPages('/reviews?status=APPROVED');
    await user.click(within(await card('Perfect gift')).getByRole('button', { name: 'Delete' }));
    const dialog = await screen.findByRole('dialog', { name: 'Delete this review?' });
    expect(within(dialog).getByRole('button', { name: 'Cancel' })).toHaveFocus();
    await user.click(within(dialog).getByRole('button', { name: 'Delete review' }));
    expect(await screen.findByText('Review deleted.')).toBeInTheDocument();
    expect(callsTo('DELETE', `/admin/reviews/${REVIEW_IDS.approved}`)).toHaveLength(1);
    expect(await screen.findByText('2 reviews')).toBeInTheDocument();
  });

  it('reloads the list when another moderator was first', async () => {
    signedIn();
    const reviews = reviewsApi();
    const { user } = renderReviewPages('/reviews');
    const first = await card('Lovely earrings');
    reviews.find((r) => r.id === REVIEW_IDS.long)!.status = 'APPROVED';
    await user.click(within(first).getByRole('button', { name: 'Approve' }));
    expect(await screen.findByText(/This review changed meanwhile/)).toBeInTheDocument();
    expect(await screen.findByText('25 reviews')).toBeInTheDocument();
  });

  it('asks for the password again when the API wants it, then approves', async () => {
    signedIn();
    reviewsApi();
    requireReauthOnce();
    const { user } = renderReviewPages('/reviews');
    await user.click(
      within(await card('Lovely earrings')).getByRole('button', { name: 'Approve' }),
    );
    await confirmPassword(user);
    expect(
      await screen.findByText('Review approved. It now shows on the product page.'),
    ).toBeInTheDocument();
    expect(callsTo('POST', `/admin/reviews/${REVIEW_IDS.long}/approve`)).toHaveLength(2);
    expect(callsTo('POST', '/admin/auth/reauth')).toHaveLength(1);
  });

  it('is read-only without moderation permissions and links only with view permissions', async () => {
    signedIn(catalogManager, ['reviews.view']);
    reviewsApi();
    renderReviewPages('/reviews');
    const first = await card('Lovely earrings');
    expect(buttonNames(first)).toEqual(['Show full review']);
    expect(within(first).queryByRole('link', { name: 'Gold Earrings' })).toBeNull();
    expect(within(first).queryByRole('link', { name: 'Meera Iyer' })).toBeNull();
    expect(within(first).queryByRole('link', { name: 'ORD-261212-00002' })).toBeNull();
    expect(first).toHaveTextContent('Gold Earrings');
  });

  it('refuses the page without reviews.view', async () => {
    signedIn(catalogManager, ['products.view']);
    reviewsApi();
    renderReviewPages('/reviews');
    expect(
      await screen.findByRole('heading', { name: 'You do not have access to this page' }),
    ).toBeInTheDocument();
    expect(requests.some((r) => r.startsWith('/admin/reviews'))).toBe(false);
  });
});
