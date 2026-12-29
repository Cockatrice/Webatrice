import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import SelectField, { type SelectFieldOption } from './SelectField';

const options: SelectFieldOption[] = [
  { value: 'red', label: 'Red' },
  { value: 'green', label: 'Green' },
  { value: '', label: 'Colorless' },
];

describe('SelectField', () => {
  it('names the select, lists the options in order and follows its host', async () => {
    function Host() {
      const [value, setValue] = useState('green');
      return <SelectField label="Color" value={value} onChange={(e) => setValue(e.target.value)} options={options} />;
    }
    render(<Host />);
    const select = screen.getByRole('combobox', { name: 'Color' });

    expect(select).toHaveDisplayValue('Green');
    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual(['Red', 'Green', 'Colorless']);
    await userEvent.selectOptions(select, 'Colorless');
    expect(select).toHaveValue('');
  });

  it('forwards blur and disabled', () => {
    const onBlur = vi.fn();
    const { rerender } = render(<SelectField label="Color" value="red" onChange={() => {}} onBlur={onBlur} options={options} />);

    fireEvent.blur(screen.getByRole('combobox'));
    expect(onBlur).toHaveBeenCalled();
    rerender(<SelectField label="Color" value="red" onChange={() => {}} disabled options={options} />);
    expect(screen.getByRole('combobox')).toBeDisabled();
  });
});
