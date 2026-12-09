import pyodidePkg from "pyodide/package.json";

export const PYODIDE_VERSION: string = pyodidePkg.version;
export const PYODIDE_BASE_URL = `/pyodide/${PYODIDE_VERSION}/`;

export function resolvePyodideBaseUrl(origin?: string, envOverride?: string): string {
  const rawOverride =
    envOverride ??
    import.meta.env?.VITE_PYODIDE_BASE_URL ??
    import.meta.env?.REACT_APP_PYODIDE_BASE_URL ??
    "";
  const trimmed = rawOverride.trim();
  const baseCandidate = trimmed || PYODIDE_BASE_URL;
  const normalizedBase = baseCandidate.endsWith("/") ? baseCandidate : `${baseCandidate}/`;

  if (/^https?:\/\//i.test(normalizedBase)) {
    return normalizedBase;
  }

  const resolvedOrigin =
    origin ?? (typeof window !== "undefined" ? window.location.origin : "");
  if (resolvedOrigin) {
    return new URL(normalizedBase, resolvedOrigin).toString();
  }
  return normalizedBase;
}
