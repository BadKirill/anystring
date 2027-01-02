const CENTS_PER_OCTAVE = 1200

export function centsBetween(actualFrequency: number, targetFrequency: number): number {
  const cents = CENTS_PER_OCTAVE * Math.log2(actualFrequency / targetFrequency)
  // An exact cent step can pick up a few ulps when converting Hz back to cents.
  const integer = Math.round(cents)
  return Math.abs(cents - integer) < 1e-12 ? integer : cents
}
