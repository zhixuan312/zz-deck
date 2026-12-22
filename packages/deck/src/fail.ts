// A command's clean stop: printed as Python's sys.exit(message) did, to stderr with status 1.
export class CliExit extends Error {
  constructor(message: string, public code = 1, public toStdout = false) { super(message); }
}

export function fail(message: string): never { throw new CliExit(message); }

export function pyOsError(error: unknown, p: string): string {
  const code = (error as { code?: string } | null)?.code;
  if (code === 'ENOENT') return `[Errno 2] No such file or directory: '${p}'`;
  if (code === 'EACCES') return `[Errno 13] Permission denied: '${p}'`;
  if (code === 'EISDIR') return `[Errno 21] Is a directory: '${p}'`;
  if (code === 'ENOTDIR') return `[Errno 20] Not a directory: '${p}'`;
  const message = error instanceof Error ? error.message : String(error);
  return message;
}

export const errnoFrom = (error: unknown): string => (error as { code?: string } | null)?.code ?? '';
