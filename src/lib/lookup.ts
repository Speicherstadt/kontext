/**
 * Der Eintrag einer Tabelle unter einem Schlüssel, der von außen kommt (Mail, Datei, Import,
 * Eingabe). Eine Tabelle kennt nur ihre eigenen Schlüssel: Was jedes Objekt erbt („constructor“,
 * „toString“, „__proto__“), ist kein Eintrag.
 */
export const lookup = <T>(table: Readonly<Record<string, T>>, key: string): T | undefined =>
  Object.hasOwn(table, key) ? table[key] : undefined;
