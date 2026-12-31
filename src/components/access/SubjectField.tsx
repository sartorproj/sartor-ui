import { useId, useState } from 'react';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { placeText } from '@/lib/access';
import { subjectText, type ApiKey } from '@/lib/accessRules';
import { useServer } from '@/lib/server';
import { useSettled } from '@/lib/useSettled';
import { isUnavailable, type Schemas } from '@/lib/v2/client';
import { apiKeysQuery, usersQuery } from '@/lib/v2/queries';
import { errorMessage } from '../detail/usageQueries';
import { FormField, SelectField, TextField } from '../FormField';
import { Input } from '../ui/input';

type Subject = Schemas['AccessSubject'];
type OnChange = (value: Subject, name?: string) => void;

const day = (time: string) => new Date(time).toLocaleDateString();

/** Several keys can have the same name, so what tells them apart is there too. */
const keyLabel = (key: ApiKey) => `${key.name} (${key.id})${key.state === 'active' ? '' : `, ${key.state}`}`;

function keyHint(key: ApiKey | undefined): string {
  if (!key) return 'A key also keeps the role that it was created with.';
  const own = `The key ${key.id} has the role ${key.role} in ${placeText(key)} by itself. A rule can only add to that.`;
  if (key.state === 'active') return `${own} It expires on ${day(key.expiresAt)}.`;
  return `This key ${key.state === 'revoked' ? 'was revoked' : 'has expired'}, so the rule has no effect.`;
}

function KeyField({ value, onChange, error }: { value: Subject; onChange: OnChange; error?: string }) {
  const { data, error: failed, isPending } = useQuery(apiKeysQuery());
  const set = (id: string) => onChange({ type: 'apiKey', id });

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
function PersonField({ value, name, onChange, error }: { value: Subject; name?: string; onChange: OnChange; error?: string }) {
  const [search, setSearch] = useState('');
  const { data, error: failed, isPending } = useInfiniteQuery(usersQuery(useSettled(search.trim())));
  const people = data?.pages[0].items ?? [];
  const chosen = people.find((u) => u.id === value.id);
  const options = people.map((u) => ({ value: u.id, label: [u.name, u.email ?? u.userName].filter(Boolean).join(', ') }));
  if (value.id && !chosen) options.unshift({ value: value.id, label: name ?? value.id });
  return (
    <div className="space-y-3">
      <TextField label="Find a person" value={search} onChange={setSearch} placeholder="Name, user name or email" />
      <SelectField
        label="Person"
        value={value.id}
        onChange={(id) => onChange({ type: 'person', id }, people.find((u) => u.id === id)?.name ?? (id === value.id ? name : undefined))}
        options={options}
        none={isPending ? 'Loading the people…' : people.length > 0 ? 'Choose a person' : search.trim() ? 'Nobody matches' : 'Nobody has signed in yet'}
        error={error}
        hint={failed && !data ? `Could not load the people: ${errorMessage(failed)}` : data?.pages[0].nextPageToken ? 'Not everybody is in this list. Search to find others.' : 'Only people who have signed in once are here. For others, use a group.'}
      />
    </div>
  );
}

function GroupField({ value, providers, own, onChange, error }: { value: Subject; providers: Schemas['IdentityProvider'][]; /** The groups of the caller, to choose from. */ own: { provider?: string; groups: string[] }; onChange: OnChange; error?: string }) {
  const list = useId();
  return (
    <div className="space-y-3">
      <SelectField
        label="Identity provider"
        value={value.provider ?? ''}
        onChange={(provider) => onChange({ ...value, provider: provider || undefined })}
        options={providers.map((p) => ({ value: p.id, label: p.name }))}
        none={value.provider ? undefined : 'Choose where the group is from'}
        error={value.id.trim() && !value.provider ? error : undefined}
      />
      <FormField label="Group" error={!value.id.trim() || value.provider ? error : undefined} hint="Exactly as the identity provider sends it, often an id and not the name.">
        {(props) => (
          <>
            <Input {...props} value={value.id} maxLength={253} list={list} onChange={(e) => onChange({ ...value, id: e.target.value })} autoComplete="off" spellCheck={false} />
            <datalist id={list}>{own.provider === value.provider && own.groups.map((g) => <option key={g} value={g} />)}</datalist>
          </>
        )}
      </FormField>
    </div>
  );
}

const KINDS = [
  { value: 'apiKey', label: 'An API key' },
  { value: 'person', label: 'A person' },
  { value: 'group', label: 'A group of people' },
];

/** Who a rule is for. Without sign-in, keys are the only ones to choose; others stay as they are. */
export function SubjectField({ value, name, onChange, error }: { value: Subject; /** What the subject is called, if known. */ name?: string; onChange: OnChange; error?: string }) {
  const { info, signIn } = useServer();
  if (!signIn && value.type === 'apiKey') return <KeyField value={value} onChange={onChange} error={error} />;
  if (!signIn || !KINDS.some((k) => k.value === value.type)) return <FormField label="Who">{(props) => <p {...props} className="text-[13px] [overflow-wrap:anywhere]">{subjectText({ ...value, name })}</p>}</FormField>;
  const choose = (type: string) => onChange({ type, id: '', ...(type === 'group' && signIn.providers.length === 1 && { provider: signIn.providers[0].id }) });
  return (
    <div className="space-y-3">
      <SelectField label="Who" value={value.type} onChange={choose} options={KINDS} />
      {value.type === 'apiKey' && <KeyField value={value} onChange={onChange} error={error} />}
      {value.type === 'person' && <PersonField value={value} name={name} onChange={onChange} error={error} />}
      {value.type === 'group' && <GroupField value={value} providers={signIn.providers} own={{ provider: info?.caller.subject?.provider, groups: info?.caller.groups ?? [] }} onChange={onChange} error={error} />}
    </div>
  );
}
