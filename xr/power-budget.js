// Independent start-of-run DC headroom check. Use a calibrated source model
// when available. This check cannot predict transient response or protection.
;(function (root) {
  'use strict'
  function budget({
    sourceV,
    floorV,
    seriesOhm,
    currentLimitA,
    temperatureC,
    cutoffC,
    derateWidthC,
    reservedW,
  }) {
    if (
      ![
        sourceV,
        floorV,
        seriesOhm,
        currentLimitA,
        temperatureC,
        cutoffC,
        derateWidthC,
        reservedW,
      ].every(Number.isFinite) ||
      sourceV <= 0 ||
      floorV < 0 ||
      seriesOhm < 0 ||
      currentLimitA < 0 ||
      derateWidthC <= 0 ||
      reservedW < 0
    )
      throw RangeError('Invalid source or demand')
    const thermalA =
      currentLimitA * Math.min(1, Math.max(0, (cutoffC - temperatureC) / derateWidthC))
    const currentA =
      sourceV <= floorV
        ? 0
        : seriesOhm === 0
          ? thermalA
          : Math.min(thermalA, (sourceV - floorV) / seriesOhm, sourceV / (2 * seriesOhm))
    const terminalV = sourceV - currentA * seriesOhm
    const totalW = currentA * terminalV
    return {
      thermalA,
      currentA,
      terminalV,
      totalW,
      reservedW,
      remainingW: Math.max(0, totalW - reservedW),
      shortfallW: Math.max(0, reservedW - totalW),
    }
  }
  if (typeof module === 'object' && module.exports) module.exports = budget
  else root.powerBudget = budget
})(globalThis)
