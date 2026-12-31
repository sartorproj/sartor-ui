import { useQuery } from '@tanstack/react-query';
import { placeText } from '@/lib/access';
import { subjectText, type ApiKey } from '@/lib/accessRules';
import { isUnavailable, type Schemas } from '@/lib/v2/client';
import { apiKeysQuery } from '@/lib/v2/queries';
import { errorMessage } from '../detail/usageQueries';
import { FormField, SelectField, TextField } from '../FormField';

type Subject = Schemas['AccessSubject'];

const day = (time: string) => new Date(time).toLocaleDateString();

/** Several keys can have the same name, so what tells them apart is there too. */
const keyLabel = (key: ApiKey) => `${key.name} (${key.id})${key.state === 'active' ? '' : `, ${key.state}`}`;

function keyHint(key: ApiKey | undefined): string {
  if (!key) return 'A key also keeps the role that it was created with.';
  const own = `The key ${key.id} has the role ${key.role} in ${placeText(key)} by itself. A rule can only add to that.`;
  if (key.state === 'active') return `${own} It expires on ${day(key.expiresAt)}.`;
  return `This key ${key.state === 'revoked' ? 'was revoked' : 'has expired'}, so the rule has no effect.`;
}

/** Who a rule is for. Keys are the only ones to choose; others, from a newer server, stay as they are. */
export function SubjectField({ value, onChange, error }: { value: Subject; onChange: (value: Subject) => void; error?: string }) {
  const isKey = value.type === 'apiKey';
  const { data, error: failed, isPending } = useQuery({ ...apiKeysQuery(), enabled: isKey });
  const set = (id: string) => onChange({ type: 'apiKey', id });

  if (!isKey) return <FormField label="Who">{(props) => <p {...props} className="text-[13px] [overflow-wrap:anywhere]">{subjectText(value)}</p>}</FormField>;
  if (failed && !data) {
    return (
      <TextField
        label="Id of the API key"
        value={value.id}
        onChange={set}
        error={error}
        hint={`${isUnavailable(failed) ? "This server can't list its keys." : `Could not load the keys: ${errorMessage(failed)}.`} "server keys list" shows their ids.`}
      />
    );
  }
  const keys = data?.items ?? [];
  const chosen = keys.find((k) => k.id === value.id);
  const offered = keys.filter((k) => k.state === 'active' || k === chosen);
  return (
    <SelectField
      label="API key"
      value={value.id}
      onChange={set}
      options={offered.map((k) => ({ value: k.id, label: keyLabel(k) }))}
      none={isPending ? 'Loading the keys…' : offered.length > 0 ? 'Choose a key' : 'There are no active keys'}
      error={error}
      hint={!isPending && value.id && !chosen ? "This key isn't there any more, so the rule has no effect." : keyHint(chosen)}
    />
  );
}
