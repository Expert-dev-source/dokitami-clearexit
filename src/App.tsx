import { useEffect, useMemo, useRef, useState } from 'react';
import AuthPanel from './components/AuthPanel';
import EmployeeCard from './components/EmployeeCard';
import EmployeeForm, { type EmployeeDraft } from './components/EmployeeForm';
import OperationsPanel, { type ImportedEmployee } from './components/OperationsPanel';
import WidgetHelp from './components/WidgetHelp';
import { deleteCloudEmployee, fetchCloudWorkspace, insertCloudAudit, upsertCloudEmployee } from './cloud';
import {
  CLEARANCES,
  FINAL_PAY_NOTE,
  csvCell,
  daysUntil,
  emptyClearances,
  escapeHtml,
  formatDate,
  isFullyCleared,
  isOverdue,
  netPay,
  newId,
  ngn,
  riskOf,
  statusOf,
  todayIso,
  type AuditEvent,
  type ClearanceKey,
  type Employee,
  type Status,
} from './domain';
import { clearLocalData, hasStoredEmployees, loadActor, loadAudit, loadEmployees, saveActor, saveAudit, saveEmployees } from './storage';
import { getSupabase, supabaseConfigured } from './supabaseClient';

type RoleFilter = 'All roles' | 'HR' | 'Manager' | 'IT' | 'Admin' | 'Finance';
type SortMode = 'risk' | 'lastDay' | 'name';

function sampleEmployees(): Employee[] {
  const now = new Date().toISOString();
  const make = (
    name: string,
    department: string,
    exitType: Employee['exitType'],
    offset: number,
    done: ClearanceKey[],
    grossPay: number,
    deductions: number,
    payOffset?: number,
    closed = false,
  ): Employee => {
    const clearances = emptyClearances();
    for (const key of done) {
      clearances[key] = { done: true, signedBy: 'Demo HR', signedAt: now, note: '' };
    }
    const date = new Date();
    date.setDate(date.getDate() + offset);
    const payDate = new Date();
    if (payOffset !== undefined) payDate.setDate(payDate.getDate() + payOffset);
    return {
      id: newId(),
      name,
      department,
      exitType,
      lastWorkingDay: date.toISOString().slice(0, 10),
      clearances,
      grossPay,
      deductions,
      payDate: payOffset === undefined ? '' : payDate.toISOString().slice(0, 10),
      closedAt: closed ? now : '',
      createdAt: now,
      updatedAt: now,
    };
  };
  return [
    make('Demo: Adaeze Okafor', 'Clinical', 'Resignation', -2, ['handover', 'manager', 'hr'], 850000, 42000),
    make('Demo: Tunde Bello', 'Engineering', 'End of Contract', 1, ['handover', 'manager', 'it', 'admin', 'hr'], 1200000, 60000),
    make('Demo: Maryam Yusuf', 'Operations', 'Resignation', 6, ['handover'], 620000, 0),
    make('Demo: Ngozi Eze', 'Finance', 'Resignation', -5, ['handover', 'manager', 'it', 'admin', 'finance', 'hr'], 980000, 35000, 12),
    make('Demo: Ibrahim Musa', 'Clinical', 'End of Contract', -18, ['handover', 'manager', 'it', 'admin', 'finance', 'hr'], 760000, 20000, -3, true),
  ];
}

