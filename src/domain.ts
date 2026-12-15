export const EXIT_TYPES = ['Resignation', 'Termination', 'End of Contract', 'Other'] as const;
export type ExitType = (typeof EXIT_TYPES)[number];

export const CLEARANCES = [
  { key: 'handover', label: 'Handover', owner: 'Manager' },
  { key: 'manager', label: 'Manager', owner: 'Manager' },
  { key: 'it', label: 'IT', owner: 'IT' },
  { key: 'admin', label: 'Admin', owner: 'Admin' },
  { key: 'finance', label: 'Finance', owner: 'Finance' },
  { key: 'hr', label: 'HR', owner: 'HR' },
] as const;

export type ClearanceKey = (typeof CLEARANCES)[number]['key'];
export type Status = 'Not Started' | 'In Progress' | 'Ready for Final Pay' | 'Closed';
export type RiskLevel = 'Low' | 'Medium' | 'High';

export interface ClearanceState {
  done: boolean;
  signedBy: string;
  signedAt: string;
  note: string;
}

export interface Employee {
  id: string;
  name: string;
  department: string;
  exitType: ExitType;
  lastWorkingDay: string;
  clearances: Record<ClearanceKey, ClearanceState>;
  grossPay: number;
  deductions: number;
  payDate: string;
  closedAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface AuditEvent {
  id: string;
  employeeId: string;
  employeeName: string;
  action: string;
  actor: string;
  detail: string;
  createdAt: string;
}

export const FINAL_PAY_NOTE =
  'Final pay will be paid when salaries are paid, except where stated otherwise by Management.';

export function emptyClearances(): Record<ClearanceKey, ClearanceState> {
  return Object.fromEntries(
    CLEARANCES.map((item) => [item.key, { done: false, signedBy: '', signedAt: '', note: '' }]),
  ) as Record<ClearanceKey, ClearanceState>;
}

export function newId(): string {
  return crypto.randomUUID();
}

export function clearedCount(employee: Employee): number {
  return CLEARANCES.filter((item) => employee.clearances[item.key].done).length;
}

export function isFullyCleared(employee: Employee): boolean {
  return clearedCount(employee) === CLEARANCES.length;
}

export function statusOf(employee: Employee): Status {
  if (employee.closedAt) return 'Closed';
  const count = clearedCount(employee);
  if (count === CLEARANCES.length) return 'Ready for Final Pay';
  if (count > 0) return 'In Progress';
  return 'Not Started';
}

export function netPay(employee: Employee): number {
  return Math.max(0, employee.grossPay - employee.deductions);
}

function dayValue(date: string): number {
  const [year, month, day] = date.split('-').map(Number);
  return Date.UTC(year, month - 1, day);
}

export function todayIso(): string {
  const now = new Date();
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 10);
}

export function daysUntil(date: string): number {
  if (!date) return Number.POSITIVE_INFINITY;
  return Math.round((dayValue(date) - dayValue(todayIso())) / 86_400_000);
}

export function isOverdue(employee: Employee): boolean {
  return !employee.closedAt && daysUntil(employee.lastWorkingDay) < 0;
}

export interface Risk {
  level: RiskLevel;
  score: number;
  reasons: string[];
}

export function riskOf(employee: Employee): Risk {
  if (employee.closedAt) return { level: 'Low', score: 0, reasons: ['Record closed'] };

  const reasons: string[] = [];
  let score = 0;
  const days = daysUntil(employee.lastWorkingDay);
  const itPending = !employee.clearances.it.done;
  const adminPending = !employee.clearances.admin.done;
  const financePending = !employee.clearances.finance.done;

  if (days < 0) {
    score += 3;
    reasons.push(`Last working day passed ${Math.abs(days)} day${Math.abs(days) === 1 ? '' : 's'} ago`);
  } else if (days <= 2) {
    score += 1;
    reasons.push(days === 0 ? 'Last working day is today' : `Last working day in ${days} day${days === 1 ? '' : 's'}`);
  }

  if (itPending && days <= 2) {
    score += 3;
    reasons.push('IT access clearance still pending near exit');
  } else if (itPending) {
    score += 1;
    reasons.push('IT clearance pending');
  }

  if (adminPending && days < 0) {
    score += 1;
    reasons.push('Admin clearance pending after exit');
  }

  if (isFullyCleared(employee) && (!employee.payDate || netPay(employee) <= 0)) {
    score += 2;
    reasons.push('Fully cleared but final pay details incomplete');
  } else if (financePending && employee.grossPay > 0) {
    score += 1;
    reasons.push('Pay entered while Finance clearance is pending');
  }

  if (reasons.length === 0) reasons.push('Clearance on track');
  return { level: score >= 4 ? 'High' : score >= 2 ? 'Medium' : 'Low', score, reasons };
}

