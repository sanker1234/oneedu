import { useEffect, useState } from 'react';
import { Alert, Button, Input, Textarea } from '../ui';
import {
  MAX_COMPANY_LENGTH,
  MAX_DESCRIPTION_LENGTH,
  MAX_LOCATION_LENGTH,
  MAX_NOTE_LENGTH,
  MAX_SALARY_LENGTH,
  MAX_TITLE_LENGTH,
  buildReviewPayload,
  displayValue,
  friendlyDiscoveryError,
  hasReviewChanges,
  isAdminEdited,
  providerValue,
  reviewFormFromRecord,
  validateReviewForm,
} from '../../lib/discoveryReview';

const labelClass = 'block text-[13px] font-medium text-ink/85';
const hintClass = 'mt-1 text-xs leading-relaxed text-faint';

const ProviderHint = ({ record, field, label = 'Provider value' }) => {
  if (!isAdminEdited(record, field)) return null;
  const value = providerValue(record, field);
  const rendered = Array.isArray(value) ? value.join(', ') : value;
  return (
    <p className={hintClass}>
      {label}: {displayValue(rendered)}
    </p>
  );
};

const DiscoveryReviewForm = ({ record, onSave, onCancel, onDirtyChange }) => {
  const [form, setForm] = useState(() => reviewFormFromRecord(record));
  const [errors, setErrors] = useState([]);
  const [saveError, setSaveError] = useState('');
  const [saving, setSaving] = useState(false);

  const dirty = hasReviewChanges(record, form);

  useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);

  const setField = (field, value) => {
    setForm((current) => ({ ...current, [field]: value }));
    setErrors([]);
    setSaveError('');
  };

  const submit = async (event) => {
    event.preventDefault();
    setSaveError('');
    const validationErrors = validateReviewForm(form);
    if (validationErrors.length) {
      setErrors(validationErrors);
      return;
    }

    const { payload, changedFields } = buildReviewPayload(record, form);
    if (!changedFields.length) {
      setErrors(['Make at least one field change before saving a review.']);
      return;
    }

    setSaving(true);
    try {
      await onSave(payload);
    } catch (error) {
      setSaveError(friendlyDiscoveryError(error, 'Unable to save the review changes.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-4 rounded-card border border-line bg-raised/35 p-4 sm:p-5">
      <div>
        <h3 className="font-display text-lg font-semibold tracking-tight text-ink">Review details</h3>
        <p className="mt-1 text-xs leading-relaxed text-muted">
          Administrator edits are stored separately from provider data. Clearing a field removes the administrator
          override and restores the provider value. Provider payloads are never modified.
        </p>
      </div>

      {errors.length ? (
        <Alert tone="error" onDismiss={() => setErrors([])}>
          <ul className="list-disc space-y-1 pl-4">
            {errors.map((error) => (
              <li key={error}>{error}</li>
            ))}
          </ul>
        </Alert>
      ) : null}

      {saveError ? (
        <Alert tone="error" onDismiss={() => setSaveError('')}>
          {saveError}
        </Alert>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="discovery-review-title" className={labelClass}>
            Job title <span className="text-clay">*</span>
          </label>
          <Input
            id="discovery-review-title"
            value={form.title}
            maxLength={MAX_TITLE_LENGTH}
            onChange={(event) => setField('title', event.target.value)}
            className="mt-1.5"
            required
          />
          <ProviderHint record={record} field="title" />
        </div>
        <div>
          <label htmlFor="discovery-review-company" className={labelClass}>
            Company <span className="text-clay">*</span>
          </label>
          <Input
            id="discovery-review-company"
            value={form.company}
            maxLength={MAX_COMPANY_LENGTH}
            onChange={(event) => setField('company', event.target.value)}
            className="mt-1.5"
            required
          />
          <ProviderHint record={record} field="company" />
        </div>
        <div>
          <label htmlFor="discovery-review-location" className={labelClass}>
            Location
          </label>
          <Input
            id="discovery-review-location"
            value={form.location}
            maxLength={MAX_LOCATION_LENGTH}
            onChange={(event) => setField('location', event.target.value)}
            className="mt-1.5"
          />
          <ProviderHint record={record} field="location" />
        </div>
        <div>
          <label htmlFor="discovery-review-salary" className={labelClass}>
            Salary range
          </label>
          <Input
            id="discovery-review-salary"
            value={form.salaryRange}
            maxLength={MAX_SALARY_LENGTH}
            onChange={(event) => setField('salaryRange', event.target.value)}
            className="mt-1.5"
            placeholder="Leave blank if not provided"
          />
          <ProviderHint record={record} field="salaryRange" />
        </div>
        <div>
          <label htmlFor="discovery-review-currency" className={labelClass}>
            Currency
          </label>
          <Input
            id="discovery-review-currency"
            value={form.currency}
            maxLength={3}
            onChange={(event) => setField('currency', event.target.value.toUpperCase())}
            className="mt-1.5"
            placeholder="USD"
          />
          <ProviderHint record={record} field="currency" />
        </div>
        <div>
          <label htmlFor="discovery-review-expiry" className={labelClass}>
            Expiry date
          </label>
          <Input
            id="discovery-review-expiry"
            type="date"
            value={form.expiresAt}
            onChange={(event) => setField('expiresAt', event.target.value)}
            className="mt-1.5"
          />
          <ProviderHint record={record} field="expiresAt" />
        </div>
      </div>

      <div>
        <label htmlFor="discovery-review-application-url" className={labelClass}>
          Application URL
        </label>
        <Input
          id="discovery-review-application-url"
          type="url"
          value={form.applicationUrl}
          onChange={(event) => setField('applicationUrl', event.target.value)}
          className="mt-1.5"
          placeholder="https://"
        />
        <ProviderHint record={record} field="applicationUrl" />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="discovery-review-requirements" className={labelClass}>
            Requirements
          </label>
          <Textarea
            id="discovery-review-requirements"
            value={form.requirementsText}
            onChange={(event) => setField('requirementsText', event.target.value)}
            className="mt-1.5"
            rows={5}
            placeholder="One requirement per line"
          />
          <p className={hintClass}>One entry per line or comma separated.</p>
        </div>
        <div>
          <label htmlFor="discovery-review-skills" className={labelClass}>
            Preferred skills
          </label>
          <Textarea
            id="discovery-review-skills"
            value={form.preferredSkillsText}
            onChange={(event) => setField('preferredSkillsText', event.target.value)}
            className="mt-1.5"
            rows={5}
            placeholder="One skill per line"
          />
          <p className={hintClass}>One entry per line or comma separated.</p>
        </div>
      </div>

      <div>
        <label htmlFor="discovery-review-description" className={labelClass}>
          Description
        </label>
        <Textarea
          id="discovery-review-description"
          value={form.description}
          maxLength={MAX_DESCRIPTION_LENGTH}
          onChange={(event) => setField('description', event.target.value)}
          className="mt-1.5"
          rows={8}
        />
        <p className={hintClass}>
          HTML is stripped and stored as plain text. Provider HTML is never rendered as trusted content.
        </p>
      </div>

      <div>
        <label htmlFor="discovery-review-note" className={labelClass}>
          Review note <span className="font-normal text-faint">Optional</span>
        </label>
        <Textarea
          id="discovery-review-note"
          value={form.note}
          maxLength={MAX_NOTE_LENGTH}
          onChange={(event) => setField('note', event.target.value)}
          className="mt-1.5"
          rows={3}
          placeholder="Why was this changed? Recorded in the audit history."
        />
        <p className={hintClass}>{form.note.length}/{MAX_NOTE_LENGTH} characters</p>
      </div>

      <div className="flex flex-col-reverse gap-2.5 border-t border-line pt-4 sm:flex-row sm:justify-end">
        <Button type="button" variant="secondary" onClick={onCancel} disabled={saving}>
          Cancel
        </Button>
        <Button type="submit" loading={saving} disabled={!dirty}>
          Save review changes
        </Button>
      </div>
    </form>
  );
};

export default DiscoveryReviewForm;
