import { CLEARANCES, emptyClearances, type AuditEvent, type Employee } from './domain';

const EMPLOYEES_KEY = 'dokitami-clearexit-employees-v1';
const AUDIT_KEY = 'dokitami-clearexit-audit-v1';
const ACTOR_KEY = 'dokitami-clearexit-actor-v1';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function normaliseEmployee(value: unknown): Employee | null {
  if (!isRecord(value) || typeof value.id !== 'string' || typeof value.name !== 'string') return null;
  const clearances = emptyClearances();
  if (isRecord(value.clearances)) {
    for (const item of CLEARANCES) {
      const state = value.clearances[item.key];
      if (isRecord(state)) {
        clearances[item.key] = {
          done: state.done === true,
          signedBy: typeof state.signedBy === 'string' ? state.signedBy : '',
          signedAt: typeof state.signedAt === 'string' ? state.signedAt : '',
          note: typeof state.note === 'string' ? state.note : '',
        };
      }
    }
  }
  return {
    id: value.id,
    name: value.name,
    department: typeof value.department === 'string' ? value.department : '',
    exitType:
      value.exitType === 'Termination' || value.exitType === 'End of Contract' || value.exitType === 'Other'
        ? value.exitType
        : 'Resignation',
    lastWorkingDay: typeof value.lastWorkingDay === 'string' ? value.lastWorkingDay : '',
    clearances,
    grossPay: typeof value.grossPay === 'number' && Number.isFinite(value.grossPay) ? Math.max(0, value.grossPay) : 0,
    deductions:
      typeof value.deductions === 'number' && Number.isFinite(value.deductions) ? Math.max(0, value.deductions) : 0,
    payDate: typeof value.payDate === 'string' ? value.payDate : '',
    closedAt: typeof value.closedAt === 'string' ? value.closedAt : '',
    createdAt: typeof value.createdAt === 'string' ? value.createdAt : new Date().toISOString(),
    updatedAt: typeof value.updatedAt === 'string' ? value.updatedAt : new Date().toISOString(),
  };
}

export function loadEmployees(): Employee[] {
  try {
    const raw = localStorage.getItem(EMPLOYEES_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map(normaliseEmployee).filter((item): item is Employee => item !== null);
  } catch {
    return [];
  }
}

export function hasStoredEmployees(): boolean {
  try {
    return localStorage.getItem(EMPLOYEES_KEY) !== null;
  } catch {
    return false;
  }
}

export function saveEmployees(employees: Employee[]): void {
  try {
    localStorage.setItem(EMPLOYEES_KEY, JSON.stringify(employees));
  } catch {
    // Storage can be full or blocked. The app keeps working in memory.
  }
}

export function loadAudit(): AuditEvent[] {
  try {
    const raw = localStorage.getItem(AUDIT_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as AuditEvent[]) : [];
  } catch {
    return [];
  }
}

export function saveAudit(events: AuditEvent[]): void {
  try {
    localStorage.setItem(AUDIT_KEY, JSON.stringify(events.slice(0, 500)));
  } catch {
    // Keep the session usable if storage is unavailable.
  }
}

export function loadActor(): string {
  try {
    return localStorage.getItem(ACTOR_KEY) || 'HR Admin';
  } catch {
    return 'HR Admin';
  }
}

export function saveActor(actor: string): void {
  try {
    localStorage.setItem(ACTOR_KEY, actor);
  } catch {
    // Non essential preference.
  }
}

export function clearLocalData(): void {
  try {
    localStorage.removeItem(EMPLOYEES_KEY);
    localStorage.removeItem(AUDIT_KEY);
  } catch {
    // Nothing else to clear.
  }
}
