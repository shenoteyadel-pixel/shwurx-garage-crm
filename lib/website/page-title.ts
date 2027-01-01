/**
 * Every page appends the site suffix, unless the title already names the brand
 * from the suffix (e.g. "Spare Parts Request | SHWURX Auto, Dubai"), which
 * would otherwise read "… | SHWURX" twice. Brand-less titles are unchanged.
 * The name is kept for existing callers; it now applies to every path.
 */
export function homeAwareTitle(title: string, suffix: string, _path: string): string {
  if (!suffix.trim()) return title + suffix
  const brand = suffix.trim().replace(/^[|·—–-]\s*/, "").trim().toLowerCase()
  if (brand && title.toLowerCase().includes(brand)) return title.trim()
  return title + suffix
}
