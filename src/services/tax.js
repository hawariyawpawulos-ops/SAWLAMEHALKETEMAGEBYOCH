"use strict";

/**
 * Tax calculation service.
 * Encapsulates tax assessment logic.
 */

const WORKING_DAYS = Object.freeze({
  annual: 300,
  half_year: 150,
  quarter_year: 75,
});

const PERIOD_FRACTIONS = Object.freeze({
  annual: 1,
  half_year: 0.5,
  quarter_year: 0.25,
});

const ANNUAL_TAX_RATE_BANDS = Object.freeze([
  Object.freeze({ maximumAnnualIncome: 10000, ratePercent: 1 }),
  Object.freeze({ maximumAnnualIncome: 100000, ratePercent: 2 }),
  Object.freeze({ maximumAnnualIncome: 500000, ratePercent: 3 }),
  Object.freeze({ maximumAnnualIncome: 1000000, ratePercent: 5 }),
  Object.freeze({ maximumAnnualIncome: 2000000, ratePercent: 7 }),
  Object.freeze({ maximumAnnualIncome: null, ratePercent: 9 }),
]);

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_DAILY_INCOME = 3333333333.33;

function roundMoney(value) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function parseDateOnly(value, label) {
  if (
    typeof value !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
    new Date(`${value}T00:00:00.000Z`).toISOString().slice(0, 10) !== value
  ) {
    throw new TypeError(`${label} must be a valid calendar date.`);
  }
  return Date.parse(`${value}T00:00:00.000Z`);
}

function validateCollectionConfiguration(input) {
  const period = String(input.period || "");
  if (!Object.prototype.hasOwnProperty.call(WORKING_DAYS, period)) {
    throw new TypeError("Select annual, half-year, or quarter-year billing.");
  }
  const startDate = String(input.startDate || "");
  const endDate = String(input.endDate || "");
  const startTimestamp = parseDateOnly(startDate, "Collection start date");
  const endTimestamp = parseDateOnly(endDate, "Collection end date");
  if (endTimestamp < startTimestamp) {
    throw new TypeError("Collection end date must be on or after the start date.");
  }
  const graceDays = Number(input.graceDays);
  if (!Number.isInteger(graceDays) || graceDays < 0 || graceDays > 3650) {
    throw new TypeError("Grace days must be a whole number from 0 to 3650.");
  }
  const dailyPenaltyRatePercent = Number(input.dailyPenaltyRatePercent);
  if (!Number.isFinite(dailyPenaltyRatePercent) || dailyPenaltyRatePercent < 0 || dailyPenaltyRatePercent > 100) {
    throw new TypeError("Daily penalty rate must be from 0 to 100 percent.");
  }
  const penaltyCapAmount = Number(input.penaltyCapAmount);
  if (!Number.isFinite(penaltyCapAmount) || penaltyCapAmount < 0 || penaltyCapAmount > 999999999999.99) {
    throw new TypeError("Penalty cap must be a non-negative ETB amount.");
  }
  return {
    period,
    startDate,
    endDate,
    graceDays,
    dailyPenaltyRatePercent: roundMoney(dailyPenaltyRatePercent),
    penaltyCapAmount: roundMoney(penaltyCapAmount),
  };
}

function calculateAnnualizedTaxAssessment({ dailyIncome, period }) {
  const daily = Number(dailyIncome);
  const fraction = PERIOD_FRACTIONS[period];
  if (!Object.prototype.hasOwnProperty.call(PERIOD_FRACTIONS, period)) {
    throw new TypeError("Select a valid assessment period.");
  }
  if (!Number.isFinite(daily) || daily < 0 || daily > MAX_DAILY_INCOME) {
    throw new TypeError(
      `Daily income must be from 0 to ${MAX_DAILY_INCOME} ETB.`,
    );
  }
  const annualIncome = roundMoney(daily * WORKING_DAYS.annual);
  const band = ANNUAL_TAX_RATE_BANDS.find(
    ({ maximumAnnualIncome }) =>
      maximumAnnualIncome === null || annualIncome <= maximumAnnualIncome,
  );
  const annualTax = roundMoney((annualIncome * band.ratePercent) / 100);
  const periodTax = roundMoney(annualTax * fraction);
  return {
    period,
    workingDays: WORKING_DAYS[period],
    dailyIncome: roundMoney(daily),
    grossIncome: annualIncome,
    annualIncome,
    taxableIncome: annualIncome,
    taxRatePercent: band.ratePercent,
    annualTax,
    assessedTax: periodTax,
    deductions: 0,
    exemptions: 0,
    penalties: 0,
    otherAdjustments: 0,
    totalTaxPayable: periodTax,
  };
}

function calculateLatePenalty({ unpaidPrincipal, endDate, graceDays, dailyPenaltyRatePercent, penaltyCapAmount, today }) {
  const endTimestamp = parseDateOnly(endDate, "Collection end date");
  const todayTimestamp = parseDateOnly(today, "Current date");
  const grace = Number(graceDays);
  const rate = Number(dailyPenaltyRatePercent);
  const cap = Number(penaltyCapAmount);
  const principal = Number(unpaidPrincipal);
  const penaltyStartTimestamp = endTimestamp + grace * DAY_MS;
  const lateDays = Math.max(
    0,
    Math.floor((todayTimestamp - penaltyStartTimestamp) / DAY_MS),
  );
  const amount = roundMoney(
    Math.min(principal * (rate / 100) * lateDays, cap),
  );
  return {
    lateDays,
    amount,
    penaltyStartDate: new Date(penaltyStartTimestamp + DAY_MS)
      .toISOString()
      .slice(0, 10),
  };
}

module.exports = {
  WORKING_DAYS,
  PERIOD_FRACTIONS,
  ANNUAL_TAX_RATE_BANDS,
  MAX_DAILY_INCOME,
  roundMoney,
  parseDateOnly,
  validateCollectionConfiguration,
  calculateAnnualizedTaxAssessment,
  calculateLatePenalty,
};