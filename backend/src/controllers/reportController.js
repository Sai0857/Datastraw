import {
  REPORT_TYPES,
  formatCsvReport,
  formatExcelReport,
  formatPdfReport,
  generateReportDataset,
} from '../services/reportService.js';
import { ValidationError } from '../utils/errors.js';
import { sendSuccess } from '../utils/response.js';

export async function getReportData(req, res, next) {
  try {
    const reportType = String(req.query.type || 'monthly-company-roster');
    if (!REPORT_TYPES.includes(reportType)) {
      throw new ValidationError(`Unsupported report type. Valid types: ${REPORT_TYPES.join(', ')}`);
    }

    const dataset = await generateReportDataset({
      reportType,
      year: Number(req.query.year || 2026),
      month: Number(req.query.month || 12),
      podId: req.query.podId ? String(req.query.podId) : null,
      brandId: req.query.brandId ? String(req.query.brandId) : null,
      employeeId:
        req.user.role === 'EMPLOYEE'
          ? req.user.employeeId
          : req.query.employeeId
          ? String(req.query.employeeId)
          : null,
    });

    const format = String(req.query.format || 'json').toLowerCase();

    if (format === 'csv') {
      const csv = formatCsvReport(dataset);
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="datastraw-${reportType}.csv"`);
      return res.status(200).send(csv);
    }

    if (format === 'xlsx') {
      const buffer = await formatExcelReport(dataset);
      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
      res.setHeader('Content-Disposition', `attachment; filename="datastraw-${reportType}.xlsx"`);
      return res.status(200).send(Buffer.from(buffer));
    }

    if (format === 'pdf') {
      const pdfBuffer = await formatPdfReport(dataset);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="datastraw-${reportType}.pdf"`);
      return res.status(200).send(pdfBuffer);
    }

    return sendSuccess(res, { reportType, ...dataset });
  } catch (error) {
    return next(error);
  }
}
