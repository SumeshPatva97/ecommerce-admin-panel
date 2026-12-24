/**
 * Dashboard and reports (milestone AD-8): `GET /admin/dashboard/summary`, the 20 reports of
 * `GET /admin/reports/:reportKey`, export and the export status.
 */
export * from './api';
export {
  allLabel,
  findReport,
  optionsOf,
  REPORT_GROUPS,
  REPORTS,
  requiredPermissions,
  words,
  type FilterKey,
  type ReportDef,
  type ReportGroup,
} from './catalogue';
export { BarList, ColumnChart, type Bar } from './components/Charts';
export { DashboardPeriod, DashboardWidgets } from './components/Dashboard';
export {
  DASHBOARD_MAX_DAYS,
  presetRange,
  PRESETS,
  rangeText,
  readDashboardRange,
  type Preset,
} from './dashboardRange';
export { PrintStyles, ReportActions } from './components/ReportActions';
export { inputClass, ReportFilters } from './components/ReportFilters';
export { ReportChart, ReportExtras, ReportTable } from './components/ReportView';
export { filterSummary, filterValueText } from './summary';
export {
  formatAmount,
  formatChange,
  formatCount,
  formatDay,
  formatValue,
  periodLabel,
  visibleColumns,
} from './format';
export {
  accessOf,
  useDashboardSummary,
  useExportJob,
  usePermissionCheck,
  useReport,
  useReportAccess,
  useViewableReports,
  type ReportAccess,
} from './hooks';
export { reportKeys } from './keys';
export {
  checkValues,
  exportFilters,
  isRealDate,
  istToday,
  previousMonth,
  readReportQuery,
  shiftDate,
  valuesToParams,
  type FilterValues,
} from './query';
export * from './types';
