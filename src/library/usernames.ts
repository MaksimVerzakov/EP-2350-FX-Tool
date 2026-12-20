/**
 * Reddit-style auto-generated usernames (`Adjective-Noun-####`, e.g. `Warm-Tape-4821`).
 * Uses only Web Crypto so it runs identically in Cloudflare Workers and Node 22+.
 */

export const USERNAME_ADJECTIVES = [
  'Amber', 'Analog', 'Bright', 'Brisk', 'Calm', 'Clean', 'Clear', 'Cobalt',
  'Copper', 'Cosmic', 'Crisp', 'Deep', 'Drift', 'Dry', 'Dusty', 'Electric',
  'Faint', 'Fast', 'Fuzzy', 'Gentle', 'Glass', 'Golden', 'Grainy', 'Hollow',
  'Hushed', 'Indigo', 'Kinetic', 'Liquid', 'Lofty', 'Lucid', 'Lush', 'Mellow',
  'Mist', 'Mod', 'Muted', 'Neon', 'Night', 'Nordic', 'Orange', 'Quiet',
  'Rapid', 'Retro', 'Rough', 'Satin', 'Sharp', 'Silent', 'Silver', 'Slow',
  'Smooth', 'Solar', 'Sonic', 'Static', 'Steady', 'Stereo', 'Subtle', 'Sunny',
  'Swift', 'Tactile', 'Tidy', 'Timber', 'Velvet', 'Vivid', 'Warm', 'Wild'
] as const;

export const USERNAME_NOUNS = [
  'Amp', 'Arc', 'Band', 'Bass', 'Beam', 'Beat', 'Bell', 'Cable',
  'Chord', 'Circuit', 'Click', 'Clock', 'Coil', 'Combo', 'Cone', 'Cord',
  'Delay', 'Dial', 'Drive', 'Drone', 'Drum', 'Dub', 'Echo', 'Filter',
  'Fuzz', 'Gate', 'Grain', 'Groove', 'Harmonic', 'Hiss', 'Hum', 'Jack',
  'Key', 'Knob', 'Lever', 'Loop', 'Meter', 'Mic', 'Mixer', 'Mode',
  'Module', 'Noise', 'Note', 'Patch', 'Pedal', 'Phase', 'Pitch', 'Plate',
  'Pulse', 'Radio', 'Reel', 'Reverb', 'Ring', 'Sample', 'Signal', 'Sine',
  'Spring', 'Stage', 'Switch', 'Synth', 'Tape', 'Tone', 'Track', 'Wave'
] as const;

export const REDDIT_USERNAME_PATTERN = /^[A-Z][a-z]+-[A-Z][a-z]+-\d{4}$/;

function randomInt(maxExclusive: number): number {
  const limit = Math.floor(0x1_0000_0000 / maxExclusive) * maxExclusive;
  const buf = new Uint32Array(1);
  while (true) {
    crypto.getRandomValues(buf);
    if (buf[0] < limit) return buf[0] % maxExclusive;
  }
}

/**
 * Generates an unbiased Reddit-style handle (`Adjective-Noun-####`, 1000..9999).
 * 64 × 64 × 9000 = 36,864,000 combinations; max length is 22 chars (well under 40).
 */
export function generateRedditUsername(): string {
  const adj = USERNAME_ADJECTIVES[randomInt(USERNAME_ADJECTIVES.length)];
  const noun = USERNAME_NOUNS[randomInt(USERNAME_NOUNS.length)];
  const digits = 1000 + randomInt(9000);
  return `${adj}-${noun}-${digits}`;
}
