import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm, type Resolver, type UseFormRegister } from 'react-hook-form';
import { z } from 'zod';

import { Card } from '@/components/admin/Layout';
import { FormAlert } from '@/components/feedback/FormAlert';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { CheckboxField, SelectField, TextField } from '@/components/ui/Field';
import { ReauthCancelled, useReauth } from '@/features/auth';
import { isApiError } from '@/lib/apiClient';
import { applyApiError, type FormProblem } from '@/lib/forms';

import { patchSettings } from '../api';
import {
  fieldName,
  fromFormValue,
  groupLabel,
  isPincodeList,
  isRedacted,
  sectionSchema,
  SETTING_CHOICES,
  settingLabel,
  toFormValue,
  type Setting,
  type SettingChange,
  type SettingFormValues,
  type SettingGroup,
} from '../types';
import { TextAreaField } from './TextAreaField';

const REASON = '__reason';

/** Internal tracking codes in descriptions ("(OQ-21)", "(CONFIRMED)") mean nothing to staff. */
const plainHint = (description: string | null): string | undefined => {
  if (description === null) return undefined;
  const text = description
    .replace(/\s*\([^)]*\b(?:[A-Z]{1,4}-\d+|CONFIRMED|PROPOSED)\b[^)]*\)/g, '')
    .trim();
  return text === '' ? undefined : text;
};

type Props = {
  section: SettingGroup;
  canUpdate: boolean;
  onSaved: (updated: Setting[]) => void;
  onReload: () => Promise<unknown>;
};

/**
 * One settings section as a form card (ADMIN_SITEMAP.md §4 "Settings form"): only the changed
 * keys are sent, each with the version it was read at. Remount it (key) when the versions change.
 */
export function SettingsSectionForm({ section, canUpdate, onSaved, onReload }: Props) {
  const withReauth = useReauth();
  const [problem, setProblem] = useState<FormProblem | null>(null);
  const [stale, setStale] = useState(false);
  const editable = section.settings.filter((s) => !isRedacted(s));
  const defaults: SettingFormValues = { [REASON]: '' };
  for (const setting of editable) defaults[fieldName(setting.key)] = toFormValue(setting);

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting, dirtyFields },
  } = useForm<SettingFormValues, unknown, SettingFormValues>({
    resolver: zodResolver(
      sectionSchema(editable).extend({
        [REASON]: z.string().trim().max(500, 'At most 500 characters.'),
      }),
    ) as unknown as Resolver<SettingFormValues, unknown, SettingFormValues>,
    defaultValues: defaults,
  });

  const errorOf = (name: string): string | undefined => {
    const message = errors[name]?.message;
    return typeof message === 'string' ? message : undefined;
  };

  const submit = handleSubmit(async (values) => {
    setProblem(null);
    setStale(false);
    const dirty = dirtyFields as Record<string, boolean | undefined>;
    const changed = editable.filter((s) => dirty[fieldName(s.key)] === true);
    if (changed.length === 0) {
      setProblem({ message: 'Nothing has changed.', requestId: null });
      return;
    }
    const changes: SettingChange[] = changed.map((s) => ({
      key: s.key,
      value: fromFormValue(s, values[fieldName(s.key)] ?? ''),
      version: s.version,
    }));
    const reason = String(values[REASON] ?? '').trim();
    try {
      const result = await withReauth(() =>
        patchSettings({ changes, ...(reason !== '' ? { reason } : {}) }),
      );
      onSaved(result.updated);
    } catch (error) {
      if (error instanceof ReauthCancelled) return;
      if (isApiError(error) && error.code === 'CONFLICT') {
        setStale(true);
        setProblem({ message: error.message, requestId: null });
        return;
      }
      const aliases: Record<string, string> = {};
      changes.forEach((change, index) => {
        aliases[`changes[${index}].value`] = fieldName(change.key);
        aliases[`changes[${index}].key`] = fieldName(change.key);
      });
      setProblem(
        applyApiError(
          error,
          setError,
          editable.map((s) => fieldName(s.key)),
          aliases,
        ),
      );
    }
  });

  const title = groupLabel(section.group);

  return (
    <form onSubmit={submit} noValidate>
      <Card title={title} className="max-w-3xl">
        <FormAlert problem={problem} className="mb-4" />
        {stale && (
          <Button
            variant="secondary"
            size="sm"
            className="mb-4"
            onClick={() => {
              void onReload();
            }}
          >
            Reload settings
          </Button>
        )}
        <fieldset disabled={!canUpdate || isSubmitting} className="space-y-5">
          <legend className="sr-only">{title} settings</legend>
          {section.settings.map((setting) => (
            <SettingInput
              key={setting.key}
              setting={setting}
              error={errorOf(fieldName(setting.key))}
              register={register}
            />
          ))}
          {canUpdate && (
            <TextField
              label="Note for the audit log"
              hint="Why you are making this change."
              maxLength={500}
              error={errorOf(REASON)}
              {...register(REASON)}
            />
          )}
        </fieldset>
        {canUpdate && (
          <Button type="submit" className="mt-6" disabled={isSubmitting}>
            {isSubmitting ? 'Saving…' : `Save ${title.toLowerCase()} settings`}
          </Button>
        )}
      </Card>
    </form>
  );
}

function SettingInput({
  setting,
  error,
  register,
}: {
  setting: Setting;
  error: string | undefined;
  register: UseFormRegister<SettingFormValues>;
}) {
  const label = settingLabel(setting.key);
  const hint = plainHint(setting.description);
  const name = fieldName(setting.key);
  const publicNote = setting.isPublic ? (
    <Badge tone="info" className="ml-2">
      Shown on the storefront
    </Badge>
  ) : null;

  if (isRedacted(setting)) {
    return (
      <div>
        <p className="mb-1.5 text-sm font-medium text-ink-900">{label}</p>
        <p className="text-sm text-ink-600">Hidden. This value cannot be shown or changed here.</p>
      </div>
    );
  }

  const fullHint =
    hint !== undefined || publicNote !== null ? (
      <>
        {hint}
        {publicNote}
      </>
    ) : undefined;

  if (setting.valueType === 'BOOLEAN') {
    return (
      <div>
        <CheckboxField label={label} error={error} {...register(name)} />
        {fullHint !== undefined && <p className="ml-8 mt-1 text-[13px] text-ink-600">{fullHint}</p>}
      </div>
    );
  }
  const choices = SETTING_CHOICES[setting.key];
  if (choices !== undefined) {
    return (
      <div>
        <SelectField label={label} required error={error} {...register(name)}>
          {choices.map((choice) => (
            <option key={choice.value} value={choice.value}>
              {choice.label}
            </option>
          ))}
        </SelectField>
        {fullHint !== undefined && <p className="mt-1.5 text-[13px] text-ink-600">{fullHint}</p>}
      </div>
    );
  }
  if (setting.valueType === 'JSON') {
    return (
      <TextAreaField
        label={label}
        required={!isPincodeList(setting.key)}
        rows={6}
        spellCheck={false}
        hint={fullHint}
        error={error}
        {...register(name)}
      />
    );
  }
  return (
    <TextField
      label={label}
      required={setting.valueType === 'NUMBER' || setting.key === 'store.name'}
      inputMode={setting.valueType === 'NUMBER' ? 'decimal' : undefined}
      hint={fullHint}
      error={error}
      {...register(name)}
    />
  );
}
