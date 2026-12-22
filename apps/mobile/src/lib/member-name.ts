/**
 * The name a member is shown by: the display name, or the username when it is
 * unset or empty. `username` may be `null` where the wire allows a member
 * without one; the caller then chooses the word to show.
 */
export function memberName<U extends string | null>(member: {
  displayName: string | null;
  username: U;
}): string | U {
  return member.displayName || member.username;
}
