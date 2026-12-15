import { useState } from 'react';
import {
  CLEARANCES,
  FINAL_PAY_NOTE,
  canClose,
  clearedCount,
  formatDate,
  formatDateTime,
  isOverdue,
  netPay,
  ngn,
  riskOf,
  statusOf,
  type AuditEvent,
  type ClearanceKey,
  type Employee,
} from '../domain';

interface Props {
  employee: Employee;
  audit: AuditEvent[];
  onToggleClearance: (employee: Employee, key: ClearanceKey) => void;
  onPayChange: (employee: Employee, patch: Partial<Employee>) => void;
  onClose: (employee: Employee) => void;
  onReopen: (employee: Employee, reason: string) => void;
  onEdit: (employee: Employee) => void;
  onDelete: (employee: Employee) => void;
  onExport: (employee: Employee) => void;
  onReminder: (employee: Employee) => void;
}

export default function EmployeeCard({
  employee,
  audit,
  onToggleClearance,
  onPayChange,
  onClose,
  onReopen,
  onEdit,
  onDelete,
  onExport,
  onReminder,
}: Props) {
  const [reopenReason, setReopenReason] = useState('');
  const status = statusOf(employee);
  const risk = riskOf(employee);
  const count = clearedCount(employee);
  const closeCheck = canClose(employee);
  const locked = Boolean(employee.closedAt);
  const employeeAudit = audit.filter((event) => event.employeeId === employee.id).slice(0, 8);

  return (
    <article className={`employee-card ${locked ? 'is-closed' : ''}`}>
      <header className="employee-head">
        <div>
          <div className="employee-title-row">
            <h3>{employee.name}</h3>
            <span className={`status-pill status-${status.toLowerCase().replaceAll(' ', '-')}`}>{status}</span>
            <span className={`risk-pill risk-${risk.level.toLowerCase()}`}>{risk.level} risk</span>
            {isOverdue(employee) && <span className="overdue-pill">Overdue</span>}
          </div>
          <p className="muted">
            {employee.department} · {employee.exitType} · Last working day {formatDate(employee.lastWorkingDay)}
          </p>
        </div>
        <div className="card-actions">
          <button type="button" className="ghost-button" onClick={() => onReminder(employee)}>Copy reminder</button>
          <button type="button" className="ghost-button" onClick={() => onExport(employee)}>Certificate</button>
          <button type="button" className="ghost-button" onClick={() => onEdit(employee)} disabled={locked}>Edit</button>
          <button type="button" className="ghost-button danger" onClick={() => onDelete(employee)}>Delete</button>
        </div>
      </header>

      <div className="progress-row" aria-label={`${count} of 6 clearances done`}>
        <div className="progress-track"><span style={{ width: `${(count / 6) * 100}%` }} /></div>
        <strong>{count}/6 cleared</strong>
      </div>

      <div className="risk-box">
        <strong>Exit Risk Radar</strong>
        <span>{risk.reasons.join(' · ')}</span>
      </div>

      <div className="clearance-grid">
        {CLEARANCES.map((item) => {
          const state = employee.clearances[item.key];
          return (
            <button
              key={item.key}
              type="button"
              className={`clearance ${state.done ? 'done' : ''}`}
              onClick={() => onToggleClearance(employee, item.key)}
              disabled={locked}
              aria-pressed={state.done}
              title={locked ? 'Closed records are locked' : `Mark ${item.label} ${state.done ? 'pending' : 'done'}`}
            >
              <span className="clearance-check" aria-hidden="true">{state.done ? '✓' : ''}</span>
              <span className="clearance-text">
                <strong>{item.label}</strong>
                <small>
                  {state.done
                    ? `Done by ${state.signedBy || item.owner}${state.signedAt ? ` · ${formatDateTime(state.signedAt)}` : ''}`
                    : `Pending · Owner ${item.owner}`}
                </small>
              </span>
              <span className="clearance-state">{state.done ? 'Done' : 'Pending'}</span>
            </button>
          );
        })}
      </div>

      <section className="pay-guard" aria-label={`Final pay guard for ${employee.name}`}>
        <div className="pay-head">
          <div>
            <h4>Final Pay Guard</h4>
            <p>{FINAL_PAY_NOTE}</p>
          </div>
          <div className="net-pay">
            <span>Net final pay</span>
            <strong>{ngn.format(netPay(employee))}</strong>
          </div>
        </div>
        <div className="pay-grid">
          <label>
            Gross pay (NGN)
            <input
              type="number"
              min="0"
              step="1000"
              inputMode="numeric"
              value={employee.grossPay || ''}
              disabled={locked}
              onChange={(event) => onPayChange(employee, { grossPay: Math.max(0, Number(event.target.value) || 0) })}
              placeholder="0"
            />
          </label>
          <label>
            Deductions (NGN)
            <input
              type="number"
              min="0"
              step="1000"
              inputMode="numeric"
              value={employee.deductions || ''}
              disabled={locked}
              onChange={(event) => onPayChange(employee, { deductions: Math.max(0, Number(event.target.value) || 0) })}
              placeholder="0"
            />
          </label>
          <label>
            Final pay (NGN)
            <input type="text" value={ngn.format(netPay(employee))} readOnly aria-label="Calculated net final pay" />
          </label>
          <label>
            Pay date
            <input
              type="date"
              value={employee.payDate}
              disabled={locked}
              onChange={(event) => onPayChange(employee, { payDate: event.target.value })}
            />
          </label>
        </div>
        {employee.grossPay > 0 && !employee.clearances.finance.done && !locked && (
          <p className="warning-note">Finance clearance is still pending. Pay is entered, but this record cannot close yet.</p>
        )}
        {employee.deductions > employee.grossPay && (
          <p className="warning-note">Deductions exceed gross pay. Correct the figures before closing.</p>
        )}
      </section>

      <footer className="employee-foot">
        {!locked ? (
          <>
            <button type="button" className="primary-button" disabled={!closeCheck.ok} onClick={() => onClose(employee)}>
              Close record
            </button>
            {!closeCheck.ok && <span className="muted">To close: {closeCheck.reasons.join(', ')}.</span>}
          </>
        ) : (
          <div className="reopen-row">
            <span className="locked-note">Locked {formatDateTime(employee.closedAt)}</span>
            <input
              value={reopenReason}
              onChange={(event) => setReopenReason(event.target.value)}
              placeholder="Reason to reopen"
              aria-label="Reason to reopen record"
            />
            <button
              type="button"
              className="ghost-button"
              disabled={reopenReason.trim().length < 4}
              onClick={() => onReopen(employee, reopenReason.trim())}
            >
              Reopen
            </button>
          </div>
        )}
      </footer>

      {employeeAudit.length > 0 && (
        <details className="audit-trail">
          <summary>Audit trail ({employeeAudit.length})</summary>
          <ul>
            {employeeAudit.map((event) => (
              <li key={event.id}>
                <strong>{event.action}</strong> by {event.actor} · {formatDateTime(event.createdAt)}
                {event.detail && <span> · {event.detail}</span>}
              </li>
            ))}
          </ul>
        </details>
      )}
    </article>
  );
}
