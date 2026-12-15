import { useMemo, useRef, useState } from 'react';
import {
  EXIT_TYPES,
  formatDate,
  netPay,
  nextActions,
  ngn,
  payRunGroups,
  riskOf,
  type AuditEvent,
  type Employee,
  type ExitType,
} from '../domain';

export interface ImportedEmployee {
  name: string;
  department: string;
  exitType: ExitType;
  lastWorkingDay: string;
  grossPay: number;
  deductions: number;
  payDate: string;
}

interface Props {
  employees: Employee[];
  audit: AuditEvent[];
  onFocus: (employee: Employee, owner: string) => void;
  onImport: (rows: ImportedEmployee[]) => void;
}

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (quoted) {
      if (char === '"' && text[index + 1] === '"') {
        cell += '"';
        index += 1;
      } else if (char === '"') quoted = false;
      else cell += char;
    } else if (char === '"') quoted = true;
    else if (char === ',') {
      row.push(cell.trim());
      cell = '';
    } else if (char === '\n') {
      row.push(cell.trim());
      if (row.some(Boolean)) rows.push(row);
      row = [];
      cell = '';
    } else if (char !== '\r') cell += char;
  }
  row.push(cell.trim());
  if (row.some(Boolean)) rows.push(row);
  return rows;
}

function money(value: string | undefined): number {
  const parsed = Number(String(value ?? '').replace(/[^0-9.-]/g, ''));
  return Number.isFinite(parsed) ? Math.max(0, parsed) : 0;
}