export default function App() {
  const [employees, setEmployees] = useState<Employee[]>(() => (hasStoredEmployees() ? loadEmployees() : sampleEmployees()));
  const [audit, setAudit] = useState<AuditEvent[]>(() => loadAudit());
  const [actor, setActor] = useState(() => loadActor());
  const [editing, setEditing] = useState<Employee | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All statuses' | Status>('All statuses');
  const [departmentFilter, setDepartmentFilter] = useState('All departments');
  const [roleFilter, setRoleFilter] = useState<RoleFilter>('All roles');
  const [sortMode, setSortMode] = useState<SortMode>('risk');
  const [notice, setNotice] = useState(() => (hasStoredEmployees() ? '' : 'Demo records are loaded so the risk, pay and clearance workflow is visible immediately. Clear local data anytime to start fresh.'));
  const [userId, setUserId] = useState('');
  const [userEmail, setUserEmail] = useState('');
  const [syncState, setSyncState] = useState(supabaseConfigured ? 'Demo workspace' : 'Offline demo');
  const employeesRef = useRef(employees);
  employeesRef.current = employees;

  useEffect(() => saveEmployees(employees), [employees]);
  useEffect(() => saveAudit(audit), [audit]);
  useEffect(() => saveActor(actor), [actor]);

  useEffect(() => {
    if (!supabaseConfigured) return;
    let active = true;
    let unsubscribe: (() => void) | undefined;

    async function loadSession() {
      const client = await getSupabase();
      if (!client || !active) return;
      const { data } = await client.auth.getSession();
      if (!active) return;
      const user = data.session?.user;
      setUserId(user?.id ?? '');
      setUserEmail(user?.email ?? '');
      if (user) await loadCloud();
    }

    async function loadCloud() {
      setSyncState('Syncing');
      try {
        const workspace = await fetchCloudWorkspace();
        if (!active) return;
        setEmployees(workspace.employees);
        setAudit(workspace.audit);
        setSyncState('Cloud saved');
      } catch {
        if (active) setSyncState('Cloud error, local safe');
      }
    }

    void loadSession();
    void getSupabase().then((client) => {
      if (!client || !active) return;
      const { data: listener } = client.auth.onAuthStateChange((_event, session) => {
        const user = session?.user;
        setUserId(user?.id ?? '');
        setUserEmail(user?.email ?? '');
        if (user) void loadCloud();
        else setSyncState('Demo workspace');
      });
      unsubscribe = () => listener.subscription.unsubscribe();
    });
    return () => {
      active = false;
      unsubscribe?.();
    };
  }, []);

  function record(employee: Employee, action: string, detail = '') {
    const event: AuditEvent = {
      id: newId(),
      employeeId: employee.id,
      employeeName: employee.name,
      action,
      actor: actor.trim() || 'HR Admin',
      detail,
      createdAt: new Date().toISOString(),
    };
    setAudit((current) => [event, ...current].slice(0, 500));
    if (userId) {
      void insertCloudAudit(event, userId).catch(() => setSyncState('Cloud error, local safe'));
    }
    return event;
  }

  function persistEmployee(employee: Employee) {
    if (!userId) return;
    setSyncState('Saving');
    void upsertCloudEmployee(employee, userId)
      .then(() => setSyncState('Cloud saved'))
      .catch(() => setSyncState('Cloud error, local safe'));
  }

  function replaceEmployee(next: Employee) {
    setEmployees((current) => current.map((item) => (item.id === next.id ? next : item)));
    persistEmployee(next);
  }

  function saveDraft(draft: EmployeeDraft) {
    const now = new Date().toISOString();
    if (editing) {
      const next = { ...editing, ...draft, updatedAt: now };
      replaceEmployee(next);
      record(next, 'Employee updated', `${draft.department}, last day ${formatDate(draft.lastWorkingDay)}`);
      setEditing(null);
      setNotice(`${draft.name} updated.`);
      return;
    }
    const employee: Employee = {
      id: newId(),
      ...draft,
      clearances: emptyClearances(),
      grossPay: 0,
      deductions: 0,
      payDate: '',
      closedAt: '',
      createdAt: now,
      updatedAt: now,
    };
    setEmployees((current) => [employee, ...current]);
    persistEmployee(employee);
    record(employee, 'Employee added', `${draft.department}, ${draft.exitType}`);
    setNotice(`${draft.name} added. Clearance is Not Started.`);
  }

  function toggleClearance(employee: Employee, key: ClearanceKey) {
    if (employee.closedAt) return;
    const item = CLEARANCES.find((clearance) => clearance.key === key);
    const current = employee.clearances[key];
    const now = new Date().toISOString();
    const next: Employee = {
      ...employee,
      clearances: {
        ...employee.clearances,
        [key]: current.done
          ? { done: false, signedBy: '', signedAt: '', note: '' }
          : { done: true, signedBy: actor.trim() || item?.owner || 'HR Admin', signedAt: now, note: '' },
      },
      updatedAt: now,
    };
    replaceEmployee(next);
    record(next, `${item?.label ?? key} clearance ${current.done ? 'reopened' : 'signed'}`, current.done ? 'Marked Pending' : 'Marked Done');
  }

  function payChange(employee: Employee, patch: Partial<Employee>) {
    if (employee.closedAt) return;
    const next = { ...employee, ...patch, updatedAt: new Date().toISOString() };
    replaceEmployee(next);
  }

  function closeRecord(employee: Employee) {
    const next = { ...employee, closedAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
    replaceEmployee(next);
    record(next, 'Record closed', `Net final pay ${ngn.format(netPay(employee))}, pay date ${formatDate(employee.payDate)}`);
    setNotice(`${employee.name} closed and locked.`);
  }

  function reopenRecord(employee: Employee, reason: string) {
    const next = { ...employee, closedAt: '', updatedAt: new Date().toISOString() };
    replaceEmployee(next);
    record(next, 'Record reopened', reason);
    setNotice(`${employee.name} reopened. Reason saved to audit trail.`);
  }

  function deleteRecord(employee: Employee) {
    if (!window.confirm(`Delete ${employee.name}? This removes the local and cloud record.`)) return;
    setEmployees((current) => current.filter((item) => item.id !== employee.id));
    if (editing?.id === employee.id) setEditing(null);
    record(employee, 'Employee deleted', employee.department);
    if (userId) {
      void deleteCloudEmployee(employee.id).catch(() => setSyncState('Cloud error, local safe'));
    }
    setNotice(`${employee.name} deleted.`);
  }

  function loadSamples() {
    const samples = sampleEmployees();
    setEmployees((current) => [...samples, ...current]);
    samples.forEach(persistEmployee);
    setNotice('Demo records loaded. They are labelled Demo and can be deleted anytime.');
  }

  function importEmployees(rows: ImportedEmployee[]) {
    const now = new Date().toISOString();
    const imported: Employee[] = rows.map((row) => ({
      id: newId(),
      ...row,
      clearances: emptyClearances(),
      closedAt: '',
      createdAt: now,
      updatedAt: now,
    }));
    setEmployees((current) => [...imported, ...current]);
    imported.forEach((employee) => {
      persistEmployee(employee);
      record(employee, 'Employee imported', `${employee.department}, ${employee.exitType}`);
    });
    setNotice(`${imported.length} employee${imported.length === 1 ? '' : 's'} imported. Clearance queues are ready.`);
  }

  function focusEmployee(employee: Employee, owner: string) {
    setSearch(employee.name.replace(/^Demo: /, ''));
    setStatusFilter('All statuses');
    setDepartmentFilter('All departments');
    setRoleFilter(owner === 'Manager' || owner === 'IT' || owner === 'Admin' || owner === 'Finance' ? owner : 'All roles');
    document.getElementById('employees')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function clearAllLocal() {
    if (!window.confirm('Clear local ClearExit data on this device? Cloud data is not deleted.')) return;
    clearLocalData();
    setEmployees([]);
    setAudit([]);
    setEditing(null);
    setNotice('Local data cleared.');
  }

  function exportCsv() {
    const header = ['Name', 'Department', 'Exit type', 'Last working day', 'Status', 'Risk', 'Cleared', 'Gross pay NGN', 'Deductions NGN', 'Final pay NGN', 'Pay date'];
    const rows = employees.map((employee) => [
      employee.name,
      employee.department,
      employee.exitType,
      employee.lastWorkingDay,
      statusOf(employee),
      riskOf(employee).level,
      `${CLEARANCES.filter((item) => employee.clearances[item.key].done).length}/6`,
      employee.grossPay,
      employee.deductions,
      netPay(employee),
      employee.payDate,
    ]);
    const csv = [header, ...rows].map((row) => row.map(csvCell).join(',')).join('\n');
    download(new Blob([csv], { type: 'text/csv;charset=utf-8' }), 'dokitami-clearexit-export.csv');
    setNotice('CSV exported for HR and Finance.');
  }

  function exportCertificate(employee: Employee) {
    const rows = CLEARANCES.map((item) => {
      const state = employee.clearances[item.key];
      return `<tr><td>${escapeHtml(item.label)}</td><td>${state.done ? 'Done' : 'Pending'}</td><td>${escapeHtml(state.signedBy || '-')}</td><td>${escapeHtml(state.signedAt ? formatDate(state.signedAt.slice(0, 10)) : '-')}</td></tr>`;
    }).join('');
    const html = `<!doctype html><html><head><meta charset="utf-8"><title>ClearExit certificate - ${escapeHtml(employee.name)}</title><style>body{font-family:Arial,sans-serif;color:#0b1f35;max-width:760px;margin:40px auto;padding:24px}h1{margin-bottom:4px}.brand{font-size:28px}.brand em{color:#1450b4}.brand strong{color:#00a651}table{width:100%;border-collapse:collapse;margin:20px 0}td,th{border:1px solid #d7e5dc;padding:10px;text-align:left}th{background:#eaf7f0}.note{background:#fff8d6;padding:14px;border-radius:12px}</style></head><body><div class="brand"><em>Dokita</em><strong>mi</strong> ClearExit</div><h1>Employee clearance certificate</h1><p><strong>${escapeHtml(employee.name)}</strong> · ${escapeHtml(employee.department)} · ${escapeHtml(employee.exitType)}</p><p>Last working day: ${formatDate(employee.lastWorkingDay)} · Status: ${statusOf(employee)} · Risk: ${riskOf(employee).level}</p><table><thead><tr><th>Clearance</th><th>State</th><th>Signed by</th><th>Date</th></tr></thead><tbody>${rows}</tbody></table><p>Gross pay: ${ngn.format(employee.grossPay)} · Deductions: ${ngn.format(employee.deductions)} · <strong>Final pay: ${ngn.format(netPay(employee))}</strong> · Pay date: ${formatDate(employee.payDate)}</p><p class="note">${FINAL_PAY_NOTE}</p><p>Generated ${formatDate(todayIso())} by Dokitami ClearExit.</p></body></html>`;
    download(new Blob([html], { type: 'text/html;charset=utf-8' }), `clearexit-${employee.name.toLowerCase().replaceAll(/[^a-z0-9]+/g, '-')}.html`);
    setNotice(`Clearance certificate downloaded for ${employee.name}.`);
  }

  function copyReminder(employee: Employee) {
    const pending = CLEARANCES.filter((item) => !employee.clearances[item.key].done);
    const text =
      pending.length === 0
        ? `Hello team, ${employee.name} is fully cleared. Final pay is ${ngn.format(netPay(employee))} for ${formatDate(employee.payDate)}. Thank you.`
        : `Hello team, clearance reminder for ${employee.name} (${employee.department}). Last working day: ${formatDate(employee.lastWorkingDay)}. Pending: ${pending.map((item) => `${item.label} (${item.owner})`).join(', ')}. Please sign off in Dokitami ClearExit today.`;
    void navigator.clipboard?.writeText(text).catch(() => undefined);
    setNotice(`Reminder copied for ${employee.name}. Paste it into WhatsApp, Slack or email.`);
  }

  const departments = useMemo(
    () => ['All departments', ...Array.from(new Set(employees.map((item) => item.department))).sort()],
    [employees],
  );

  const visible = useMemo(() => {
    const query = search.trim().toLowerCase();
    const filtered = employees.filter((employee) => {
      if (query && !`${employee.name} ${employee.department} ${employee.exitType}`.toLowerCase().includes(query)) return false;
      if (statusFilter !== 'All statuses' && statusOf(employee) !== statusFilter) return false;
      if (departmentFilter !== 'All departments' && employee.department !== departmentFilter) return false;
      if (roleFilter !== 'All roles' && roleFilter !== 'HR') {
        const relevant = CLEARANCES.filter((item) => item.owner === roleFilter);
        if (!relevant.some((item) => !employee.clearances[item.key].done)) return false;
      }
      return true;
    });
    return [...filtered].sort((a, b) => {
      if (sortMode === 'name') return a.name.localeCompare(b.name);
      if (sortMode === 'lastDay') return a.lastWorkingDay.localeCompare(b.lastWorkingDay);
      return riskOf(b).score - riskOf(a).score || a.lastWorkingDay.localeCompare(b.lastWorkingDay);
    });
  }, [employees, search, statusFilter, departmentFilter, roleFilter, sortMode]);

  const stats = useMemo(() => {
    const open = employees.filter((item) => !item.closedAt);
    return {
      total: employees.length,
      fullyCleared: employees.filter(isFullyCleared).length,
      totalFinalPay: employees.reduce((sum, item) => sum + netPay(item), 0),
      overdue: employees.filter(isOverdue).length,
      highRisk: open.filter((item) => riskOf(item).level === 'High').length,
      payAtRisk: open.filter((item) => riskOf(item).level === 'High').reduce((sum, item) => sum + netPay(item), 0),
      dueSoon: open.filter((item) => item.payDate && daysUntil(item.payDate) >= 0 && daysUntil(item.payDate) <= 7).length,
      exitsThisMonth: employees.filter((item) => item.lastWorkingDay.slice(0, 7) === todayIso().slice(0, 7)).length,
    };
  }, [employees]);

  const bottlenecks = useMemo(
    () =>
      CLEARANCES.map((item) => ({
        ...item,
        pending: employees.filter((employee) => !employee.closedAt && !employee.clearances[item.key].done).length,
      })).sort((a, b) => b.pending - a.pending),
    [employees],
  );

  return (
    <div className="app-shell">
      <header className="topbar">
        <a className="wordmark" href="/" aria-label="Dokitami ClearExit home">
          <span className="wordmark-dokita">Dokita</span><span className="wordmark-mi">mi</span>
          <span className="wordmark-product">ClearExit</span>
        </a>
        <div className="topbar-actions">
          <span className={`sync-badge ${userEmail ? 'cloud' : ''}`}>{syncState}</span>
          <label className="actor-field">
            Sign-offs as
            <input value={actor} onChange={(event) => setActor(event.target.value)} aria-label="Your name for clearance sign-offs" />
          </label>
        </div>
      </header>

      <main>
        <section className="hero">
          <div>
            <p className="eyebrow light">Mini Employee Offboarding Tracker</p>
            <h1>Every clearance <em>signed.</em><br />Every access <em>closed.</em></h1>
            <p className="hero-copy">
              Dokitami ClearExit guards final pay, flags exit risk before access leaks, and proves who signed each
              clearance and when.
            </p>
            <div className="hero-actions">
              <a className="mint-button" href="#employees">Review exits</a>
              <a className="outline-button" href="#operations">Open command centre</a>
              <button type="button" className="outline-button" onClick={exportCsv} disabled={employees.length === 0}>Export CSV</button>
            </div>
          </div>
          <div className="hero-card" aria-label="Exit risk summary">
            <span>Pay at risk</span>
            <strong>{ngn.format(stats.payAtRisk)}</strong>
            <p>{stats.highRisk} high risk exit{stats.highRisk === 1 ? ' needs' : 's need'} action now.</p>
            <div className="hero-card-row"><span>Overdue</span><b>{stats.overdue}</b></div>
            <div className="hero-card-row"><span>Pay due in 7 days</span><b>{stats.dueSoon}</b></div>
            <div className="hero-card-row"><span>Exits this month</span><b>{stats.exitsThisMonth}</b></div>
          </div>
        </section>

        {notice && <p className="notice" role="status">{notice}</p>}

        <section className="stats-grid" aria-label="Offboarding dashboard">
          <Stat label="Total exits" value={String(stats.total)} hint="All records" />
          <Stat label="Fully cleared" value={String(stats.fullyCleared)} hint="6 of 6 signed" />
          <Stat label="Total final pay" value={ngn.format(stats.totalFinalPay)} hint="Net NGN" />
          <Stat label="Overdue" value={String(stats.overdue)} hint="Past last day, not closed" />
        </section>

        <OperationsPanel employees={employees} audit={audit} onFocus={focusEmployee} onImport={importEmployees} />

        <section className="layout-grid">
          <aside className="side-column">
            <EmployeeForm editing={editing} onSave={saveDraft} onCancelEdit={() => setEditing(null)} />
            <AuthPanel userEmail={userEmail} syncState={syncState} />
            <section className="panel bottleneck-panel">
              <p className="eyebrow">Bottleneck radar</p>
              <h2>Where exits get stuck</h2>
              {bottlenecks.map((item) => (
                <div className="bottleneck-row" key={item.key}>
                  <span>{item.label}</span>
                  <div className="mini-track"><span style={{ width: `${employees.length ? (item.pending / employees.length) * 100 : 0}%` }} /></div>
                  <strong>{item.pending}</strong>
                </div>
              ))}
              <p className="muted">Pending count across open exits. IT pending near last day raises risk fastest.</p>
              <button type="button" className="text-button danger-text" onClick={clearAllLocal}>Clear local data on this device</button>
            </section>
          </aside>

          <section className="employees-column" id="employees">
            <div className="toolbar panel">
              <label className="search-field">
                Search
                <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Name, department or exit type" />
              </label>
              <label>
                Status
                <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as typeof statusFilter)}>
                  <option>All statuses</option>
                  <option>Not Started</option>
                  <option>In Progress</option>
                  <option>Ready for Final Pay</option>
                  <option>Closed</option>
                </select>
              </label>
              <label>
                Department
                <select value={departmentFilter} onChange={(event) => setDepartmentFilter(event.target.value)}>
                  {departments.map((item) => <option key={item}>{item}</option>)}
                </select>
              </label>
              <label>
                Role queue
                <select value={roleFilter} onChange={(event) => setRoleFilter(event.target.value as RoleFilter)}>
                  <option>All roles</option><option>HR</option><option>Manager</option><option>IT</option><option>Admin</option><option>Finance</option>
                </select>
              </label>
              <label>
                Sort
                <select value={sortMode} onChange={(event) => setSortMode(event.target.value as SortMode)}>
                  <option value="risk">Highest risk</option>
                  <option value="lastDay">Last working day</option>
                  <option value="name">Name</option>
                </select>
              </label>
            </div>

            {visible.length === 0 ? (
              <section className="empty-state panel">
                <p className="eyebrow">No exits to show</p>
                <h2>{employees.length === 0 ? 'Add your first exiting employee' : 'No records match those filters'}</h2>
                <p className="muted">
                  {employees.length === 0
                    ? 'Use the Add employee form, or load clearly labelled demo records to see Risk Radar and Final Pay Guard working.'
                    : 'Clear search or choose All statuses, All departments and All roles.'}
                </p>
                {employees.length === 0 && (
                  <button type="button" className="primary-button" onClick={loadSamples}>Load demo records</button>
                )}
              </section>
            ) : (
              <div className="employee-list">
                {visible.map((employee) => (
                  <EmployeeCard
                    key={employee.id}
                    employee={employee}
                    audit={audit}
                    onToggleClearance={toggleClearance}
                    onPayChange={payChange}
                    onClose={closeRecord}
                    onReopen={reopenRecord}
                    onEdit={setEditing}
                    onDelete={deleteRecord}
                    onExport={exportCertificate}
                    onReminder={copyReminder}
                  />
                ))}
              </div>
            )}
          </section>
        </section>
      </main>

      <footer className="footer">
        <span><em>Dokita</em><strong>mi</strong> ClearExit</span>
        <span>Secure offboarding for HR, IT, Admin and Finance.</span>
        <button type="button" className="text-button" onClick={() => window.dispatchEvent(new Event('clearexit:open-help'))}>Clearance help</button>
        <a href="https://widgetflow.co" target="_blank" rel="noreferrer">Widgetflow, lead capture widgets for websites</a>
      </footer>

      <WidgetHelp />
    </div>
  );
}

function Stat({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <article className="stat-card">
      <span>{label}</span>
      <strong>{value}</strong>
      <small>{hint}</small>
    </article>
  );
}

function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
