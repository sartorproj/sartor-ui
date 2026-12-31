import { useQuery } from '@tanstack/react-query';
import { CircleUser, KeySquare, LogOut, Users } from 'lucide-react';
import { Link } from 'react-router';
import { mayManageAccess } from '@/lib/access';
import { useServer } from '@/lib/server';
import { hasSession } from '@/lib/session';
import { sessionQuery } from '@/lib/v2/queries';
import { errorMessage } from '../detail/usageQueries';
import { Button } from '../ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '../ui/dropdown-menu';
import { useSignOut } from './useSignOut';

/** Who is signed in, and what only they can do. Nothing for a UI without sign-in. */
export function UserMenu() {
  const { info, signIn } = useServer();
  const caller = useQuery(sessionQuery()).data?.caller;
  const signOut = useSignOut();
  if (!signIn || !caller || !hasSession(caller)) return null;
  const { subject, credential, expiresAt } = caller;
  const name = subject?.name ?? 'Signed in';
  const provider = signIn.providers.find((p) => p.id === subject?.provider)?.name ?? subject?.provider;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="h-9 w-9 text-subtle hover:text-foreground" title={name} aria-label={`Account of ${name}`}>
          <CircleUser />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent side="right" align="end" className="w-64 max-w-[calc(100vw-4.5rem)]">
        <div className="space-y-0.5 px-2 py-1.5 text-xs text-muted-foreground [overflow-wrap:anywhere]">
          <p className="text-sm font-medium text-foreground">{name}</p>
          {subject?.email && <p>{subject.email}</p>}
          {credential === 'recovery' ? <p>With the recovery key</p> : provider && <p>Signed in with {provider}</p>}
          {expiresAt && <p>Until {new Date(expiresAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}</p>}
        </div>
        <DropdownMenuSeparator />
        {credential === 'session' && (
          <DropdownMenuItem asChild>
            <Link to="/personal-tokens">
              <KeySquare /> Personal tokens
            </Link>
          </DropdownMenuItem>
        )}
        {mayManageAccess(info) && (
          <DropdownMenuItem asChild>
            <Link to="/people">
              <Users /> People
            </Link>
          </DropdownMenuItem>
        )}
        <DropdownMenuItem
          disabled={signOut.isPending || signOut.isSuccess}
          onSelect={(event) => {
            event.preventDefault();
            signOut.mutate();
          }}
        >
          <LogOut /> {signOut.isPending || signOut.isSuccess ? 'Signing out…' : 'Sign out'}
        </DropdownMenuItem>
        {signOut.error && (
          <p role="alert" className="px-2 py-1.5 text-xs text-bad [overflow-wrap:anywhere]">
            You are still signed in: {errorMessage(signOut.error)}
          </p>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
