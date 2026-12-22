/** Text für einen regulären Ausdruck, in dem jedes Zeichen nur für sich steht. */
export const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
