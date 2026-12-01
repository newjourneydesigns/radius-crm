export const TOOLKIT_PREFIX = '/circle-leader-toolkit';
export const DEFAULT_LEADER_TOOLKIT_HOST = 'circlestoolkit.netlify.app';
// The toolkit's Valley Creek Toolkit address — a custom domain on the same
// `circlestoolkit` Netlify site. Listed here (not only via env) so client
// components, which can't read LEADER_TOOLKIT_HOST, still recognise it.
export const VC_LEADER_TOOLKIT_HOST = 'circles.valleycreektoolkit.com';

/**
 * Every hostname that serves the toolkit at its root. More than one is live at
 * once (the netlify.app host keeps working for old links and installed apps),
 * so host checks must test membership in this list — never compare against a
 * single env value.
 */
export function getConfiguredToolkitHosts(): string[] {
  return Array.from(new Set([
    process.env.NEXT_PUBLIC_LEADER_TOOLKIT_HOST,
    process.env.LEADER_TOOLKIT_HOST,
    DEFAULT_LEADER_TOOLKIT_HOST,
    VC_LEADER_TOOLKIT_HOST,
  ].filter((host): host is string => !!host)));
}

export function isToolkitHostName(hostname: string | null | undefined): boolean {
  return !!hostname && getConfiguredToolkitHosts().includes(hostname);
}

export function stripToolkitPrefix(path: string): string {
  if (path === TOOLKIT_PREFIX) return '/';
  if (path.startsWith(`${TOOLKIT_PREFIX}/`)) {
    return path.slice(TOOLKIT_PREFIX.length) || '/';
  }
  return path || '/';
}

export function toolkitPath(path: string, options?: { cleanHost?: boolean }): string {
  return options?.cleanHost ? stripToolkitPrefix(path) : path;
}

export function toolkitGroupPath(
  groupId: string | number,
  segment = '',
  options?: { cleanHost?: boolean }
): string {
  const normalizedSegment = segment.replace(/^\/+/, '');
  const path = `${TOOLKIT_PREFIX}/${encodeURIComponent(String(groupId))}${
    normalizedSegment ? `/${normalizedSegment}` : ''
  }`;
  return toolkitPath(path, options);
}
