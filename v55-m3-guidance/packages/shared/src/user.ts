export interface User { id: string; name: string; }
export function formatUser(u: User): string { return `${u.id}:${u.name}`; }