import { describe, expect, it } from 'vitest';
import {
  canClose,
  csvCell,
  emptyClearances,
  isOverdue,
  netPay,
  nextActions,
  payRunGroups,
  riskOf,
  statusOf,
  todayIso,
  type Employee,
} from './domain';

function employee(patch: Partial<Employee> = {}): Employee {
  const now = new Date().toISOString();
  return {
    id: 'test-id',
    name: 'Test Employee',
    department: 'Engineering',
    exitType: 'Resignation',
    lastWorkingDay: todayIso(),
    clearances: emptyClearances(),
    grossPay: 0,
    deductions: 0,
    payDate: '',
    closedAt: '',
    createdAt: now,
    updatedAt: now,
    ...patch,
  };
}

describe('ClearExit status rules', () => {
  it('moves from Not Started to In Progress to Ready for Final Pay', () => {
    const record = employee();
    expect(statusOf(record)).toBe('Not Started');
    record.clearances.handover.done = true;
    expect(statusOf(record)).toBe('In Progress');
    for (const state of Object.values(record.clearances)) state.done = true;
    expect(statusOf(record)).toBe('Ready for Final Pay');
    record.closedAt = new Date().toISOString();
    expect(statusOf(record)).toBe('Closed');
  });

  it('blocks closing until clearance and pay details are complete', () => {
    const record = employee({ grossPay: 500000, deductions: 20000, payDate: todayIso() });
    expect(canClose(record).ok).toBe(false);
    for (const state of Object.values(record.clearances)) state.done = true;
    expect(canClose(record)).toEqual({ ok: true, reasons: [] });
    expect(netPay(record)).toBe(480000);
  });

  it('flags overdue IT clearance as high risk', () => {
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    const record = employee({ lastWorkingDay: yesterday.toISOString().slice(0, 10) });
    expect(isOverdue(record)).toBe(true);
    expect(riskOf(record).level).toBe('High');
    expect(riskOf(record).reasons.join(' ')).toContain('IT access');
  });

  it('sanitises CSV formula injection', () => {
    expect(csvCell('=2+2')).toBe('"\'=2+2"');
    expect(csvCell('Ada "Boss"')).toBe('"Ada ""Boss"""');
  });
});


describe('operations intelligence', () => {
  it('puts overdue IT access revocation first', () => {
    const record = employee({ lastWorkingDay: '2020-01-01' });
    const actions = nextActions([record]);
    expect(actions[0].title).toBe('Revoke access now');
    expect(actions[0].owner).toBe('IT');
  });

  it('groups final pay by pay date and flags blocked money', () => {
    const record = employee({ grossPay: 500000, deductions: 50000, payDate: '2026-12-31' });
    expect(payRunGroups([record])).toEqual([
      { payDate: '2026-12-31', people: 1, total: 450000, blocked: 450000 },
    ]);
  });
});
