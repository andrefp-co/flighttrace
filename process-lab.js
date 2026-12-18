'use strict'
// Two steady, nonreactive, miscible streams at constant pressure. SI except kJ, kW, °C and wt %.
const ProcessLab = (() => {
  const defaults = [0.4, 15, 4.18, 0, 0.1, 65, 3.8, 12, 0, 30]
  function solve(inputs) {
    if (
      !Array.isArray(inputs) ||
      inputs.length !== defaults.length ||
      !inputs.every(Number.isFinite)
    )
      throw Error('Enter all ten process values.')
    const [a, t, c, x, b, u, d, y, q, target] = inputs
    if (
      Math.min(a, b) < 0 ||
      a + b <= 0 ||
      a + b > 1e6 ||
      Math.min(c, d) <= 0 ||
      Math.max(c, d) > 100 ||
      Math.min(x, y) < 0 ||
      Math.max(x, y) > 100 ||
      [t, u, target].some((v) => v <= -273.15 || v > 5000) ||
      Math.abs(q) > 1e8
    )
      throw Error('Check the flow, heat capacity, temperature and composition ranges.')
    const rate = a + b,
      capacity = a * c + b * d,
      enthalpy = a * c * t + b * d * u
    const temperature = (enthalpy + q) / capacity
    if (!Number.isFinite(temperature) || temperature <= -273.15 || temperature > 5000)
      throw Error('Outlet temperature is outside the model range.')
    const solute = (a * x + b * y) / 100
    return {
      rate,
      solute,
      concentration: (100 * solute) / rate,
      temperature,
      requiredKW: target * capacity - enthalpy,
      additionalKW: (target - temperature) * capacity,
      residualW: 1000 * (temperature * capacity - enthalpy - q),
    }
  }
  return { defaults, solve }
})()
if (typeof module !== 'undefined') module.exports = ProcessLab
