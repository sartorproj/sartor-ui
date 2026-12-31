const pattern = (glob: string) => new RegExp(`^${glob.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replaceAll('*', '.*')}$`, 's');

/**
 * Whether the pattern, where `*` stands for any characters, matches the name. A name that is a pattern itself matches
 * only when all that it stands for would.
 */
export const covers = (glob: string, name: string): boolean => (glob.includes('*') ? pattern(glob).test(name) : glob === name);

/** Whether both can match the same name. Two patterns with `*` are taken to. */
export const meet = (a: string, b: string): boolean => (a.includes('*') && b.includes('*')) || covers(a, b) || covers(b, a);
