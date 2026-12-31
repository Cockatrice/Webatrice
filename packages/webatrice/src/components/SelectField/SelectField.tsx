import { useId, type SelectHTMLAttributes } from 'react';

export interface SelectFieldOption {
  value: string;
  label: string;
}

interface SelectFieldProps extends Omit<SelectHTMLAttributes<HTMLSelectElement>, 'id' | 'className'> {
  label: string;
  options: SelectFieldOption[];
}

const SelectField = ({ label, options, ...rest }: SelectFieldProps) => {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="block text-xs font-medium text-text-muted mb-1">{label}</label>
      <select
        {...rest}
        id={id}
        className={[
          'w-full px-3 py-2 rounded-md text-sm text-text-primary bg-bg-elevated transition-colors',
          'border border-border-control hover:border-text-muted focus:outline-hidden focus:ring-1 focus:border-accent focus:ring-accent',
          'disabled:cursor-not-allowed disabled:opacity-60',
        ].join(' ')}
      >
        {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select>
    </div>
  );
};

export default SelectField;
