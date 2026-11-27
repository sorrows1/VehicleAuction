import TextField from '@mui/material/TextField';

import type { VehicleSpecifications } from '../shared/types.js';
import { date, money } from './format.js';

interface Field {
  key: keyof VehicleSpecifications;
  label: string;
  type: 'number' | 'text' | 'date' | 'multiline';
  unit?: 'S$' | 'S$ / yr' | 'cc' | 'kW';
}

const specifications: Field[] = [
  { key: 'registrationDate', label: 'Registration date', type: 'date' },
  { key: 'manufactureYear', label: 'Manufactured year', type: 'number' },
  { key: 'bodyType', label: 'Body type', type: 'text' },
  { key: 'fuelType', label: 'Fuel type', type: 'text' },
  { key: 'engineCapacity', label: 'Engine capacity', type: 'number', unit: 'cc' },
  { key: 'powerKw', label: 'Power', type: 'number', unit: 'kW' },
  { key: 'owners', label: 'Number of owners', type: 'number' },
];

const ownership: Field[] = [
  { key: 'coePaid', label: 'COE paid', type: 'number', unit: 'S$' },
  { key: 'omv', label: 'Open market value (OMV)', type: 'number', unit: 'S$' },
  { key: 'arf', label: 'Additional registration fee (ARF)', type: 'number', unit: 'S$' },
  { key: 'roadTax', label: 'Road tax', type: 'number', unit: 'S$ / yr' },
];

const equipment: Field[] = [
  { key: 'features', label: 'Features', type: 'multiline' },
  { key: 'accessories', label: 'Accessories', type: 'multiline' },
];

export function readSpecifications(form: FormData): VehicleSpecifications {
  const values: Record<string, string | number> = {};

  for (const field of [...specifications, ...ownership, ...equipment]) {
    const value = String(form.get(field.key) ?? '').trim();
    if (value) values[field.key] = field.type === 'number' ? Number(value) : value;
  }

  return values;
}

function SpecificationField({ field, value }: { field: Field; value: string | number | undefined }) {
  const { key, label, type, unit } = field;
  const multiline = type === 'multiline';

  return (
    <TextField
      id={`spec-${key}`}
      name={key}
      label={unit ? `${label} (${unit})` : label}
      type={type === 'date' ? 'date' : 'text'}
      defaultValue={value ?? ''}
      multiline={multiline}
      minRows={multiline ? 2 : undefined}
      slotProps={{
        inputLabel: type === 'date' ? { shrink: true } : undefined,
        htmlInput: { inputMode: type === 'number' ? 'numeric' : undefined, maxLength: multiline ? 2000 : 60 },
      }}
    />
  );
}

export function SpecificationFields({ values = {} }: { values?: VehicleSpecifications }) {
  return (
    <>
      <section className="form-stack" aria-labelledby="vehicle-spec-fields">
        <h3 id="vehicle-spec-fields">Specifications</h3>
        <div className="form-grid">
          {specifications.map((field) => <SpecificationField key={field.key} field={field} value={values[field.key]} />)}
        </div>
      </section>

      <section className="form-stack" aria-labelledby="vehicle-cost-fields">
        <h3 id="vehicle-cost-fields">Ownership costs</h3>
        <div className="form-grid">
          {ownership.map((field) => <SpecificationField key={field.key} field={field} value={values[field.key]} />)}
        </div>
      </section>

      {equipment.map((field) => <SpecificationField key={field.key} field={field} value={values[field.key]} />)}
    </>
  );
}

function displayValue(field: Field, value: string | number) {
  if (typeof value === 'string') return field.type === 'date' ? date(value) : value;
  if (field.unit === 'S$') return money(value);
  if (field.unit === 'S$ / yr') return `${money(value)} / yr`;
  if (field.unit) return `${value.toLocaleString('en-SG')} ${field.unit}`;
  return value;
}

function SpecificationGroup({ title, fields, values }: {
  title: string;
  fields: Field[];
  values: VehicleSpecifications;
}) {
  const entries = fields.flatMap((field) => {
    const value = values[field.key];
    return value === undefined ? [] : [{ field, value }];
  });

  if (!entries.length) return null;

  return (
    <div className="vehicle-spec-group">
      <h3>{title}</h3>
      <dl className="spec-grid">
        {entries.map(({ field, value }) => (
          <div key={field.key}>
            <dt>{field.label}</dt>
            <dd>{displayValue(field, value)}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

export function VehicleSpecificationsDetails({ values }: { values: VehicleSpecifications }) {
  return (
    <>
      <SpecificationGroup title="Specifications" fields={specifications} values={values} />
      <SpecificationGroup title="Ownership costs" fields={ownership} values={values} />

      {equipment.map(({ key, label }) => values[key] && (
        <div className="vehicle-spec-group" key={key}>
          <h3>{label}</h3>
          <p className="vehicle-description">{values[key]}</p>
        </div>
      ))}
    </>
  );
}
