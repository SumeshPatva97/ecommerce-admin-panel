/**
 * The browser tab title of an admin page. React places the element in the document head. The
 * whole panel is `noindex,nofollow` (index.html), so there is nothing else to describe.
 */
export function PageTitle({ title }: { title: string }) {
  return <title>{`${title} · Admin`}</title>;
}
