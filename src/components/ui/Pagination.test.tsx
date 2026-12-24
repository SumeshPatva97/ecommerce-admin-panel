import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';

import { Pagination } from './Pagination';

const show = (page: number, totalPages: number) =>
  render(
    <MemoryRouter>
      <Pagination page={page} totalPages={totalPages} hrefFor={(n) => `/c/earrings?page=${n}`} />
    </MemoryRouter>,
  );

describe('Pagination', () => {
  it('renders nothing for a single page', () => {
    const { container } = show(1, 1);
    expect(container).toBeEmptyDOMElement();
  });

  it('has no Previous link on the first page and no Next link on the last', () => {
    const first = show(1, 14);
    expect(screen.queryByRole('link', { name: 'Previous' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Next' })).toHaveAttribute(
      'href',
      '/c/earrings?page=2',
    );
    first.unmount();
    show(14, 14);
    expect(screen.getByRole('link', { name: 'Previous' })).toHaveAttribute(
      'href',
      '/c/earrings?page=13',
    );
    expect(screen.queryByRole('link', { name: 'Next' })).not.toBeInTheDocument();
  });

  it('shows "Page X of Y", marks the current page and keeps the first and last page reachable', () => {
    show(7, 14);
    expect(screen.getByText('Page 7 of 14')).toBeInTheDocument();
    expect(screen.getByText('7', { selector: '[aria-current="page"]' })).toBeInTheDocument();
    for (const n of [1, 6, 8, 14]) {
      expect(screen.getByRole('link', { name: `Page ${n}` })).toHaveAttribute(
        'href',
        `/c/earrings?page=${n}`,
      );
    }
    expect(screen.queryByRole('link', { name: 'Page 3' })).not.toBeInTheDocument();
  });
});
