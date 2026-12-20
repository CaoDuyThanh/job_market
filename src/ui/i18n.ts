import type { Language } from './preferences';
import type { QueryGroup } from '../query/types';

export const messages = {
  en: {
    title: 'Job Market Explorer', subtitle: 'Explore anonymized job-market aggregates. Individual postings are not shown.',
    refresh: 'Refresh data', sample: 'Use synthetic sample', sourceUrl: 'Public Google Sheet URL',
    sourceHelp: 'Use a public sheet URL. The sheet remains independently accessible outside this dashboard.',
    localStatus: 'Local test data',
    loading: 'Loading CSV…', loaded: (count: number) => `${count.toLocaleString()} rows loaded.`,
    loadError: 'Data could not be loaded', invalidRows: (count: number) => `${count} invalid or duplicate row(s) skipped.`,
    createChart: 'Create chart', editChart: 'Edit chart', closeChart: 'Close chart', closeBuilder: 'Close chart builder',
    moveChart: 'Drag to move; open More chart actions for keyboard move controls.',
    chartMoved: (title: string, position: number) => `${title} moved to position ${position}.`,
    moveEarlier: 'Move earlier', moveLater: 'Move later', resizeChart: 'Resize chart', resizeHandle: 'Resize chart; use arrow keys', moreChartActions: 'More chart actions',
    larger: 'Larger', smaller: 'Smaller', chartSetup: 'Chart setup', chartTitle: 'Chart title', chartType: 'Visualization',
    groupBy: 'Group by', aggregate: 'Aggregate', numericField: 'Numeric field',
    xAxis: 'X axis', yAxis: 'Y axis', filters: 'Filters', addCondition: 'Add condition',
    addGroup: 'Add nested group', logic: 'Combine with', and: 'All conditions (AND)', or: 'Any condition (OR)',
    includeUnknown: 'Show an Unknown group', formulaName: 'Calculated field name', calculatedFieldOptional: 'Calculated field (optional)',
    formula: 'Safe formula', formulaHelp: 'Numbers, + − × ÷, parentheses, and payMin/payMax/experienceMinYears/experienceMaxYears only.',
    save: 'Save chart', cancel: 'Cancel', removeFilter: 'Remove filter', condition: 'Condition',
    equals: 'equals', notEquals: 'does not equal', contains: 'contains', oneOf: 'is one of',
    greaterThan: 'greater than', atLeast: 'at least', lessThan: 'less than', atMost: 'at most',
    between: 'between', isUnknown: 'is unknown', isKnown: 'is known',
    count: 'Job count', percentage: 'Percent of filtered jobs', average: 'Average', median: 'Median',
    min: 'Minimum', max: 'Maximum', distribution: 'Distribution', table: 'Aggregate table',
    bar: 'Bar', line: 'Line', pie: 'Pie', scatter: 'Scatter',
    payType: 'Pay type', payPeriod: 'Pay period', grossNet: 'Gross/net basis', currency: 'Currency',
    convertCurrency: 'Convert using latest reference rates', payNotice: 'Pay charts require an explicit pay type, period, gross/net basis, and currency. Values with unknown or incompatible terms are excluded.',
    fxPrefix: 'Exchange rates: ', fxInfo: (date: string, base: string) => `dated ${date}, base ${base}.`,
    fxUnavailable: 'Exchange rates unavailable. Matching original-currency rows remain visible; other currencies are omitted.',
    statusOpen: 'Open', statusClosed: 'Closed', statusExpired: 'Expired', statusUnknown: 'Unknown', allJobs: 'All jobs',
    enumRemote: 'Remote', enumHybrid: 'Hybrid', enumOnsite: 'On-site', enumFullTime: 'Full-time', enumPartTime: 'Part-time', enumContract: 'Contract', enumFreelance: 'Freelance',
    enumJunior: 'Junior', enumMid: 'Mid-level', enumSenior: 'Senior', enumGross: 'Gross', enumNet: 'Net', enumSalary: 'Salary', enumHourly: 'Hourly', enumFixedProject: 'Fixed project', enumCommission: 'Commission',
    periodHour: 'Per hour', periodDay: 'Per day', periodWeek: 'Per week', periodMonth: 'Per month', periodYear: 'Per year', periodProject: 'Per project',
    dataStatus: 'Data status', noData: 'No aggregate results. Adjust this chart’s filters.',
    tableGroup: 'Group', tableValue: 'Value', tableJobs: 'Jobs', tableSample: 'Sample size', tableDetails: 'Accessible data table',
    language: 'Language', theme: 'Theme', light: 'Light', dark: 'Dark', themeToggle: 'Toggle color theme',
    rateDate: 'Rate date', previous: 'Previous', next: 'Next', chartBuilder: 'Chart builder',
    charts: 'Charts', group: 'Group', value: 'Value', jobCount: 'Jobs', sampleSize: 'Sample size', details: 'Aggregate details', closeDetails: 'Close aggregate details', updatingDetails: 'Updating aggregate results…',
    sampleStatus: 'Synthetic sample', sheetStatus: 'Public Google Sheet',
    sheetUrlError: 'Enter a valid public Google Sheets URL with a spreadsheet and tab.', sheetRestrictedError: 'Use this dashboard’s bundled sample or a public Google Sheets URL over HTTPS.', sheetHttpError: 'The sheet request failed. Check that the tab is public and published as CSV.', sheetHtmlError: 'The sheet returned HTML instead of CSV. Publish the tab as CSV and check access.', sheetCorsError: 'The CSV could not be read. Check public access, browser CORS, and the connection.',
    sheetSizeError: 'The CSV exceeds the 25 MB or 100,000-row limit. Reduce the data and retry.',
    sheetSchemaError: 'The CSV does not match the documented schema. Check the exact 21 headers, column order, and CSV quoting.',
    fixedSourceError: 'The configured data source could not be loaded. Use Refresh to retry; contact the dashboard maintainer if the problem continues.',
    fixedSourceRetry: 'Use Refresh to retry. If the problem continues, contact the dashboard maintainer.',
    chartValidationSummary: 'Check the chart title, type, fields, and filters, then try saving again.',
    defaultFullTimeTitle: 'Full-time roles by category', defaultFreelanceTitle: 'Freelance work by skill', defaultArrangementTitle: 'Work arrangement',
    filterField: 'Field', filterOperator: 'Operator', filterValue: 'Value',
  },
  vi: {
    title: 'Khám phá thị trường việc làm', subtitle: 'Khám phá số liệu tổng hợp đã ẩn danh. Không hiển thị tin tuyển dụng riêng lẻ.',
    refresh: 'Làm mới dữ liệu', sample: 'Dùng dữ liệu mẫu tổng hợp', sourceUrl: 'URL Google Sheet công khai',
    sourceHelp: 'Dùng URL bảng tính công khai. Bảng tính vẫn có thể được truy cập độc lập bên ngoài trang tổng quan.',
    localStatus: 'Dữ liệu thử nghiệm trên máy',
    loading: 'Đang tải CSV…', loaded: (count: number) => `Đã tải ${count.toLocaleString()} dòng.`,
    loadError: 'Không thể tải dữ liệu', invalidRows: (count: number) => `Đã bỏ qua ${count} dòng không hợp lệ hoặc trùng lặp.`,
    createChart: 'Tạo biểu đồ', editChart: 'Sửa biểu đồ', closeChart: 'Đóng biểu đồ', closeBuilder: 'Đóng trình tạo biểu đồ',
    moveChart: 'Kéo để di chuyển; mở Thao tác biểu đồ khác để dùng các nút di chuyển bằng bàn phím.',
    chartMoved: (title: string, position: number) => `Đã chuyển ${title} đến vị trí ${position}.`,
    moveEarlier: 'Di chuyển lên trước', moveLater: 'Di chuyển xuống sau', resizeChart: 'Đổi kích thước biểu đồ', resizeHandle: 'Đổi kích thước biểu đồ; dùng phím mũi tên', moreChartActions: 'Thao tác biểu đồ khác',
    larger: 'Phóng to', smaller: 'Thu nhỏ', chartTitle: 'Tiêu đề biểu đồ', chartType: 'Kiểu trực quan hóa',
    chartSetup: 'Thiết lập biểu đồ', groupBy: 'Nhóm theo', aggregate: 'Phép tổng hợp', numericField: 'Trường số',
    xAxis: 'Trục X', yAxis: 'Trục Y', filters: 'Bộ lọc', addCondition: 'Thêm điều kiện',
    addGroup: 'Thêm nhóm lồng nhau', logic: 'Kết hợp bằng', and: 'Tất cả điều kiện (AND)', or: 'Bất kỳ điều kiện nào (OR)',
    includeUnknown: 'Hiển thị nhóm Chưa rõ', formulaName: 'Tên trường tính toán', calculatedFieldOptional: 'Trường tính toán (tùy chọn)',
    formula: 'Công thức an toàn', formulaHelp: 'Chỉ dùng số, + − × ÷, ngoặc và payMin/payMax/experienceMinYears/experienceMaxYears.',
    save: 'Lưu biểu đồ', cancel: 'Hủy', removeFilter: 'Xóa bộ lọc', condition: 'Điều kiện',
    equals: 'bằng', notEquals: 'không bằng', contains: 'chứa', oneOf: 'nằm trong',
    greaterThan: 'lớn hơn', atLeast: 'ít nhất', lessThan: 'nhỏ hơn', atMost: 'nhiều nhất',
    between: 'nằm giữa', isUnknown: 'chưa rõ', isKnown: 'đã biết',
    count: 'Số việc', percentage: 'Tỷ lệ trong kết quả lọc', average: 'Trung bình', median: 'Trung vị',
    min: 'Thấp nhất', max: 'Cao nhất', distribution: 'Phân bố', table: 'Bảng tổng hợp',
    bar: 'Cột', line: 'Đường', pie: 'Tròn', scatter: 'Phân tán',
    payType: 'Loại lương', payPeriod: 'Kỳ lương', grossNet: 'Trước/sau thuế', currency: 'Tiền tệ',
    convertCurrency: 'Quy đổi theo tỷ giá tham chiếu mới nhất', payNotice: 'Biểu đồ lương cần chọn rõ loại lương, kỳ trả, trước/sau thuế và tiền tệ. Loại trừ dữ liệu thiếu hoặc không tương thích.',
    fxPrefix: 'Tỷ giá: ', fxInfo: (date: string, base: string) => `ngày ${date}, đơn vị cơ sở ${base}.`,
    fxUnavailable: 'Không có tỷ giá. Giữ các dòng cùng tiền tệ khớp lựa chọn; bỏ qua tiền tệ khác.',
    statusOpen: 'Đang tuyển', statusClosed: 'Đã đóng', statusExpired: 'Hết hạn', statusUnknown: 'Chưa rõ', allJobs: 'Tất cả công việc',
    enumRemote: 'Từ xa', enumHybrid: 'Kết hợp', enumOnsite: 'Tại văn phòng', enumFullTime: 'Toàn thời gian', enumPartTime: 'Bán thời gian', enumContract: 'Hợp đồng', enumFreelance: 'Tự do',
    enumJunior: 'Mới vào nghề', enumMid: 'Trung cấp', enumSenior: 'Cao cấp', enumGross: 'Trước thuế', enumNet: 'Sau thuế', enumSalary: 'Lương', enumHourly: 'Theo giờ', enumFixedProject: 'Dự án trọn gói', enumCommission: 'Hoa hồng',
    periodHour: 'Theo giờ', periodDay: 'Theo ngày', periodWeek: 'Theo tuần', periodMonth: 'Theo tháng', periodYear: 'Theo năm', periodProject: 'Theo dự án',
    dataStatus: 'Trạng thái dữ liệu', noData: 'Không có kết quả tổng hợp. Hãy điều chỉnh bộ lọc.',
    tableGroup: 'Nhóm', tableValue: 'Giá trị', tableJobs: 'Việc làm', tableSample: 'Cỡ mẫu', tableDetails: 'Bảng dữ liệu truy cập được',
    language: 'Ngôn ngữ', theme: 'Giao diện', light: 'Sáng', dark: 'Tối', themeToggle: 'Đổi giao diện màu',
    rateDate: 'Ngày tỷ giá', previous: 'Trước', next: 'Sau', chartBuilder: 'Bộ tạo biểu đồ',
    charts: 'Biểu đồ', group: 'Nhóm', value: 'Giá trị', jobCount: 'Công việc', sampleSize: 'Cỡ mẫu', details: 'Chi tiết tổng hợp', closeDetails: 'Đóng chi tiết tổng hợp', updatingDetails: 'Đang cập nhật kết quả tổng hợp…',
    sampleStatus: 'Dữ liệu mẫu tổng hợp', sheetStatus: 'Google Sheet công khai',
    sheetUrlError: 'Nhập URL Google Sheets công khai hợp lệ có bảng tính và trang tính.', sheetRestrictedError: 'Dùng dữ liệu mẫu tích hợp hoặc URL Google Sheets công khai qua HTTPS.', sheetHttpError: 'Yêu cầu bảng tính thất bại. Kiểm tra trang tính đã công khai và xuất CSV.', sheetHtmlError: 'Bảng tính trả về HTML thay vì CSV. Hãy xuất CSV và kiểm tra quyền truy cập.', sheetCorsError: 'Không đọc được CSV. Kiểm tra quyền công khai, CORS của trình duyệt và kết nối.',
    sheetSizeError: 'CSV vượt giới hạn 25 MB hoặc 100.000 dòng. Hãy giảm dữ liệu rồi thử lại.',
    sheetSchemaError: 'CSV không khớp cấu trúc đã tài liệu hóa. Kiểm tra đúng 21 tiêu đề, thứ tự cột và cú pháp trích dẫn CSV.',
    fixedSourceError: 'Không tải được nguồn dữ liệu đã cấu hình. Hãy nhấn Làm mới để thử lại; nếu lỗi vẫn tiếp diễn, hãy liên hệ quản trị viên bảng điều khiển.',
    fixedSourceRetry: 'Hãy nhấn Làm mới để thử lại. Nếu lỗi vẫn tiếp diễn, hãy liên hệ quản trị viên bảng điều khiển.',
    chartValidationSummary: 'Hãy kiểm tra tiêu đề, loại biểu đồ, trường dữ liệu và bộ lọc, rồi thử lưu lại.',
    defaultFullTimeTitle: 'Việc toàn thời gian theo nhóm vai trò', defaultFreelanceTitle: 'Việc tự do theo kỹ năng', defaultArrangementTitle: 'Hình thức làm việc',
    filterField: 'Trường dữ liệu', filterOperator: 'Toán tử', filterValue: 'Giá trị',
  },
} as const;

