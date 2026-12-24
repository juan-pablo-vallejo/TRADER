// Waits until `holds` says so, and at most `ms`; answers whether it came to hold. By the clock
// and not by the looks: a hidden tab's timers run about once a second.
const LOOK_MS = 50;

export async function until(holds: () => boolean, ms: number): Promise<boolean> {
  const end = performance.now() + ms;
  while (!holds()) {
    if (performance.now() >= end) return false;
    await new Promise((look) => setTimeout(look, LOOK_MS));
  }
  return true;
}
