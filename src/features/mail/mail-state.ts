export function isUnread(status: number | string | null | undefined): boolean {
  return Number(status) === 0;
}