export type MessageKey = keyof typeof messages.en;

const enumGroupLabels: Partial<Record<string, Record<string, MessageKey>>> = {
  workArrangement: { remote: 'enumRemote', hybrid: 'enumHybrid', onsite: 'enumOnsite' },
  employmentType: { full_time: 'enumFullTime', part_time: 'enumPartTime', contract: 'enumContract', freelance: 'enumFreelance' },
  seniority: { junior: 'enumJunior', mid: 'enumMid', mid_level: 'enumMid', senior: 'enumSenior' },
  status: { active: 'statusOpen', open: 'statusOpen', closed: 'statusClosed', expired: 'statusExpired', unknown: 'statusUnknown' },
  grossNet: { gross: 'enumGross', net: 'enumNet', unknown: 'statusUnknown' },
  payType: { salary: 'enumSalary', hourly: 'enumHourly', fixed_project: 'enumFixedProject', commission: 'enumCommission' },
  payPeriod: { hour: 'periodHour', hourly: 'periodHour', day: 'periodDay', daily: 'periodDay', week: 'periodWeek', weekly: 'periodWeek', month: 'periodMonth', monthly: 'periodMonth', year: 'periodYear', annual: 'periodYear', project: 'periodProject' },
};

export function translateGroupLabel(language: Language, groupBy: string | null, group: QueryGroup): string {
  if (group.labelKey === 'unknown') return translate(language, 'statusUnknown');
  if (group.labelKey === 'allJobs') return translate(language, 'allJobs');
  const normalized = group.label.trim().toLocaleLowerCase().replace(/[\s-]+/g, '_');
  const key = groupBy ? enumGroupLabels[groupBy]?.[normalized] : undefined;
  return key ? translate(language, key) : group.label;
}

