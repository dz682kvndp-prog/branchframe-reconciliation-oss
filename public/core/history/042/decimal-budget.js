// Compare the canonical decimal representations of finite JS-number inputs.
// BigInt values stay internal; event JSON and public budget results remain JSON-safe.
function decimal(value) {
  if (!Number.isFinite(value) || value < 0) throw Error('Budget values must be finite and nonnegative.');
  const [mantissa, exponent = '0'] = value.toString().split('e');
  const [whole, fraction = ''] = mantissa.split('.');
  return { units: BigInt(whole + fraction), scale: fraction.length - Number(exponent) };
}

function format(units, scale) {
  if (!units) return '0';
  const digits = units.toString().padStart(scale + 1, '0');
  if (!scale) return digits;
  return (digits.slice(0, -scale) + '.' + digits.slice(-scale)).replace(/0+$/, '').replace(/\.$/, '');
}

export function decimalBudget(loads, capacities) {
  const ld = loads.map(decimal), cp = capacities.map(decimal);
  const scale = Math.max(0, ...ld.map(x => x.scale), ...cp.map(x => x.scale));
  const scaled = x => x.units * 10n ** BigInt(scale - x.scale);
  const demandUnits = ld.reduce((sum, x) => sum + scaled(x), 0n);
  const limits = cp.map(scaled);
  const limitUnits = limits.length ? limits.reduce((a, b) => a < b ? a : b) : null;
  const demandText = format(demandUnits, scale);
  const limitText = limitUnits === null ? null : format(limitUnits, scale);
  return {demand:Number(demandText), limit:limitText === null ? null : Number(limitText),
    demandText, limitText, ok:limitUnits !== null && demandUnits <= limitUnits};
}
