import { API_BASE, isProblem, type Schemas } from './v2/client';

export type Session = Schemas['Session'];
type Caller = Schemas['Caller'];

export const SIGN_IN = '/sign-in';
const MAX_RETURN = 2000;
const HOME = '/';

/**
 * A path of this UI to go to after signing in. Everything else, above all what could lead to another
 * site, becomes the overview.
 */
export function safeReturn(text: string | null | undefined): string {
  // Browsers read a backslash as a slash, and leave out tabs and line breaks.
  // eslint-disable-next-line no-control-regex
  if (!text || text.length > MAX_RETURN || !text.startsWith('/') || /[\\\u0000-\u0020\u007f]/.test(text)) return HOME;
  let url: URL;
  try {
    url = new URL(text, 'http://ui.invalid');
  } catch {
    return HOME;
  }
  const path = url.pathname + url.search;
  // "/.//example.com" only gets its two slashes when it is resolved.
  if (url.host !== 'ui.invalid' || path.startsWith('//') || path.length > MAX_RETURN) return HOME;
  if (url.pathname === SIGN_IN || /^\/api(\/|$)/.test(url.pathname)) return HOME;
  return path;
}

export const signInPath = (from: { pathname: string; search: string }): string => {
  const back = safeReturn(from.pathname + from.search);
  return back === HOME ? SIGN_IN : `${SIGN_IN}?${new URLSearchParams({ return: back })}`;
};

/** Opened as a page, because it leads to the identity provider. */
export const loginUrl = (provider: string, back: string): string => `${API_BASE}/auth/login/${encodeURIComponent(provider)}?${new URLSearchParams({ return: safeReturn(back) })}`;

/** Where the identity provider ends its session. Only a web address, never a script. */
export function logoutTarget(redirectTo: string | undefined): string {
  try {
    if (redirectTo && ['https:', 'http:'].includes(new URL(redirectTo).protocol)) return redirectTo;
  } catch {
    // Not an address.
  }
  return SIGN_IN;
}

/** Servers with SAML also say why nobody can sign in with a provider now. */
type Provider = Session['signIn']['providers'][number] & { problem?: string };
type Providers = Provider[];

export const providerName = (providers: Providers | undefined, id: string | undefined): string | undefined => providers?.find((p) => p.id === id)?.name ?? id;

/** Whether the provider sends people and groups by itself. Older servers don't know that. */
export const usesScim = (providers: Providers | undefined, id: string | undefined): boolean => !!providers?.find((p) => p.id === id)?.scim;

/** Whether the database was restored and this caller's provider hasn't sent any group members since. Not in api/v2.yaml before sartor 5552d48. */
export const callerSyncNeeded = (caller: Caller): boolean => !!(caller as Caller & { syncNeeded?: boolean }).syncNeeded;

/** Names of groups when the server knows them, otherwise their ids. */
export const groupLabels = (groups?: string[], details?: Schemas['GroupDetail'][]): string[] =>
  details ? details.map((g) => g.name || g.id) : (groups ?? []);

/** Nobody is signed in, but somebody has to be. */
export const needsSignIn = (session: Session | undefined): boolean => !!session?.signIn.enabled && !session.caller;

export const isSignedOut = (error: unknown): boolean => isProblem(error, 'sign_in_required');

/** Who uses this browser, to notice when it is somebody else. */
export const identityOf = (caller: Caller | undefined): string | undefined =>
  caller && [caller.credential, caller.subject?.type, caller.subject?.provider, caller.subject?.id].join('\0');

export const hasSession = (caller: Caller | undefined): boolean => caller?.credential === 'session' || caller?.credential === 'recovery';

const ERRORS: Record<string, string> = {
  denied: 'refused the sign-in, or it was cancelled.',
  not_provisioned: "hasn't given you access to Sartor, or has disabled your account. Somebody who manages the accounts there can change that.",
  provider_unavailable: "doesn't answer. Try again in a moment.",
};

const METADATA_EXPIRED =
  'the metadata of the identity provider that Sartor uses has expired. An administrator of Sartor has to download the current metadata from the identity provider, and replace the file that saml.metadataFile names in the directory with the secrets of the sign-in.';

/** Why nobody can sign in with this provider now. A problem from a newer server counts too. */
export function providerProblem({ name, problem }: Provider): string | undefined {
  if (!problem) return undefined;
  if (problem === 'metadata_expired') return `Nobody can sign in with ${name} now: ${METADATA_EXPIRED}`;
  return `Nobody can sign in with ${name} now. An administrator of Sartor finds the reason in the log of the server.`;
}

/** Why signing in failed. The code is from the address, so anybody can write it: unknown ones aren't shown. */
export function signInError(code: string | null, provider: string | null, providers: Providers): string | undefined {
  if (!code) return undefined;
  const known = providers.find((p) => p.id === provider);
  // It is said at the button already.
  if (known?.problem && known.problem === code) return undefined;
  const name = known?.name;
  if (code === 'expired') return 'The sign-in took longer than 10 minutes, or began in another browser. Try again.';
  if (code === 'metadata_expired') return `Signing in${name ? ` with ${name}` : ''} failed: ${METADATA_EXPIRED}`;
  return Object.hasOwn(ERRORS, code) ? `${name ?? 'The identity provider'} ${ERRORS[code]}` : `Signing in${name ? ` with ${name}` : ''} failed. The log of the server has the reason.`;
}