export function translate(language: Language, key: MessageKey, ...args: unknown[]): string {
  const value = messages[language][key] as string | ((...values: never[]) => string);
  return typeof value === 'string' ? value : value(...args as never[]);
}

export function loadErrorMessage(error: string, language: Language, fixedSource = false): string {
  const key = /public Google Sheets URL|valid public Google Sheet ID|identify a spreadsheet tab/i.test(error) ? 'sheetUrlError'
    : /documented.*schema|CSV header|header row|Unexpected character|Unexpected quote|Unterminated quoted/i.test(error) ? 'sheetSchemaError'
      : /Use this dashboard’s sample CSV/i.test(error) ? 'sheetRestrictedError'
        : /HTTP \d+/i.test(error) ? 'sheetHttpError'
          : /HTML, not CSV/i.test(error) ? 'sheetHtmlError'
            : /25 MB limit|100,000 job rows/i.test(error) ? 'sheetSizeError'
              : /could not be read|CORS|connection/i.test(error) ? 'sheetCorsError' : 'loadError';
  if (fixedSource && (key === 'sheetUrlError' || key === 'sheetRestrictedError' || key === 'loadError')) return translate(language, 'fixedSourceError');
  const message = translate(language, key);
  return fixedSource ? `${message} ${translate(language, 'fixedSourceRetry')}` : message;
}
