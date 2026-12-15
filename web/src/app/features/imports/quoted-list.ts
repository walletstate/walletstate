const andWord = $localize`:@@common.and:and`;

/** «A», «B» and «C»: names in guillemets joined for a sentence. */
export function quotedList(names: readonly string[]): string {
  const list = names.map((n) => `«${n}»`);
  return list.length > 1
    ? `${list.slice(0, -1).join(', ')} ${andWord} ${list.at(-1)}`
    : (list[0] ?? '');
}
