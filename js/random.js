// Seeded random numbers (mulberry32): the same seed gives the same sequence, so runs with random channel
// effects can be reproduced from their scenario.
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// A standard normal number (mean 0, standard deviation 1) from a uniform generator (Box-Muller).
export function gaussian(rng) {
  const u1 = 1 - rng(); // in (0, 1], so the logarithm is finite
  const u2 = rng();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}