export function canClose(employee: Employee): { ok: boolean; reasons: string[] } {
  const reasons: string[] = [];
  if (!isFullyCleared(employee)) reasons.push('all 6 clearances must be Done');
  if (netPay(employee) <= 0) reasons.push('net final pay must be above NGN 0');
  if (!employee.payDate) reasons.push('pay date is required');
  if (employee.deductions > employee.grossPay) reasons.push('deductions cannot exceed gross pay');
  return { ok: reasons.length === 0, reasons };
}

export const ngn = new Intl.NumberFormat('en-NG', {
  style: 'currency',
  currency: 'NGN',
  maximumFractionDigits: 0,
});

export function formatDate(date: string): string {
  if (!date) return 'Not set';
  return new Intl.DateTimeFormat('en-NG', { day: 'numeric', month: 'short', year: 'numeric' }).format(
    new Date(`${date}T00:00:00`),
  );
}

export function formatDateTime(date: string): string {
  if (!date) return '';
  return new Intl.DateTimeFormat('en-NG', {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(date));
}

export function csvCell(value: string | number): string {
  let text = String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
}

export function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

export interface NextAction {
  employeeId: string;
  employeeName: string;
  department: string;
  owner: string;
  title: string;
  detail: string;
  urgency: number;
  tone: 'critical' | 'warning' | 'ready' | 'normal';
}

export function nextActions(employees: Employee[]): NextAction[] {
  const actions: NextAction[] = [];
  for (const employee of employees) {
    if (employee.closedAt) continue;
    const days = daysUntil(employee.lastWorkingDay);
    const pending = CLEARANCES.filter((item) => !employee.clearances[item.key].done);
    const risk = riskOf(employee);
    if (!employee.clearances.it.done && days <= 0) {
      actions.push({
        employeeId: employee.id,
        employeeName: employee.name,
        department: employee.department,
        owner: 'IT',
        title: 'Revoke access now',
        detail: 'Email, Slack, CRM, WhatsApp and patient systems must be closed before final pay moves.',
        urgency: 100 + Math.abs(days) * 4 + risk.score,
        tone: 'critical',
      });
    } else if (isFullyCleared(employee) && canClose(employee).ok) {
      actions.push({
        employeeId: employee.id,
        employeeName: employee.name,
        department: employee.department,
        owner: 'HR',
        title: 'Close and release final pay',
        detail: `${ngn.format(netPay(employee))} is guarded and ready for ${formatDate(employee.payDate)}.`,
        urgency: 88,
        tone: 'ready',
      });
    } else if (isFullyCleared(employee)) {
      actions.push({
        employeeId: employee.id,
        employeeName: employee.name,
        department: employee.department,
        owner: 'Finance',
        title: 'Complete final pay details',
        detail: `Blocked by ${canClose(employee).reasons.join(', ')}.`,
        urgency: 82,
        tone: 'warning',
      });
    } else if (!employee.clearances.finance.done && employee.grossPay > 0) {
      actions.push({
        employeeId: employee.id,
        employeeName: employee.name,
        department: employee.department,
        owner: 'Finance',
        title: 'Verify deductions before pay run',
        detail: `${ngn.format(netPay(employee))} net is entered while Finance clearance is pending.`,
        urgency: 74 + risk.score,
        tone: 'warning',
      });
    } else if (pending.length > 0) {
      const owner = pending[0].owner;
      actions.push({
        employeeId: employee.id,
        employeeName: employee.name,
        department: employee.department,
        owner,
        title: days < 0 ? 'Clear overdue exit' : days <= 2 ? 'Clear before last day' : 'Keep clearance moving',
        detail: `${pending.map((item) => item.label).join(', ')} pending. Last working day ${formatDate(employee.lastWorkingDay)}.`,
        urgency: 50 + risk.score * 5 + Math.max(0, 3 - days),
        tone: days < 0 ? 'critical' : days <= 2 ? 'warning' : 'normal',
      });
    }
  }
  return actions.sort((a, b) => b.urgency - a.urgency);
}

export interface PayRunGroup {
  payDate: string;
  people: number;
  total: number;
  blocked: number;
}

export function payRunGroups(employees: Employee[]): PayRunGroup[] {
  const groups = new Map<string, PayRunGroup>();
  for (const employee of employees) {
    if (netPay(employee) <= 0) continue;
    const key = employee.payDate || 'Date not set';
    const group = groups.get(key) ?? { payDate: key, people: 0, total: 0, blocked: 0 };
    group.people += 1;
    group.total += netPay(employee);
    if (!employee.closedAt && !canClose(employee).ok) group.blocked += netPay(employee);
    groups.set(key, group);
  }
  return [...groups.values()].sort((a, b) => a.payDate.localeCompare(b.payDate));
}
