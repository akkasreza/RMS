import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import QRCode from 'qrcode';
import writeXlsxFile from 'write-excel-file/browser';
import type { BrandingSettings, Employee } from '../types';

function escapeCsvCell(val: unknown): string {
  let str = val === null || val === undefined ? '' : String(val);
  // Neutralize spreadsheet formula injection on CSV open
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export async function exportToExcel(rows: Record<string, unknown>[], fileName: string, sheetName = 'RMS Data') {
  const safeRows = rows.length > 0 ? rows : [{ Notice: 'No records available' }];
  const headers = Array.from(
    safeRows.reduce((set, row) => {
      Object.keys(row).forEach((k) => set.add(k));
      return set;
    }, new Set<string>())
  );
  const headerRow = headers.map((h) => ({ value: h, fontWeight: 'bold' as const }));
  const dataRows = safeRows.map((row) =>
    headers.map((h) => {
      const v = row[h];
      if (typeof v === 'number' && Number.isFinite(v)) {
        return { type: Number, value: v };
      }
      if (typeof v === 'boolean') {
        return { type: Boolean, value: v };
      }
      return { type: String, value: v === null || v === undefined ? '' : String(v) };
    })
  );
  await writeXlsxFile([headerRow, ...dataRows], {
    sheet: sheetName.slice(0, 31),
  }).toFile(`${fileName}.xlsx`);
}

export function exportToCsv(rows: Record<string, unknown>[], fileName: string) {
  const safeRows = rows.length > 0 ? rows : [{ Notice: 'No records available' }];
  const headers = Array.from(
    safeRows.reduce((set, row) => {
      Object.keys(row).forEach((k) => set.add(k));
      return set;
    }, new Set<string>())
  );
  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...safeRows.map((row) => headers.map((h) => escapeCsvCell(row[h])).join(',')),
  ];
  const blob = new Blob([`\uFEFF${lines.join('\r\n')}`], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${fileName}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function exportTableToPdf(params: {
  title: string;
  subtitle?: string;
  columns: string[];
  rows: (string | number)[][];
  branding?: BrandingSettings;
  fileName: string;
}) {
  const doc = new jsPDF({ orientation: params.columns.length > 6 ? 'landscape' : 'portrait' });
  const headerText = params.branding?.report_header || 'REZA MANAGEMENT SYSTEM — OFFICIAL REPORT';
  const orgName = params.branding?.organization_name || 'Reza Management';

  doc.setFillColor(15, 81, 50);
  doc.rect(0, 0, doc.internal.pageSize.getWidth(), 24, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(13);
  doc.text(headerText, 14, 11);
  doc.setFontSize(9);
  doc.text(`${orgName} · ${params.title} · Generated ${new Date().toLocaleString()}`, 14, 18);

  if (params.subtitle) {
    doc.setTextColor(51, 65, 85);
    doc.setFontSize(9);
    doc.text(params.subtitle, 14, 31);
  }

  autoTable(doc, {
    startY: params.subtitle ? 36 : 30,
    head: [params.columns],
    body: params.rows.map((r) => r.map((cell) => String(cell ?? ''))),
    styles: { fontSize: 8.5, cellPadding: 2.5 },
    headStyles: { fillColor: [15, 41, 66], textColor: 255 },
    alternateRowStyles: { fillColor: [248, 250, 252] },
  });

  const pageCount = doc.getNumberOfPages();
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(
      params.branding?.document_footer || 'REZA MANAGEMENT SYSTEM (RMS)',
      14,
      doc.internal.pageSize.getHeight() - 8
    );
    doc.text(
      `Page ${i} of ${pageCount}`,
      doc.internal.pageSize.getWidth() - 32,
      doc.internal.pageSize.getHeight() - 8
    );
  }

  doc.save(`${params.fileName}.pdf`);
}

export async function generateEmployeeIdCardPdf(employee: Employee, branding?: BrandingSettings) {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: [85.6, 54] });
  const appName = branding?.app_name || 'REZA MANAGEMENT SYSTEM';
  const hrName = branding?.hr_department_name || 'REZA HR DEPARTMENT';

  // Deep green header band
  doc.setFillColor(15, 81, 50);
  doc.rect(0, 0, 85.6, 14, 'F');
  doc.setFillColor(180, 138, 30);
  doc.rect(0, 14, 85.6, 1.2, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(8);
  doc.text(appName, 4, 6.5);
  doc.setFontSize(6);
  doc.text(hrName, 4, 11);

  // Employee details
  doc.setTextColor(15, 23, 42);
  doc.setFontSize(10);
  doc.text(employee.full_name || 'Employee', 4, 22);
  doc.setFontSize(7.5);
  doc.setTextColor(15, 81, 50);
  doc.text(employee.designation || 'Staff Member', 4, 26.5);

  doc.setTextColor(51, 65, 85);
  doc.setFontSize(6.5);
  doc.text(`ID: ${employee.employee_code}`, 4, 32);
  doc.text(`Dept: ${employee.department_name || 'General'}`, 4, 36);
  doc.text(`District: ${employee.district_name || '—'}`, 4, 40);
  doc.text(`Mobile: ${employee.mobile || '—'}`, 4, 44);
  doc.text(`Joined: ${employee.joining_date || '—'}`, 4, 48);

  // Embedded scannable QR code for QR attendance
  const qrPayload = JSON.stringify({
    rms: true,
    employee_id: employee.id,
    code: employee.employee_code,
  });
  const qrDataUrl = await QRCode.toDataURL(qrPayload, { width: 120, margin: 1 });
  doc.addImage(qrDataUrl, 'PNG', 60, 19, 21, 21);
  doc.setFontSize(5.5);
  doc.setTextColor(100, 116, 139);
  doc.text('SCAN FOR ATTENDANCE', 59, 43);

  doc.save(`RMS-ID-${employee.employee_code}.pdf`);
}

export function generateSalarySlipPdf(salary: Record<string, any>, branding?: BrandingSettings) {
  const doc = new jsPDF();
  const appName = branding?.app_name || 'REZA MANAGEMENT SYSTEM';
  const hrName = branding?.hr_department_name || 'REZA HR DEPARTMENT';

  doc.setFillColor(15, 41, 66);
  doc.rect(0, 0, 210, 28, 'F');
  doc.setFillColor(15, 81, 50);
  doc.rect(0, 28, 210, 3, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(15);
  doc.text(appName, 14, 13);
  doc.setFontSize(10);
  doc.text(`${hrName} — Official Monthly Salary Slip (${salary.period_month})`, 14, 21);

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(10);
  doc.text(`Employee Name: ${salary.employee_name || ''}`, 14, 42);
  doc.text(`Employee ID: ${salary.employee_code || ''}`, 14, 48);
  doc.text(`Designation: ${salary.designation || '—'}`, 120, 42);
  doc.text(`Department: ${salary.department_name || '—'}`, 120, 48);
  doc.text(`Payment Status: ${salary.payment_status || ''}`, 14, 54);
  doc.text(`Payment Method: ${salary.payment_method || ''}`, 120, 54);

  autoTable(doc, {
    startY: 62,
    head: [['Component', 'Category', 'Amount']],
    body: [
      ['Basic Salary', 'Earnings', Number(salary.basic_salary || 0).toFixed(2)],
      ['Allowances', 'Earnings', Number(salary.allowances || 0).toFixed(2)],
      ['Bonus', 'Earnings', Number(salary.bonus || 0).toFixed(2)],
      ['Standard Deductions', 'Deduction', `-${Number(salary.deductions || 0).toFixed(2)}`],
      ['Advance Salary Deduction', 'Deduction', `-${Number(salary.advance_deduction || 0).toFixed(2)}`],
      ['Loan Installment', 'Deduction', `-${Number(salary.loan_deduction || 0).toFixed(2)}`],
      ['Income Tax', 'Deduction', `-${Number(salary.tax_amount || 0).toFixed(2)}`],
      ['Employee Welfare Fund', 'Deduction', `-${Number(salary.welfare_deduction || 0).toFixed(2)}`],
      ['Donation / Contribution', 'Deduction', `-${Number(salary.donation_amount || 0).toFixed(2)}`],
      ['NET PAYABLE SALARY', 'Summary', Number(salary.net_salary || 0).toFixed(2)],
    ],
    headStyles: { fillColor: [15, 81, 50] },
    styles: { fontSize: 10 },
  });

  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text(
    branding?.document_footer || 'Confidential — Generated by REZA MANAGEMENT SYSTEM (RMS)',
    14,
    280
  );
  doc.save(`RMS-SalarySlip-${salary.employee_code || salary.employee_id}-${salary.period_month}.pdf`);
}
