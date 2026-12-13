import "server-only";

export const env = (name: string): string | undefined => process.env[name] || undefined;

export function needEnv(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`${name} is not set on the server`);
  return v;
}