export default function OperationsPanel({ employees, audit, onFocus, onImport }: Props) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [importNote, setImportNote] = useState('');
  const actions = useMemo(() => nextActions(employees).slice(0, 5), [employees]);
  const payRuns = useMemo(() => payRunGroups(employees).slice(0, 4), [employees]);
  const departments = useMemo(() => {
    const map = new Map<string, { name: string; open: number; high: number; payAtRisk: number }>();
    for (const employee of employees) {
      if (employee.closedAt) continue;
      const item = map.get(employee.department) ?? { name: employee.department, open: 0, high: 0, payAtRisk: 0 };
      item.open += 1;
      if (riskOf(employee).level === 'High') {
        item.high += 1;
        item.payAtRisk += netPay(employee);
      }
      map.set(employee.department, item);
    }
    return [...map.values()].sort((a, b) => b.high - a.high || b.payAtRisk - a.payAtRisk).slice(0, 4);
  }, [employees]);
  const signedToday = audit.filter(
    (event) => event.action.includes('clearance signed') && event.createdAt.slice(0, 10) === new Date().toISOString().slice(0, 10),
  ).length;

  async function importFile(file: File) {
    const rows = parseCsv(await file.text());
    if (rows.length < 2) {
      setImportNote('CSV needs a header row and at least one employee.');
      return;
    }
    const headers = rows[0].map((header) => header.toLowerCase().replace(/[^a-z]/g, ''));
    const column = (...names: string[]) => headers.findIndex((header) => names.includes(header));
    const indexes = {
      name: column('name', 'employeename', 'fullname'),
      department: column('department', 'dept', 'team'),
      exitType: column('exittype', 'type', 'reason'),
      lastWorkingDay: column('lastworkingday', 'lastday', 'exitdate'),
      grossPay: column('grosspay', 'gross', 'grosspayngn'),
      deductions: column('deductions', 'deduction'),
      payDate: column('paydate', 'finalpaydate'),
    };
    if (indexes.name < 0 || indexes.department < 0 || indexes.lastWorkingDay < 0) {
      setImportNote('Required columns: name, department, lastWorkingDay. Optional: exitType, grossPay, deductions, payDate.');
      return;
    }
    const imported: ImportedEmployee[] = [];
    let skipped = 0;
    for (const row of rows.slice(1, 201)) {
      const name = row[indexes.name]?.trim();
      const department = row[indexes.department]?.trim();
      const lastWorkingDay = row[indexes.lastWorkingDay]?.trim();
      if (!name || !department || !/^\d{4}-\d{2}-\d{2}$/.test(lastWorkingDay ?? '')) {
        skipped += 1;
        continue;
      }
      const rawType = row[indexes.exitType]?.trim();
      imported.push({
        name: name.slice(0, 90),
        department: department.slice(0, 70),
        exitType: EXIT_TYPES.includes(rawType as ExitType) ? (rawType as ExitType) : 'Resignation',
        lastWorkingDay,
        grossPay: money(row[indexes.grossPay]),
        deductions: money(row[indexes.deductions]),
        payDate: /^\d{4}-\d{2}-\d{2}$/.test(row[indexes.payDate] ?? '') ? row[indexes.payDate] : '',
      });
    }
    if (imported.length === 0) {
      setImportNote('No valid rows found. Dates must use YYYY-MM-DD.');
      return;
    }
    onImport(imported);
    setImportNote(`Imported ${imported.length} employee${imported.length === 1 ? '' : 's'}${skipped ? `, skipped ${skipped} invalid row${skipped === 1 ? '' : 's'}` : ''}.`);
  }

  function downloadTemplate() {
    const csv = 'name,department,exitType,lastWorkingDay,grossPay,deductions,payDate\nAdaeze Okafor,Clinical,Resignation,2026-12-31,850000,42000,2027-01-25\n';
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'clearexit-import-template.csv';
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <section className="operations panel" id="operations" aria-label="ClearExit command centre">
      <div className="operations-head">
        <div>
          <p className="eyebrow">Command centre</p>
          <h2>What HR must do next</h2>
          <p className="muted">Prioritised by access risk, blocked pay and last working day. {signedToday} clearance sign-off{signedToday === 1 ? '' : 's'} today.</p>
        </div>
        <div className="import-actions">
          <input
            ref={fileRef}
            type="file"
            accept=".csv,text/csv"
            hidden
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void importFile(file);
              event.target.value = '';
            }}
          />
          <button type="button" className="primary-button" onClick={() => fileRef.current?.click()}>Import employees CSV</button>
          <button type="button" className="text-button" onClick={downloadTemplate}>Download template</button>
        </div>
      </div>
      {importNote && <p className="import-note" role="status">{importNote}</p>}

      <div className="operations-grid">
        <div className="action-queue">
          {actions.length === 0 ? (
            <p className="muted">No open actions. Add an employee or load demo records.</p>
          ) : actions.map((action) => {
            const employee = employees.find((item) => item.id === action.employeeId);
            return (
              <button
                type="button"
                className={`action-row ${action.tone}`}
                key={action.employeeId}
                onClick={() => employee && onFocus(employee, action.owner)}
              >
                <span className="action-owner">{action.owner}</span>
                <span className="action-copy">
                  <strong>{action.title}: {action.employeeName}</strong>
                  <small>{action.department}. {action.detail}</small>
                </span>
                <span aria-hidden="true">→</span>
              </button>
            );
          })}
        </div>

        <div className="operations-side">
          <section>
            <h3>Final pay run</h3>
            {payRuns.length === 0 ? <p className="muted">No final pay entered yet.</p> : payRuns.map((group) => (
              <div className="pay-run-row" key={group.payDate}>
                <span>{group.payDate === 'Date not set' ? group.payDate : formatDate(group.payDate)}<small>{group.people} people</small></span>
                <strong>{ngn.format(group.total)}</strong>
                {group.blocked > 0 && <em>{ngn.format(group.blocked)} blocked</em>}
              </div>
            ))}
          </section>
          <section>
            <h3>Department risk</h3>
            {departments.length === 0 ? <p className="muted">No open exits.</p> : departments.map((item) => (
              <div className="department-row" key={item.name}>
                <span>{item.name}<small>{item.open} open, {item.high} high risk</small></span>
                <strong>{item.payAtRisk ? ngn.format(item.payAtRisk) : 'No pay at risk'}</strong>
              </div>
            ))}
          </section>
        </div>
      </div>
    </section>
  );
}
