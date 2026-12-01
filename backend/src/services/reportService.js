import ExcelJS from 'exceljs';
import PDFDocument from 'pdfkit';
import { prisma } from '../config/database.js';
import { formatUtcDate } from '../utils/dateUtils.js';

export const REPORT_TYPES = [
  'monthly-company-roster',
  'employee-roster',
  'pod-roster',
  'brand-coverage',
  'process-staffing',
  'leave-report',
  'weekly-off-report',
  'conflict-report',
  'workload-report',
  'roster-change-history',
  'approval-report',
];

export async function generateReportDataset({
  reportType,
  year = 2026,
  month = 12,
  podId = null,
  brandId = null,
  employeeId = null,
}) {
  const periodLabel = `${year}-${String(month).padStart(2, '0')}`;
  const roster = await prisma.roster.findFirst({
    where: { year, month, ...(podId ? { podId } : {}) },
    orderBy: { createdAt: 'desc' },
  });

  switch (reportType) {
    case 'monthly-company-roster':
    case 'employee-roster':
    case 'pod-roster': {
      if (!roster) {
        return {
          title: `Roster Report (${reportType}) — ${periodLabel}`,
          columns: ['Date', 'Employee Code', 'Employee Name', 'Pod', 'Brand', 'Process', 'Shift', 'Status', 'Backup', 'Notes'],
          rows: [],
        };
      }
      const rows = await prisma.rosterAssignment.findMany({
        where: {
          rosterId: roster.id,
          ...(employeeId ? { employeeId } : {}),
          ...(brandId ? { brandId } : {}),
          ...(podId ? { employee: { podId } } : {}),
        },
        include: {
          employee: { include: { pod: true } },
          brand: true,
          process: true,
          shift: true,
        },
        orderBy: [{ date: 'asc' }, { employee: { employeeCode: 'asc' } }],
      });

      return {
        title: `${roster.title} (${reportType})`,
        columns: ['Date', 'Employee Code', 'Employee Name', 'Pod', 'Brand', 'Process', 'Shift', 'Status', 'Backup', 'Notes'],
        rows: rows.map((r) => ({
          Date: formatUtcDate(r.date),
          'Employee Code': r.employee.employeeCode,
          'Employee Name': r.employee.fullName,
          Pod: r.employee.pod?.name || 'N/A',
          Brand: r.brand?.name || '-',
          Process: r.process?.code || '-',
          Shift: r.shift?.name || '-',
          Status: r.status,
          Backup: r.isBackupAssignment ? 'Yes' : 'No',
          Notes: r.notes || r.softConstraintNotes || '',
        })),
      };
    }

    case 'brand-coverage': {
      const brands = await prisma.brand.findMany({
        where: { operationalStatus: 'ACTIVE', ...(podId ? { podId } : {}), ...(brandId ? { id: brandId } : {}) },
        include: {
          pod: true,
          brandProcesses: { include: { process: true } },
          assignments: { where: { isActive: true } },
        },
        orderBy: { brandCode: 'asc' },
      });

      return {
        title: `Brand Coverage Report — ${periodLabel}`,
        columns: ['Brand Code', 'Brand Name', 'Pod', 'Calendar Rule', 'Priority', 'Single Resource', 'Min Staffing', 'Assigned Resources', 'Active Processes'],
        rows: brands.map((b) => ({
          'Brand Code': b.brandCode,
          'Brand Name': b.name,
          Pod: b.pod?.name || 'Unassigned',
          'Calendar Rule': b.calendarRuleType,
          Priority: b.priority,
          'Single Resource': b.isSingleResource ? 'Yes' : 'No',
          'Min Staffing': b.minStaffingTotal,
          'Assigned Resources': new Set(b.assignments.map((a) => a.employeeId)).size,
          'Active Processes': b.brandProcesses.map((bp) => bp.process.code).join(' / '),
        })),
      };
    }

    case 'process-staffing': {
      const processes = await prisma.process.findMany({
        include: {
          brandProcesses: { where: { isActive: true } },
          qualifiedEmployees: true,
          assignments: { where: { isActive: true } },
        },
        orderBy: { code: 'asc' },
      });

      return {
        title: `Process Staffing Report — ${periodLabel}`,
        columns: ['Process Code', 'Process Name', 'Default Calendar', 'Active Brands', 'Qualified Specialists', 'Active Assignments', 'Required Seats'],
        rows: processes.map((p) => ({
          'Process Code': p.code,
          'Process Name': p.name,
          'Default Calendar': p.defaultCalendarType,
          'Active Brands': p.brandProcesses.length,
          'Qualified Specialists': p.qualifiedEmployees.length,
          'Active Assignments': p.assignments.length,
          'Required Seats': p.brandProcesses.reduce((s, bp) => s + bp.minStaffing, 0),
        })),
      };
    }

    case 'leave-report': {
      const leaves = await prisma.leaveRequest.findMany({
        where: {
          ...(employeeId ? { employeeId } : {}),
          ...(podId ? { employee: { podId } } : {}),
        },
        include: { employee: { include: { pod: true } }, reviewer: true },
        orderBy: { startDate: 'desc' },
      });
      return {
        title: `Leave Management Report — ${periodLabel}`,
        columns: ['Employee Code', 'Employee Name', 'Pod', 'Leave Type', 'Start Date', 'End Date', 'Days', 'Status', 'Impact Flagged', 'Reviewer', 'Comment'],
        rows: leaves.map((l) => ({
          'Employee Code': l.employee.employeeCode,
          'Employee Name': l.employee.fullName,
          Pod: l.employee.pod?.name || '-',
          'Leave Type': l.leaveType,
          'Start Date': formatUtcDate(l.startDate),
          'End Date': formatUtcDate(l.endDate),
          Days: l.totalDays,
          Status: l.status,
          'Impact Flagged': l.impactWarning ? 'Yes' : 'No',
          Reviewer: l.reviewer?.fullName || '-',
          Comment: l.reviewerComment || '',
        })),
      };
    }

    case 'weekly-off-report':
    case 'workload-report': {
      const employees = await prisma.employee.findMany({
        where: { employmentStatus: { in: ['ACTIVE', 'PROBATION'] }, ...(podId ? { podId } : {}) },
        include: {
          pod: true,
          assignments: { where: { isActive: true } },
          rosterAssignments: roster ? { where: { rosterId: roster.id } } : false,
        },
        orderBy: { employeeCode: 'asc' },
      });

      return {
        title: `${reportType === 'weekly-off-report' ? 'Weekly-Off Fairness Report' : 'Workload Report'} — ${periodLabel}`,
        columns: ['Employee Code', 'Employee Name', 'Pod', 'Weekly Off Pattern', 'Allocation %', 'Working Days', 'Weekly Offs', 'Leave Days', 'Holiday Days'],
        rows: employees.map((e) => {
          const ra = Array.isArray(e.rosterAssignments) ? e.rosterAssignments : [];
          return {
            'Employee Code': e.employeeCode,
            'Employee Name': e.fullName,
            Pod: e.pod?.name || '-',
            'Weekly Off Pattern': e.weeklyOffPattern,
            'Allocation %': e.assignments.reduce((s, a) => s + a.allocationPercent, 0),
            'Working Days': new Set(ra.filter((r) => r.status === 'WORKING').map((r) => formatUtcDate(r.date))).size,
            'Weekly Offs': ra.filter((r) => r.status === 'WEEKLY_OFF' || r.status === 'COMP_OFF').length,
            'Leave Days': ra.filter((r) => r.status === 'APPROVED_LEAVE' || r.status === 'PLANNED_LEAVE').length,
            'Holiday Days': ra.filter((r) => r.status === 'PUBLIC_HOLIDAY').length,
          };
        }),
      };
    }

    case 'conflict-report': {
      const conflicts = await prisma.rosterConflict.findMany({
        where: { ...(roster ? { rosterId: roster.id } : {}), ...(brandId ? { brandId } : {}) },
        include: { employee: true, brand: true, process: true },
        orderBy: [{ severity: 'asc' }, { date: 'asc' }],
      });
      return {
        title: `Scheduling Conflict Report — ${periodLabel}`,
        columns: ['Code', 'Type', 'Severity', 'Hard Constraint', 'Status', 'Date', 'Brand', 'Process', 'Employee', 'Description', 'Resolution'],
        rows: conflicts.map((c) => ({
          Code: c.conflictCode,
          Type: c.conflictType,
          Severity: c.severity,
          'Hard Constraint': c.isHardConstraint ? 'Yes' : 'No',
          Status: c.status,
          Date: c.date ? formatUtcDate(c.date) : '-',
          Brand: c.brand?.name || '-',
          Process: c.process?.code || '-',
          Employee: c.employee ? `${c.employee.employeeCode} ${c.employee.fullName}` : '-',
          Description: c.description,
          Resolution: c.resolutionNote || c.suggestedResolution || '',
        })),
      };
    }

    case 'roster-change-history': {
      const versions = await prisma.rosterVersion.findMany({
        where: roster ? { rosterId: roster.id } : {},
        include: { createdBy: true, roster: true },
        orderBy: [{ rosterId: 'asc' }, { versionNumber: 'desc' }],
      });
      return {
        title: `Roster Change History Report — ${periodLabel}`,
        columns: ['Roster', 'Version', 'Label', 'Change Summary', 'Created By', 'Timestamp'],
        rows: versions.map((v) => ({
          Roster: v.roster.title,
          Version: `v${v.versionNumber}`,
          Label: v.label,
          'Change Summary': v.changeSummary,
          'Created By': v.createdBy.fullName,
          Timestamp: v.createdAt.toISOString(),
        })),
      };
    }

    case 'approval-report': {
      const approvals = await prisma.rosterApproval.findMany({
        where: roster ? { rosterId: roster.id } : {},
        include: { roster: true, actor: true },
        orderBy: { createdAt: 'desc' },
      });
      return {
        title: `Roster Approval Audit Report — ${periodLabel}`,
        columns: ['Roster', 'Version', 'Stage', 'Action', 'Actor', 'Role', 'Comments', 'Timestamp'],
        rows: approvals.map((a) => ({
          Roster: a.roster.title,
          Version: `v${a.versionNumber}`,
          Stage: a.stage,
          Action: a.action,
          Actor: a.actor.fullName,
          Role: a.actor.role,
          Comments: a.comments || '',
          Timestamp: a.createdAt.toISOString(),
        })),
      };
    }

    default:
      return { title: 'Report', columns: [], rows: [] };
  }
}

