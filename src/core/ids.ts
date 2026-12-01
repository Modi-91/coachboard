/** RFC 4122 v4 UUID. crypto.randomUUID is available in all supported browsers and Node 22. */
export function newId(): string {
  return crypto.randomUUID();
}
