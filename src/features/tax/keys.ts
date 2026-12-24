/** Query keys of GST & tax; they start with `admin` so signing out clears them. */
export const taxKeys = {
  all: () => ['admin', 'tax'] as const,
  rates: () => ['admin', 'tax', 'rates'] as const,
  rateList: (query: object) => ['admin', 'tax', 'rates', 'list', query] as const,
  /** Active rates for pickers (HSN default, assignment, shipping). */
  rateOptions: () => ['admin', 'tax', 'rates', 'options'] as const,
  hsn: () => ['admin', 'tax', 'hsn'] as const,
  hsnList: (query: object) => ['admin', 'tax', 'hsn', 'list', query] as const,
  hsnOptions: () => ['admin', 'tax', 'hsn', 'options'] as const,
  assignments: () => ['admin', 'tax', 'assignments'] as const,
  assignmentList: (query: object) => ['admin', 'tax', 'assignments', 'list', query] as const,
  settings: () => ['admin', 'tax', 'settings'] as const,
  targets: (type: string, q: string) => ['admin', 'tax', 'targets', type, q] as const,
};