export function formatCsvReport(dataset) {
  const escapeCsv = (val) => {
    const str = String(val ?? '');
    if (/[",\n\r]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const headerLine = dataset.columns.map(escapeCsv).join(',');
  const dataLines = dataset.rows.map((row) =>
    dataset.columns.map((col) => escapeCsv(row[col])).join(',')
  );

  return [headerLine, ...dataLines].join('\r\n');
}

export async function formatExcelReport(dataset) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'DataStraw Workforce';
  workbook.created = new Date();

  const sheet = workbook.addWorksheet('Report', {
    views: [{ state: 'frozen', ySplit: 3 }],
  });

  sheet.mergeCells(1, 1, 1, Math.max(1, dataset.columns.length));
  const titleCell = sheet.getCell(1, 1);
  titleCell.value = `DataStraw Workforce — ${dataset.title}`;
  titleCell.font = { bold: true, size: 13, color: { argb: 'FFFFFFFF' } };
  titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF101828' } };

  sheet.mergeCells(2, 1, 2, Math.max(1, dataset.columns.length));
  sheet.getCell(2, 1).value = `Generated: ${new Date().toISOString()} | Total Rows: ${dataset.rows.length}`;
  sheet.getCell(2, 1).font = { italic: true, size: 10, color: { argb: 'FF64748B' } };

  const headerRow = sheet.getRow(3);
  dataset.columns.forEach((col, idx) => {
    const cell = headerRow.getCell(idx + 1);
    cell.value = col;
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF2563EB' } };
  });

  dataset.rows.forEach((rowObj, rIdx) => {
    const row = sheet.getRow(rIdx + 4);
    dataset.columns.forEach((col, cIdx) => {
      row.getCell(cIdx + 1).value = rowObj[col] ?? '';
    });
  });

  dataset.columns.forEach((col, idx) => {
    const maxLen = Math.max(
      col.length + 4,
      ...dataset.rows.slice(0, 100).map((r) => String(r[col] ?? '').length + 2)
    );
    sheet.getColumn(idx + 1).width = Math.min(45, Math.max(12, maxLen));
  });

  return workbook.xlsx.writeBuffer();
}

export function formatPdfReport(dataset) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 36, size: 'A4', layout: 'landscape' });
    const chunks = [];
    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    doc.rect(0, 0, doc.page.width, 64).fill('#101828');
    doc.fillColor('#FFFFFF').fontSize(16).text('DataStraw Workforce — Operational Report', 36, 18);
    doc.fillColor('#94A3B8').fontSize(10).text(`${dataset.title}  |  Generated ${new Date().toISOString().slice(0, 16)} UTC`, 36, 40);

    doc.moveDown(2.2);
    doc.fillColor('#101828').fontSize(10).text(`Total Records: ${dataset.rows.length}`, 36, 78);

    const cols = dataset.columns.slice(0, 8);
    const usableWidth = doc.page.width - 72;
    const colWidth = usableWidth / Math.max(1, cols.length);
    let y = 100;

    const drawHeader = () => {
      doc.rect(36, y, usableWidth, 20).fill('#2563EB');
      doc.fillColor('#FFFFFF').fontSize(8);
      cols.forEach((col, idx) => {
        doc.text(col, 40 + idx * colWidth, y + 6, { width: colWidth - 6, ellipsis: true, lineBreak: false });
      });
      y += 22;
    };

    drawHeader();

    dataset.rows.slice(0, 350).forEach((row, rIdx) => {
      if (y > doc.page.height - 50) {
        doc.addPage({ margin: 36, size: 'A4', layout: 'landscape' });
        y = 36;
        drawHeader();
      }
      if (rIdx % 2 === 0) {
        doc.rect(36, y, usableWidth, 18).fill('#F8FAFC');
      }
      doc.fillColor('#101828').fontSize(8);
      cols.forEach((col, idx) => {
        doc.text(String(row[col] ?? ''), 40 + idx * colWidth, y + 5, {
          width: colWidth - 6,
          ellipsis: true,
          lineBreak: false,
        });
      });
      y += 18;
    });

    doc.end();
  });
}
