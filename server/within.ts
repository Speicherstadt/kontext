/** Wartet höchstens `ms` auf `work`; danach ein Fehler mit `message`. `work` selbst läuft weiter. */
export const within = async <T>(work: Promise<T>, ms: number, message: string): Promise<T> => {
  const late = Promise.withResolvers<never>();
  const timer = setTimeout(() => late.reject(new Error(message)), ms);
  try {
    return await Promise.race([work, late.promise]);
  } finally {
    clearTimeout(timer);
  }
};
