import { useEffect, useState, type FormEvent } from 'react';
import { EXIT_TYPES, type Employee, type ExitType } from '../domain';

export interface EmployeeDraft {
  name: string;
  department: string;
  exitType: ExitType;
  lastWorkingDay: string;
}

interface Props {
  editing: Employee | null;
  onSave: (draft: EmployeeDraft) => void;
  onCancelEdit: () => void;
}

const DEPARTMENTS = ['Clinical', 'Operations', 'Brand & Creative', 'Engineering', 'Finance', 'Human Resources', 'Admin', 'Sales'];

export default function EmployeeForm({ editing, onSave, onCancelEdit }: Props) {
  const [name, setName] = useState('');
  const [department, setDepartment] = useState('');
  const [exitType, setExitType] = useState<ExitType>('Resignation');
  const [lastWorkingDay, setLastWorkingDay] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (editing) {
      setName(editing.name);
      setDepartment(editing.department);
      setExitType(editing.exitType);
      setLastWorkingDay(editing.lastWorkingDay);
    } else {
      setName('');
      setDepartment('');
      setExitType('Resignation');
      setLastWorkingDay('');
    }
    setError('');
  }, [editing]);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (name.trim().length < 2) return setError('Enter the employee full name.');
    if (department.trim().length < 2) return setError('Enter the department.');
    if (!lastWorkingDay) return setError('Choose the last working day.');
    onSave({ name: name.trim(), department: department.trim(), exitType, lastWorkingDay });
    if (!editing) {
      setName('');
      setDepartment('');
      setLastWorkingDay('');
    }
  }

  return (
    <form className="panel employee-form" onSubmit={submit}>
      <div className="panel-head">
        <div>
          <p className="eyebrow">New exit</p>
          <h2>{editing ? `Edit ${editing.name}` : 'Add employee'}</h2>
        </div>
        {editing && (
          <button type="button" className="ghost-button" onClick={onCancelEdit}>Cancel edit</button>
        )}
      </div>
      <label>
        Employee name
        <input value={name} onChange={(event) => setName(event.target.value)} placeholder="Full name" autoComplete="off" />
      </label>
      <label>
        Department
        <input
          value={department}
          onChange={(event) => setDepartment(event.target.value)}
          placeholder="Department"
          list="departments"
          autoComplete="off"
        />
        <datalist id="departments">
          {DEPARTMENTS.map((item) => <option key={item} value={item} />)}
        </datalist>
      </label>
      <div className="form-two">
        <label>
          Exit type
          <select value={exitType} onChange={(event) => setExitType(event.target.value as ExitType)}>
            {EXIT_TYPES.map((item) => <option key={item}>{item}</option>)}
          </select>
        </label>
        <label>
          Last working day
          <input type="date" value={lastWorkingDay} onChange={(event) => setLastWorkingDay(event.target.value)} />
        </label>
      </div>
      {error && <p className="error-note" role="alert">{error}</p>}
      <button className="primary-button full" type="submit">{editing ? 'Save changes' : 'Add employee'}</button>
      <p className="privacy-note">Yellow fields are HR inputs. Records save instantly on this device and sync to Supabase when signed in.</p>
    </form>
  );
}
