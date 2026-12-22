/**
 * Die CPU-Zeit dieses Prozesses für `run` in µs, die kleinste aus drei Läufen; für Tests, die
 * prüfen, wie die Arbeit mit der Eingabe wächst. Nicht die Uhr: Auf einem ausgelasteten CI-Runner
 * zählt sie die Arbeit aller anderen mit, und das Minimum glättet Pausen für GC und JIT.
 */
export const cpuTime = (run: () => unknown): number =>
  Math.min(
    ...Array.from({ length: 3 }, () => {
      const started = process.cpuUsage();
      run();
      const { user, system } = process.cpuUsage(started);
      return user + system;
    }),
  );
