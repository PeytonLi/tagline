// Office login: HTTP Basic auth with one shared password per deployment.
// ponytail: one shared office login; per-user accounts (Supabase Auth) when there is more than one office.
export function officeAllowed(authorization: string | null) {
  const pass = process.env.OFFICE_PASSWORD;
  if (!pass) return true; // local dev without a password
  const [scheme, value] = (authorization ?? "").split(" ");
  if (scheme !== "Basic" || !value) return false;
  const raw = atob(value);
  const i = raw.indexOf(":");
  return raw.slice(0, i) === (process.env.OFFICE_USER || "office") && raw.slice(i + 1) === pass;
}
