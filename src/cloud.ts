import type { AuditEvent, Employee } from './domain';
import { getSupabase } from './supabaseClient';

interface EmployeeRow {
  id: string;
  owner_id: string;
  name: string;
  department: string;
  exit_type: Employee['exitType'];
  last_working_day: string;
  clearances: Employee['clearances'];
  gross_pay: number;
  deductions: number;
  pay_date: string | null;
  closed_at: string | null;
  created_at: string;
  updated_at: string;
}

interface AuditRow {
  id: string;
  owner_id: string;
  employee_id: string;
  employee_name: string;
  action: string;
  actor: string;
  detail: string;
  created_at: string;
}

function toRow(employee: Employee, ownerId: string): EmployeeRow {
  return {
    id: employee.id,
    owner_id: ownerId,
    name: employee.name,
    department: employee.department,
    exit_type: employee.exitType,
    last_working_day: employee.lastWorkingDay,
    clearances: employee.clearances,
    gross_pay: employee.grossPay,
    deductions: employee.deductions,
    pay_date: employee.payDate || null,
    closed_at: employee.closedAt || null,
    created_at: employee.createdAt,
    updated_at: employee.updatedAt,
  };
}

function fromRow(row: EmployeeRow): Employee {
  return {
    id: row.id,
    name: row.name,
    department: row.department,
    exitType: row.exit_type,
    lastWorkingDay: row.last_working_day,
    clearances: row.clearances,
    grossPay: Number(row.gross_pay) || 0,
    deductions: Number(row.deductions) || 0,
    payDate: row.pay_date ?? '',
    closedAt: row.closed_at ?? '',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function fetchCloudWorkspace(): Promise<{ employees: Employee[]; audit: AuditEvent[] }> {
  const supabase = await getSupabase();
  if (!supabase) throw new Error('Supabase is not configured');
  const [employeesResult, auditResult] = await Promise.all([
    supabase.from('clearexit_employees').select('*').order('created_at', { ascending: false }),
    supabase.from('clearexit_audit_events').select('*').order('created_at', { ascending: false }).limit(500),
  ]);
  if (employeesResult.error) throw employeesResult.error;
  if (auditResult.error) throw auditResult.error;
  return {
    employees: (employeesResult.data as EmployeeRow[]).map(fromRow),
    audit: (auditResult.data as AuditRow[]).map((row) => ({
      id: row.id,
      employeeId: row.employee_id,
      employeeName: row.employee_name,
      action: row.action,
      actor: row.actor,
      detail: row.detail,
      createdAt: row.created_at,
    })),
  };
}

export async function upsertCloudEmployee(employee: Employee, ownerId: string): Promise<void> {
  const supabase = await getSupabase();
  if (!supabase) return;
  const { error } = await supabase.from('clearexit_employees').upsert(toRow(employee, ownerId));
  if (error) throw error;
}

export async function deleteCloudEmployee(employeeId: string): Promise<void> {
  const supabase = await getSupabase();
  if (!supabase) return;
  const { error } = await supabase.from('clearexit_employees').delete().eq('id', employeeId);
  if (error) throw error;
}

export async function insertCloudAudit(event: AuditEvent, ownerId: string): Promise<void> {
  const supabase = await getSupabase();
  if (!supabase) return;
  const row: AuditRow = {
    id: event.id,
    owner_id: ownerId,
    employee_id: event.employeeId,
    employee_name: event.employeeName,
    action: event.action,
    actor: event.actor,
    detail: event.detail,
    created_at: event.createdAt,
  };
  const { error } = await supabase.from('clearexit_audit_events').insert(row);
  if (error && error.code !== '23505') throw error;
}
