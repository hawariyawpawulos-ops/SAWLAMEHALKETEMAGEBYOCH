require("dotenv").config();

const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const multer = require("multer");
const bcrypt = require("bcryptjs");
const connectPgSimple = require("connect-pg-simple");
const express = require("express");
const QRCode = require("qrcode");
const rateLimit = require("express-rate-limit");
const session = require("express-session");
const helmet = require("helmet");
const { Pool } = require("pg");
const {
  decryptCheckoutUrl,
  encryptCheckoutUrl,
  getChapaConfiguration,
  initializeChapaTransaction,
  validateVerifiedTransaction,
  verifyChapaTransaction,
  verifyChapaWebhookSignature,
} = require("./chapa");
const {
  fetchArifpayCheckout,
  getCheckoutUrl: validateArifpayCheckoutUrl,
  initializeArifpayCheckout,
  validateArifpaySession,
} = require("./arifpay");
const {
  BANK_ACCOUNT_PROVIDERS,
  detectReceiptImageContentType,
  decryptSecret,
  encryptSecret,
  validateBankAccounts,
  validateBankTransferSubmission,
  validateDepositAccount,
} = require("./payment-config");
const { createTaxpayerLicenseCard } = require("./taxpayer-license-card");
const { createManagerTaxConfigRouter } = require("./tax-config-routes");
const {
  ANNUAL_TAX_RATE_BANDS,
  MAX_DAILY_INCOME,
  assessmentMatchesCollectionCycle,
  calculateAnnualizedTaxAssessment,
  calculateLatePenalty,
  getCollectionStatus,
  validateCollectionConfiguration,
} = require("./tax-collection");
const { WORKING_DAYS } = require("./tax-assessment");
const {
  isValidPassword,
  isValidUsername,
  normalizeUsername,
} = require("./password-policy");
const {
  APPROVED_TAX_LAW_TITLES,
  OFFICIAL_TAX_LAW_REFERENCES,
  TAX_RULE_DOCUMENTS,
  isOfficialTaxLawReference,
  isApprovedTaxLawTitle,
  isTaxRuleDocument,
} = require("./tax-law-sources");
const { hasBusinessClassificationChanged } = require("./taxpayer-registration");

const app = express();
const port = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === "production";

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL must be configured.");
}
if (!process.env.SESSION_SECRET || process.env.SESSION_SECRET.length < 32) {
  throw new Error("SESSION_SECRET must contain at least 32 characters.");
}
if (isProduction && !process.env.PUBLIC_ORIGIN) {
  throw new Error("PUBLIC_ORIGIN must be configured in production.");
}

app.set("trust proxy", 1); // Required on Render so secure cookies work behind HTTPS proxy

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: isProduction ? { rejectUnauthorized: false } : undefined,
});
const PgSessionStore = connectPgSimple(session);
const sessionStore = new PgSessionStore({
  pool,
  createTableIfMissing: true,
  tableName: "web_sessions",
});

const uploadsDirectory = path.join(__dirname, "uploads");
fs.mkdirSync(uploadsDirectory, { recursive: true });
const profileImagesDirectory = path.join(__dirname, "assets", "profiles image");
const staffProfileDirectory = path.join(profileImagesDirectory, "staff");
const taxpayerProfileDirectory = path.join(profileImagesDirectory, "taxpayers");
fs.mkdirSync(staffProfileDirectory, { recursive: true });
fs.mkdirSync(taxpayerProfileDirectory, { recursive: true });
const publicNewsDirectory = path.join(__dirname, "public-news");
fs.mkdirSync(publicNewsDirectory, { recursive: true });
const publicNewsUpload = multer({
  storage: multer.diskStorage({
    destination: publicNewsDirectory,
    filename: (_req, file, callback) => {
      const extension = {
        "image/jpeg": ".jpg",
        "image/png": ".png",
        "image/webp": ".webp",
        "application/pdf": ".pdf",
      }[file.mimetype];
      callback(null, `${crypto.randomUUID()}${extension}`);
    },
  }),
  fileFilter: (_req, file, callback) => {
    const validImage =
      file.fieldname === "image" &&
      ["image/jpeg", "image/png", "image/webp"].includes(file.mimetype);
    const validDocument =
      file.fieldname === "document" && file.mimetype === "application/pdf";
    if (!validImage && !validDocument) {
      const error = new Error("News images must be JPG, PNG, or WebP; documents must be PDF.");
      error.status = 400;
      return callback(error);
    }
    callback(null, true);
  },
});
const profilePhotoUpload = multer({
  storage: multer.diskStorage({
    destination: uploadsDirectory,
    filename: (_req, file, callback) => {
      const extension = {
        "image/jpeg": ".jpg",
        "image/png": ".png",
        "image/webp": ".webp",
      }[file.mimetype];
      callback(null, `${crypto.randomUUID()}${extension}`);
    },
  }),
  limits: { fileSize: 3 * 1024 * 1024 },
  fileFilter: (_req, file, callback) => {
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.mimetype)) {
      const error = new Error("Profile photos must be JPG, PNG, or WebP.");
      error.status = 400;
      return callback(error);
    }
    callback(null, true);
  },
});

const staffProfilePhotoUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 3 * 1024 * 1024 },
  fileFilter: (_req, file, callback) => {
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.mimetype)) {
      const error = new Error("Profile photos must be JPG, PNG, or WebP.");
      error.status = 400;
      return callback(error);
    }
    callback(null, true);
  },
});

const taxpayerDocumentUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, file, callback) => {
      if (file.fieldname === "photo") {
        callback(null, taxpayerProfileDirectory);
      } else {
        callback(null, uploadsDirectory);
      }
    },
    filename: (_req, file, callback) => {
      const extension = path.extname(file.originalname).toLowerCase();
      callback(null, `taxpayer-${crypto.randomUUID()}${extension}`);
    },
  }),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, callback) => {
    const allowedTypes =
      file.fieldname === "photo"
        ? ["image/jpeg", "image/png", "image/webp"]
        : ["image/jpeg", "image/png", "image/webp", "application/pdf"];
    if (!allowedTypes.includes(file.mimetype)) {
      const error = new Error(
        file.fieldname === "photo"
          ? "The taxpayer photo must be JPG, PNG, or WebP."
          : "Documents must be JPG, PNG, WebP, or PDF.",
      );
      error.status = 400;
      return callback(error);
    }
    callback(null, true);
  },
});
const bankTransferProofUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, callback) => {
    if (!file.mimetype.startsWith("image/")) {
      const error = new Error("Upload an image file as proof of your transfer.");
      error.status = 400;
      return callback(error);
    }
    callback(null, true);
  },
});

app.disable("x-powered-by");
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        imgSrc: ["'self'", "data:"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        scriptSrc: ["'self'"],
        objectSrc: ["'none'"],
        frameAncestors: ["'none'"],
      },
    },
  }),
);
app.use(express.json({ limit: "10kb" }));
app.use(
  session({
    name: "sawla_admin",
    secret: process.env.SESSION_SECRET,
    store: sessionStore,
    resave: false,
    saveUninitialized: false,
    rolling: true,
    cookie: {
      httpOnly: true,
      secure: isProduction,
      sameSite: "strict",
      maxAge: 8 * 60 * 60 * 1000,
    },
  }),
);
app.use("/api", (req, res, next) => {
  res.set("Cache-Control", "no-store");
  if (
    [
      "/chapa/webhook",
      "/chapa/callback",
      "/arifpay/notification",
    ].includes(req.path) &&
    req.method === "POST"
  ) {
    return next();
  }
  if (!["GET", "HEAD", "OPTIONS"].includes(req.method)) {
    const origin = req.get("origin");
    const expectedOrigin =
      process.env.PUBLIC_ORIGIN || `${req.protocol}://${req.get("host")}`;
    if (origin && origin !== expectedOrigin) {
      return res.status(403).json({ error: "Request origin is not allowed." });
    }
  }
  next();
});

const asyncRoute = (handler) => (req, res, next) =>
  Promise.resolve(handler(req, res, next)).catch(next);

async function applyDatabaseMigrations() {
  const client = await pool.connect();
  try {
    await client.query("SELECT pg_advisory_lock(732180401)");
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        migration_name VARCHAR(255) PRIMARY KEY,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    const migrationsDirectory = path.join(__dirname, "migrations");
    const migrationFiles = fs
      .readdirSync(migrationsDirectory)
      .filter((name) => /^\d+_[\w-]+\.sql$/.test(name))
      .sort();
    for (const migrationName of migrationFiles) {
      const applied = await client.query(
        "SELECT 1 FROM schema_migrations WHERE migration_name = $1",
        [migrationName],
      );
      if (applied.rowCount) continue;

      await client.query("BEGIN");
      try {
        const sql = fs.readFileSync(
          path.join(migrationsDirectory, migrationName),
          "utf8",
        );
        await client.query(sql);
        await client.query(
          "INSERT INTO schema_migrations (migration_name) VALUES ($1)",
          [migrationName],
        );
        await client.query("COMMIT");
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      }
    }
  } finally {
    await client.query("SELECT pg_advisory_unlock(732180401)");
    client.release();
  }
}

async function findApprovedIncomeStandard(db, criteria, lockForRegistration = false) {
  const lock = lockForRegistration ? "FOR SHARE OF standard" : "";
  const result = await db.query(
    `SELECT standard.*, kebele.name AS kebele_name,
            area.name AS business_area_name,
            condition.name AS business_condition_name,
            category.name AS tax_category_name,
            business_type.name AS business_type_name,
            CURRENT_DATE::text AS assessment_date
     FROM daily_income_assessment_standards standard
     JOIN tax_kebeles kebele ON kebele.id = standard.kebele_id AND kebele.is_active
     JOIN business_areas area
       ON area.id = standard.business_area_id
      AND area.kebele_id = kebele.id AND area.is_active
     JOIN business_conditions condition
       ON condition.id = standard.business_condition_id AND condition.is_active
     JOIN tax_categories category
       ON category.id = standard.tax_category_id AND category.is_active
     JOIN business_types business_type
       ON business_type.id = standard.business_type_id
      AND business_type.tax_category_id = category.id AND business_type.is_active
     WHERE standard.kebele_id = $1
       AND standard.business_area_id = $2
       AND standard.business_condition_id = $3
       AND standard.tax_category_id = $4
       AND standard.business_type_id = $5
       AND standard.approval_status = 'approved'
       AND standard.is_active
       AND standard.effective_from <= CURRENT_DATE
       AND (standard.effective_to IS NULL OR standard.effective_to >= CURRENT_DATE)
     ORDER BY standard.effective_from DESC, standard.version DESC
     LIMIT 1
     ${lock}`,
    [
      criteria.kebeleId,
      criteria.businessAreaId,
      criteria.businessConditionId,
      criteria.taxCategoryId,
      criteria.businessTypeId,
    ],
  );
  return result.rows[0] || null;
}

async function createTaxAssessmentSnapshot(
  client,
  {
    taxpayerId,
    standard,
    period,
    createdBy,
    reassessesAssessmentId = null,
    collectionConfiguration = null,
  },
) {
  const effectiveDate = standard.assessment_date;
  const dailyIncome = Number(standard.daily_income);
  const calculation = calculateAnnualizedTaxAssessment({ dailyIncome, period });
  const workingDays = calculation.workingDays;
  const grossIncome = calculation.grossIncome;
  const activeCollectionConfiguration =
    collectionConfiguration || (await getTaxCollectionRuntime(client)).configuration;
  const collectionTerms = activeCollectionConfiguration
    ? {
        startDate: activeCollectionConfiguration.startDate,
        endDate: activeCollectionConfiguration.endDate,
        graceDays: activeCollectionConfiguration.graceDays,
        dailyPenaltyRatePercent:
          activeCollectionConfiguration.dailyPenaltyRatePercent,
        penaltyCapAmount:
          activeCollectionConfiguration.penaltyCapAmount,
      }
    : null;

  const calculationSnapshot = {
    assessmentDate: effectiveDate,
    period,
    workingDays,
    calculationMethod: "annualized_flat_rate",
    taxRateSchedule: ANNUAL_TAX_RATE_BANDS,
    collectionTerms,
    business: {
      kebele: standard.kebele_name,
      businessArea: standard.business_area_name,
      businessCondition: standard.business_condition_name,
      taxCategory: standard.tax_category_name,
      businessType: standard.business_type_name,
    },
    incomeStandard: {
      id: standard.id,
      version: standard.version,
      assignmentType: standard.assignment_type || "approved_standard",
      dailyIncome,
      effectiveFrom: standard.effective_from,
      effectiveTo: standard.effective_to,
      reference: standard.rule_reference,
      legalSourceId: standard.legal_source_id || null,
      legalSourceTitle: standard.legal_source_title || null,
      ruleDocument: standard.rule_document || null,
      officialReference: standard.official_reference || null,
    },
    adjustments: [],
    calculation,
  };
  const result = await client.query(
    `INSERT INTO tax_assessments (
       taxpayer_id, assessment_standard_id, assessment_standard_version,
       tax_category_id, tax_bracket_set_id, tax_bracket_version,
       assessment_period, working_days, daily_income, gross_income,
       taxable_income, assessed_tax, deductions, exemptions, penalties,
       other_adjustments, total_tax_payable, assessment_status,
       assessment_effective_date, calculation_snapshot, created_by,
       reassesses_assessment_id
     ) VALUES (
       $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20::jsonb,$21,$22
     ) RETURNING id, assessment_period, working_days, daily_income,
                 gross_income, taxable_income, assessed_tax, deductions,
                 exemptions, penalties, other_adjustments, total_tax_payable,
                 assessment_status, assessment_effective_date, created_at`,
    [
      taxpayerId,
      standard.id,
      standard.version,
      standard.tax_category_id,
      null,
      null,
      period,
      workingDays,
      dailyIncome,
      grossIncome,
      calculation?.taxableIncome ?? null,
      calculation?.assessedTax ?? null,
      calculation?.deductions ?? null,
      calculation?.exemptions ?? null,
      calculation?.penalties ?? null,
      calculation?.otherAdjustments ?? null,
      calculation?.totalTaxPayable ?? null,
      calculation ? "assessed" : "awaiting_tax_rules",
      effectiveDate,
      JSON.stringify(calculationSnapshot),
      createdBy,
      reassessesAssessmentId,
    ],
  );
  return {
    assessment: result.rows[0],
    calculation,
    snapshot: calculationSnapshot,
  };
}

async function getAssessmentLineagePaymentTotals(db, assessmentId) {
  const result = await db.query(
    `WITH RECURSIVE assessment_chain AS (
       SELECT id, reassesses_assessment_id
       FROM tax_assessments WHERE id = $1
       UNION ALL
       SELECT previous.id, previous.reassesses_assessment_id
       FROM tax_assessments previous
       JOIN assessment_chain current
         ON current.reassesses_assessment_id = previous.id
     )
     SELECT COALESCE(SUM(collection.amount), 0)::numeric(14,2) AS amount_paid,
            COALESCE(SUM(collection.principal_amount), 0)::numeric(14,2)
              AS principal_paid,
            COALESCE(SUM(collection.penalty_amount), 0)::numeric(14,2)
              AS penalty_paid
     FROM assessment_chain
     JOIN tax_collections collection ON collection.assessment_id = assessment_chain.id`,
    [assessmentId],
  );
  return {
    amountPaid: Number(result.rows[0].amount_paid),
    principalPaid: Number(result.rows[0].principal_paid),
    penaltyPaid: Number(result.rows[0].penalty_paid),
  };
}

async function getTaxCollectionRuntime(db) {
  const [settingsResult, dateResult] = await Promise.all([
    db.query(
      `SELECT key, value FROM system_settings
       WHERE key = ANY($1::text[])`,
      [[
        "tax_collection_enabled",
        "tax_billing_period",
        "tax_collection_start_date",
        "tax_collection_end_date",
        "tax_penalty_grace_days",
        "tax_penalty_daily_rate_percent",
        "tax_penalty_cap_amount",
      ]],
    ),
    db.query("SELECT CURRENT_DATE::text AS today"),
  ]);
  const settings = Object.fromEntries(
    settingsResult.rows.map(({ key, value }) => [key, value]),
  );
  const configValues = {
    period: settings.tax_billing_period || "annual",
    startDate: settings.tax_collection_start_date || "",
    endDate: settings.tax_collection_end_date || "",
    graceDays: settings.tax_penalty_grace_days || "",
    dailyPenaltyRatePercent:
      settings.tax_penalty_daily_rate_percent || "",
    penaltyCapAmount: settings.tax_penalty_cap_amount || "",
  };
  const hasCompleteConfiguration = [
    configValues.startDate,
    configValues.endDate,
    configValues.graceDays,
    configValues.dailyPenaltyRatePercent,
    configValues.penaltyCapAmount,
  ].every((value) => value !== "");
  const configuration = hasCompleteConfiguration
    ? validateCollectionConfiguration(configValues)
    : null;
  const enabled = settings.tax_collection_enabled === "true";
  return {
    enabled,
    period: configValues.period,
    today: dateResult.rows[0].today,
    configuration,
    status: configuration
      ? getCollectionStatus({
          enabled,
          startDate: configuration.startDate,
          endDate: configuration.endDate,
          today: dateResult.rows[0].today,
        })
      : "unconfigured",
  };
}

async function refreshTaxAssessmentsForCollection(client, configuration, createdBy) {
  const taxpayersResult = await client.query(
    `SELECT taxpayer.id, taxpayer.daily_income,
            taxpayer.assessment_standard_id, taxpayer.assessment_rule_version,
            taxpayer.assessment_effective_date,
            taxpayer.daily_income_law_reference,
            taxpayer.daily_income_law_source_id,
            taxpayer.daily_income_rule_document,
            taxpayer.daily_income_official_reference,
            taxpayer.kebele_id, taxpayer.business_area_id,
            taxpayer.business_condition_id, taxpayer.tax_category_id,
            taxpayer.business_type_id,
            kebele.name AS kebele_name, area.name AS business_area_name,
            condition.name AS business_condition_name,
            category.name AS tax_category_name,
            business_type.name AS business_type_name,
            CURRENT_DATE::text AS assessment_date,
            latest.id AS latest_assessment_id,
            latest.assessment_period AS latest_assessment_period,
            latest.daily_income AS latest_assessment_daily_income,
            latest.calculation_snapshot AS latest_assessment_snapshot
     FROM taxpayers taxpayer
     LEFT JOIN tax_kebeles kebele ON kebele.id = taxpayer.kebele_id
     LEFT JOIN business_areas area ON area.id = taxpayer.business_area_id
     LEFT JOIN business_conditions condition
       ON condition.id = taxpayer.business_condition_id
     LEFT JOIN tax_categories category ON category.id = taxpayer.tax_category_id
     LEFT JOIN business_types business_type
       ON business_type.id = taxpayer.business_type_id
     LEFT JOIN LATERAL (
       SELECT assessment.id, assessment.assessment_period,
              assessment.daily_income, assessment.calculation_snapshot
       FROM tax_assessments assessment
       WHERE assessment.taxpayer_id = taxpayer.id
       ORDER BY assessment.created_at DESC, assessment.id DESC
       LIMIT 1
     ) latest ON TRUE
     WHERE taxpayer.status = 'active'
       AND taxpayer.daily_income IS NOT NULL
       AND taxpayer.daily_income >= 0
       AND (
         taxpayer.daily_income_assigned_at IS NOT NULL
         OR taxpayer.daily_income > 0
       )
     ORDER BY taxpayer.id
     FOR UPDATE OF taxpayer`,
  );
  let assessmentsCreated = 0;
  for (const taxpayer of taxpayersResult.rows) {
    if (Number(taxpayer.daily_income) > MAX_DAILY_INCOME) {
      throw new Error(
        `Taxpayer ${taxpayer.id} has daily income above the supported assessment limit.`,
      );
    }
    const previousAssessment = taxpayer.latest_assessment_id
      ? {
          assessment_period: taxpayer.latest_assessment_period,
          daily_income: taxpayer.latest_assessment_daily_income,
          calculation_snapshot: taxpayer.latest_assessment_snapshot,
        }
      : null;
    if (
      assessmentMatchesCollectionCycle(
        previousAssessment,
        taxpayer.daily_income,
        configuration,
      )
    ) {
      continue;
    }
    const previousTerms =
      taxpayer.latest_assessment_snapshot?.collectionTerms || null;
    const sameCollectionCycle =
      previousTerms?.startDate === configuration.startDate &&
      previousTerms?.endDate === configuration.endDate;
    const standard = {
      id: taxpayer.assessment_standard_id,
      version: taxpayer.assessment_rule_version,
      daily_income: taxpayer.daily_income,
      assessment_date: taxpayer.assessment_date,
      effective_from: taxpayer.assessment_effective_date || taxpayer.assessment_date,
      effective_to: null,
      rule_reference: taxpayer.daily_income_law_reference,
      legal_source_id: taxpayer.daily_income_law_source_id,
      assignment_type: taxpayer.assessment_standard_id
        ? "approved_standard"
        : "manual_law_based",
      rule_document: taxpayer.daily_income_rule_document,
      official_reference: taxpayer.daily_income_official_reference,
      tax_category_id: taxpayer.tax_category_id,
      kebele_name: taxpayer.kebele_name,
      business_area_name: taxpayer.business_area_name,
      business_condition_name: taxpayer.business_condition_name,
      tax_category_name: taxpayer.tax_category_name,
      business_type_name: taxpayer.business_type_name,
    };
    await createTaxAssessmentSnapshot(client, {
      taxpayerId: taxpayer.id,
      standard,
      period: configuration.period,
      createdBy,
      reassessesAssessmentId: sameCollectionCycle
        ? taxpayer.latest_assessment_id
        : null,
      collectionConfiguration: configuration,
    });
    assessmentsCreated += 1;
  }
  return assessmentsCreated;
}

async function getAssessmentBalance(db, assessment, runtime) {
  const paymentTotals = await getAssessmentLineagePaymentTotals(
    db,
    assessment.id,
  );
  const totalTaxPayable = Number(assessment.total_tax_payable || 0);
  const principalOutstanding = Math.max(
    0,
    Math.round(
      (totalTaxPayable - paymentTotals.principalPaid + Number.EPSILON) * 100,
    ) / 100,
  );
  const collectionTerms =
    assessment.calculation_snapshot?.collectionTerms || runtime.configuration;
  const penalty = collectionTerms
    ? calculateLatePenalty({
        unpaidPrincipal: principalOutstanding,
        endDate: collectionTerms.endDate,
        graceDays: collectionTerms.graceDays,
        dailyPenaltyRatePercent: collectionTerms.dailyPenaltyRatePercent,
        penaltyCapAmount: collectionTerms.penaltyCapAmount,
        today: runtime.today,
      })
    : { lateDays: 0, amount: 0, penaltyStartDate: null };
  const penaltyAmount = Math.max(penalty.amount, paymentTotals.penaltyPaid);
  const penaltyOutstanding = Math.max(
    0,
    Math.round(
      (penaltyAmount - paymentTotals.penaltyPaid + Number.EPSILON) * 100,
    ) / 100,
  );
  return {
    ...paymentTotals,
    principalOutstanding,
    lateDays: penalty.lateDays,
    penaltyAmount,
    penaltyPaid: paymentTotals.penaltyPaid,
    penaltyOutstanding,
    penaltyStartDate: penalty.penaltyStartDate,
    outstandingBalance: Math.round(
      (principalOutstanding + penaltyOutstanding + Number.EPSILON) * 100,
    ) / 100,
  };
}

function getCollectionPaymentError(runtime) {
  if (runtime.status === "disabled") {
    return "Tax collection is currently disabled by the manager.";
  }
  if (runtime.status === "scheduled") {
    return `Tax collection opens on ${runtime.configuration.startDate}.`;
  }
  if (runtime.status === "unconfigured") {
    return "The manager has not configured the tax collection period.";
  }
  return null;
}

async function initializeDatabase() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS admin_accounts (
      id BIGSERIAL PRIMARY KEY,
      username VARCHAR(32) NOT NULL,
      password_hash TEXT NOT NULL,
      role VARCHAR(32) NOT NULL DEFAULT 'registrar_officer',
      is_active BOOLEAN NOT NULL DEFAULT TRUE,
      is_trashed BOOLEAN NOT NULL DEFAULT FALSE,
      trashed_at TIMESTAMPTZ,
      must_change_password BOOLEAN NOT NULL DEFAULT TRUE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      last_login_at TIMESTAMPTZ
    )
  `);
  await pool.query(
    "ALTER TABLE admin_accounts ADD COLUMN IF NOT EXISTS role VARCHAR(32)",
  );
  await pool.query(
    "ALTER TABLE admin_accounts ADD COLUMN IF NOT EXISTS is_trashed BOOLEAN",
  );
  await pool.query(
    "ALTER TABLE admin_accounts ADD COLUMN IF NOT EXISTS trashed_at TIMESTAMPTZ",
  );
  await pool.query(
    "ALTER TABLE admin_accounts ADD COLUMN IF NOT EXISTS full_name VARCHAR(120)",
  );
  await pool.query(
    "ALTER TABLE admin_accounts ADD COLUMN IF NOT EXISTS date_of_birth DATE",
  );
  await pool.query(
    "ALTER TABLE admin_accounts ADD COLUMN IF NOT EXISTS gender VARCHAR(20)",
  );
  await pool.query(
    "ALTER TABLE admin_accounts ADD COLUMN IF NOT EXISTS phone VARCHAR(32)",
  );
  await pool.query(
    "ALTER TABLE admin_accounts ADD COLUMN IF NOT EXISTS email VARCHAR(160)",
  );
  await pool.query(
    "ALTER TABLE admin_accounts ADD COLUMN IF NOT EXISTS department VARCHAR(120)",
  );
  await pool.query(
    "ALTER TABLE admin_accounts ADD COLUMN IF NOT EXISTS profile_photo VARCHAR(255)",
  );
  await pool.query(
    "ALTER TABLE admin_accounts ADD COLUMN IF NOT EXISTS profile_photo_data BYTEA",
  );
  await pool.query(
    "ALTER TABLE admin_accounts ADD COLUMN IF NOT EXISTS profile_photo_mime VARCHAR(64)",
  );
  await pool.query(
    "ALTER TABLE admin_accounts ADD COLUMN IF NOT EXISTS employee_id VARCHAR(32)",
  );
  await pool.query(
    "UPDATE admin_accounts SET role = 'system_administrator' WHERE LOWER(username) = 'admin'",
  );
  await pool.query(
    "UPDATE admin_accounts SET role = 'registrar_officer' WHERE role IS NULL",
  );
  await pool.query(
    "UPDATE admin_accounts SET is_trashed = FALSE WHERE is_trashed IS NULL",
  );
  await pool.query(
    "ALTER TABLE admin_accounts ALTER COLUMN role SET DEFAULT 'registrar_officer'",
  );
  await pool.query(
    "ALTER TABLE admin_accounts ALTER COLUMN role SET NOT NULL",
  );
  await pool.query(
    "ALTER TABLE admin_accounts ALTER COLUMN is_trashed SET DEFAULT FALSE",
  );
  await pool.query(
    "ALTER TABLE admin_accounts ALTER COLUMN is_trashed SET NOT NULL",
  );
  await migrateLegacyStaffProfilePhotos();
  await pool.query(`
    CREATE TABLE IF NOT EXISTS system_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  await pool.query(`
    INSERT INTO system_settings (key, value)
    VALUES ('tax_collection_enabled', 'false')
    ON CONFLICT (key) DO NOTHING
  `);
  await pool.query(`
    INSERT INTO system_settings (key, value)
    VALUES
      ('tax_collection_start_date', ''),
      ('tax_collection_end_date', ''),
      ('tax_penalty_grace_days', ''),
      ('tax_penalty_daily_rate_percent', ''),
      ('tax_penalty_cap_amount', '')
    ON CONFLICT (key) DO NOTHING
  `);
  await pool.query(`
    INSERT INTO system_settings (key, value)
    VALUES
      ('organization_contact_email', ''),
      ('organization_contact_whatsapp', ''),
      ('organization_contact_office_phone', ''),
      ('organization_social_facebook', ''),
      ('organization_social_instagram', ''),
      ('organization_social_x', ''),
      ('organization_social_youtube', ''),
      ('organization_social_telegram', ''),
      ('organization_social_tiktok', '')
    ON CONFLICT (key) DO NOTHING
  `);
  await pool.query(`
    INSERT INTO system_settings (key, value)
    VALUES
      ('payment_deposit_account_name', ''),
      ('payment_deposit_account_number', ''),
      ('payment_bank_accounts', '[]'),
      ('payment_arifpay_api_key_encrypted', ''),
      ('payment_arifpay_mode', 'sandbox'),
      ('payment_enabled_methods', '[]')
    ON CONFLICT (key) DO NOTHING
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS attendance_sessions (
      id BIGSERIAL PRIMARY KEY,
      period VARCHAR(20) NOT NULL,
      started_by BIGINT REFERENCES admin_accounts(id),
      started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      expires_at TIMESTAMPTZ NOT NULL,
      status VARCHAR(20) NOT NULL DEFAULT 'open'
    )
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS attendance_records (
      id BIGSERIAL PRIMARY KEY,
      session_id BIGINT NOT NULL REFERENCES attendance_sessions(id) ON DELETE CASCADE,
      officer_id BIGINT NOT NULL REFERENCES admin_accounts(id),
      status VARCHAR(20) NOT NULL DEFAULT 'pending',
      responded_at TIMESTAMPTZ,
      UNIQUE(session_id, officer_id)
    )
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS taxpayers (
      id BIGSERIAL PRIMARY KEY,
      organization_name VARCHAR(160) NOT NULL,
      owner_name VARCHAR(120) NOT NULL,
      tin_number VARCHAR(32) NOT NULL UNIQUE,
      fayda_number VARCHAR(32),
      kebele VARCHAR(80),
      phone VARCHAR(32),
      tax_category VARCHAR(100) NOT NULL,
      address TEXT,
      photo_path VARCHAR(255),
      profile_photo_data BYTEA,
      profile_photo_mime VARCHAR(64),
      tin_document_path VARCHAR(255),
      fayda_document_path VARCHAR(255),
      kebele_document_path VARCHAR(255),
      organization_document_path VARCHAR(255),
      status VARCHAR(20) NOT NULL DEFAULT 'active',
      registered_by BIGINT REFERENCES admin_accounts(id),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  await pool.query(
    "ALTER TABLE taxpayers ADD COLUMN IF NOT EXISTS profile_photo_data BYTEA",
  );
  await pool.query(
    "ALTER TABLE taxpayers ADD COLUMN IF NOT EXISTS profile_photo_mime VARCHAR(64)",
  );
  await migrateLegacyTaxpayerProfilePhotos();
  await pool.query(
    "ALTER TABLE taxpayers ADD COLUMN IF NOT EXISTS organization_document_path VARCHAR(255)",
  );
  await pool.query(
    "ALTER TABLE taxpayers ADD COLUMN IF NOT EXISTS password_hash TEXT",
  );
  await pool.query(
    "ALTER TABLE taxpayers ADD COLUMN IF NOT EXISTS license_number VARCHAR(32)",
  );
  await pool.query(
    "ALTER TABLE taxpayers ADD COLUMN IF NOT EXISTS must_change_password BOOLEAN NOT NULL DEFAULT TRUE",
  );
  await pool.query(
    "ALTER TABLE taxpayers ADD COLUMN IF NOT EXISTS daily_income NUMERIC(14,2) NOT NULL DEFAULT 0",
  );
  await pool.query(`
    INSERT INTO system_settings (key, value)
    VALUES ('tax_billing_period', 'annual')
    ON CONFLICT (key) DO NOTHING
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS tax_collections (
      id BIGSERIAL PRIMARY KEY,
      taxpayer_id BIGINT NOT NULL REFERENCES taxpayers(id) ON DELETE CASCADE,
      tax_category VARCHAR(100) NOT NULL,
      amount NUMERIC(14,2) NOT NULL CHECK (amount >= 0),
      principal_amount NUMERIC(14,2) NOT NULL DEFAULT 0,
      penalty_amount NUMERIC(14,2) NOT NULL DEFAULT 0,
      payment_method VARCHAR(40) NOT NULL DEFAULT 'cash',
      collected_by BIGINT REFERENCES admin_accounts(id),
      collected_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  await pool.query(
    "ALTER TABLE tax_collections ADD COLUMN IF NOT EXISTS principal_amount NUMERIC(14,2) NOT NULL DEFAULT 0",
  );
  await pool.query(
    "ALTER TABLE tax_collections ADD COLUMN IF NOT EXISTS penalty_amount NUMERIC(14,2) NOT NULL DEFAULT 0",
  );
  await pool.query(`
    UPDATE tax_collections
    SET principal_amount = amount
    WHERE principal_amount = 0 AND penalty_amount = 0
  `);
  await pool.query(`
    CREATE UNIQUE INDEX IF NOT EXISTS admin_accounts_username_unique
    ON admin_accounts (LOWER(username))
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS admin_audit_log (
      id BIGSERIAL PRIMARY KEY,
      actor_id BIGINT REFERENCES admin_accounts(id) ON DELETE SET NULL,
      action VARCHAR(64) NOT NULL,
      target_username VARCHAR(32) NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  await applyDatabaseMigrations();

  const { rows } = await pool.query(
    "SELECT id FROM admin_accounts LIMIT 1",
  );
  if (rows.length) return;

  const username = normalizeUsername(
    process.env.BOOTSTRAP_ADMIN_USERNAME || "admin",
  );
  const password = process.env.BOOTSTRAP_ADMIN_PASSWORD;
  if (
    !isValidUsername(username) ||
    !password ||
    Buffer.byteLength(password, "utf8") > 72
  ) {
    throw new Error(
      "No administrator exists. Configure a valid BOOTSTRAP_ADMIN_USERNAME and BOOTSTRAP_ADMIN_PASSWORD.",
    );
  }

  const passwordHash = await bcrypt.hash(password, 12);
  await pool.query(
    `INSERT INTO admin_accounts (username, password_hash, role, must_change_password)
     VALUES ($1, $2, 'system_administrator', TRUE)
     ON CONFLICT DO NOTHING`,
    [username, passwordHash],
  );
}

function accountFromRequest(req, res, next) {
  if (!req.session.adminId) {
    return res.status(401).json({ error: "Please log in." });
  }
  return pool
    .query(
      `SELECT id, username, role, full_name, profile_photo, is_active, is_trashed, must_change_password
       FROM admin_accounts WHERE id = $1`,
      [req.session.adminId],
    )
    .then(({ rows }) => {
      const account = rows[0];
      if (!account || !account.is_active || account.is_trashed) {
        return req.session.destroy(() =>
          res.status(401).json({ error: "Please log in." }),
        );
      }
      req.admin = account;
      next();
    })
    .catch(next);
}

function requireChangedPassword(req, res, next) {
  if (req.admin.must_change_password) {
    return res.status(403).json({
      error: "Change your temporary password before continuing.",
      code: "PASSWORD_CHANGE_REQUIRED",
    });
  }
  next();
}

function requireAdmin(req, res, next) {
  accountFromRequest(req, res, (error) => {
    if (error) return next(error);
    requireChangedPassword(req, res, next);
  });
}

function requireSystemAdministrator(req, res, next) {
  requireAdmin(req, res, (error) => {
    if (error) return next(error);
    if (req.admin.role !== "system_administrator") {
      return res.status(403).json({
        error: "Only the system administrator can perform this action.",
      });
    }
    next();
  });
}

function requireRoles(roles) {
  return (req, res, next) => {
    requireAdmin(req, res, (error) => {
      if (error) return next(error);
      if (!roles.includes(req.admin.role)) {
        return res.status(403).json({
          error: "You do not have access to this dashboard.",
        });
      }
      next();
    });
  };
}

async function readDepositAccount(db = pool) {
  const { rows } = await db.query(
    `SELECT key, value FROM system_settings
     WHERE key = ANY($1::text[])`,
    [["payment_deposit_account_name", "payment_deposit_account_number"]],
  );
  const settings = new Map(rows.map(({ key, value }) => [key, value]));
  return {
    accountName: settings.get("payment_deposit_account_name") || "",
    accountNumber: settings.get("payment_deposit_account_number") || "",
  };
}

async function readBankAccounts(db = pool) {
  const { rows } = await db.query(
    "SELECT value FROM system_settings WHERE key = $1",
    ["payment_bank_accounts"],
  );
  const savedAccounts = rows[0]?.value ? JSON.parse(rows[0].value) : [];
  const supportedProviderIds = new Set(
    BANK_ACCOUNT_PROVIDERS.map(({ id }) => id),
  );
  const accounts = validateBankAccounts(
    savedAccounts.filter(
      (account) =>
        account &&
        typeof account === "object" &&
        supportedProviderIds.has(account.providerId),
    ),
  );
  const configured = new Map(accounts.map((account) => [account.id, account]));
  const legacyCbeAccount = await readDepositAccount(db);
  if (legacyCbeAccount.accountNumber && !configured.has("cbe")) {
    configured.set("cbe", {
      ...BANK_ACCOUNT_PROVIDERS.find(({ id }) => id === "cbe"),
      accountName: legacyCbeAccount.accountName || "Sawla Tax Center",
      accountNumber: legacyCbeAccount.accountNumber,
    });
  }
  return BANK_ACCOUNT_PROVIDERS.flatMap((provider) => {
    const account = configured.get(provider.id);
    return account ? [{ ...provider, ...account }] : [];
  });
}

function formatBankAccountConfiguration(accounts) {
  const configured = new Map(accounts.map((account) => [account.id, account]));
  return BANK_ACCOUNT_PROVIDERS.map((provider) => {
    const account = configured.get(provider.id);
    return {
      providerId: provider.id,
      name: provider.name,
      type: provider.type,
      accountName: account?.accountName || "",
      accountNumber: account?.accountNumber || "",
    };
  });
}

async function readArifpaySettings(db = pool) {
  const { rows } = await db.query(
    `SELECT key, value FROM system_settings
     WHERE key = ANY($1::text[])`,
    [["payment_arifpay_api_key_encrypted", "payment_arifpay_mode"]],
  );
  const settings = new Map(rows.map(({ key, value }) => [key, value]));
  return {
    encryptedApiKey: settings.get("payment_arifpay_api_key_encrypted") || "",
    mode: settings.get("payment_arifpay_mode") || "sandbox",
  };
}

function arifpayConfiguration(settings) {
  const mode = settings.mode;
  const modeValid = ["sandbox", "live"].includes(mode);
  const encryptionKey = process.env.ARIFPAY_ENCRYPTION_KEY || "";
  const encryptionKeyConfigured = /^[a-f\d]{64}$/i.test(encryptionKey);
  const apiKeyConfigured = Boolean(settings.encryptedApiKey);
  const livePaymentsApproved =
    String(process.env.ARIFPAY_LIVE_PAYMENTS_APPROVED || "").toLowerCase() ===
    "true";
  let configurationError = "";
  if (!modeValid) {
    configurationError = "ArifPay mode must be sandbox or live.";
  } else if (!apiKeyConfigured) {
    configurationError = "Save an ArifPay API key.";
  } else if (!encryptionKeyConfigured) {
    configurationError =
      "Configure ARIFPAY_ENCRYPTION_KEY as 64 hexadecimal characters.";
  } else if (mode === "live" && !livePaymentsApproved) {
    configurationError =
      "Live payments require ARIFPAY_LIVE_PAYMENTS_APPROVED=true.";
  }
  return {
    provider: "ArifPay",
    mode,
    enabled: !configurationError,
    apiKeyConfigured,
    encryptionKeyConfigured,
    livePaymentsApproved,
    configurationError,
  };
}

app.get(
  "/api/finance/payment-account",
  requireRoles(["finance_officer"]),
  asyncRoute(async (_req, res) => {
    const config = await readDepositAccount();
    return res.json({
      accountName: config.accountName,
      accountNumber: config.accountNumber,
    });
  }),
);

app.post(
  "/api/finance/payment-account",
  requireRoles(["finance_officer"]),
  asyncRoute(async (req, res) => {
    let account;
    try {
      account = validateDepositAccount(req.body || {});
    } catch (error) {
      if (error instanceof TypeError) {
        return res.status(400).json({ error: error.message });
      }
      throw error;
    }

    const savedBankAccounts = (await readBankAccounts())
      .filter(({ id }) => id !== "cbe")
      .map(({ id, accountName, accountNumber }) => ({
        providerId: id,
        accountName,
        accountNumber,
      }));
    if (account.accountNumber) {
      savedBankAccounts.push({
        providerId: "cbe",
        accountName: account.accountName || "Sawla Tax Center",
        accountNumber: account.accountNumber,
      });
    }

    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      for (const [key, value] of [
        ["payment_deposit_account_name", account.accountName],
        ["payment_deposit_account_number", account.accountNumber],
        ["payment_bank_accounts", JSON.stringify(savedBankAccounts)],
      ]) {
        await client.query(
          `INSERT INTO system_settings (key, value, updated_at)
           VALUES ($1, $2, NOW())
           ON CONFLICT (key)
           DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
          [key, value],
        );
      }
      await client.query(
        `INSERT INTO admin_audit_log (actor_id, action, target_username)
         VALUES ($1, 'payment_deposit_account_updated', 'central_cbe_account')`,
        [req.admin.id],
      );
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
    return res.json(account);
  }),
);

app.get(
  "/api/finance/bank-accounts",
  requireRoles(["finance_officer"]),
  asyncRoute(async (_req, res) => {
    const accounts = await readBankAccounts();
    return res.json({ accounts: formatBankAccountConfiguration(accounts) });
  }),
);

app.post(
  "/api/finance/bank-accounts",
  requireRoles(["finance_officer"]),
  asyncRoute(async (req, res) => {
    let accounts;
    try {
      accounts = validateBankAccounts(req.body?.accounts);
    } catch (error) {
      if (error instanceof TypeError) {
        return res.status(400).json({ error: error.message });
      }
      throw error;
    }

    const savedAccounts = accounts.map(
      ({ id, accountName, accountNumber }) => ({
        providerId: id,
        accountName,
        accountNumber,
      }),
    );
    const cbeAccount = accounts.find(({ id }) => id === "cbe");
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      for (const [key, value] of [
        ["payment_bank_accounts", JSON.stringify(savedAccounts)],
        ["payment_deposit_account_name", cbeAccount?.accountName || ""],
        ["payment_deposit_account_number", cbeAccount?.accountNumber || ""],
      ]) {
        await client.query(
          `INSERT INTO system_settings (key, value, updated_at)
           VALUES ($1, $2, NOW())
           ON CONFLICT (key)
           DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
          [key, value],
        );
      }
      await client.query(
        `INSERT INTO admin_audit_log (actor_id, action, target_username)
         VALUES ($1, 'payment_bank_accounts_updated', 'bank_and_wallet_accounts')`,
        [req.admin.id],
      );
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
    return res.json({ accounts: formatBankAccountConfiguration(accounts) });
  }),
);

app.get(
  "/api/finance/bank-transfers",
  requireRoles(["finance_officer"]),
  asyncRoute(async (_req, res) => {
    const { rows } = await pool.query(
      `SELECT transfer.id, transfer.institution_name, transfer.account_name_snapshot,
              transfer.account_number_snapshot, transfer.amount,
              transfer.transfer_reference, transfer.proof_content_type,
              transfer.created_at,
              taxpayer.organization_name, taxpayer.tin_number
       FROM bank_transfer_submissions transfer
       JOIN taxpayers taxpayer ON taxpayer.id = transfer.taxpayer_id
       WHERE transfer.status = 'pending'
       ORDER BY transfer.created_at ASC`,
    );
    return res.json({ submissions: rows });
  }),
);

app.get(
  "/api/finance/bank-transfers/:id/proof",
  requireRoles(["finance_officer"]),
  asyncRoute(async (req, res) => {
    if (!/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(req.params.id)) {
      return res.status(400).json({ error: "Invalid bank transfer reference." });
    }
    const { rows } = await pool.query(
      `SELECT proof_image, proof_content_type
       FROM bank_transfer_submissions
       WHERE id = $1 AND proof_image IS NOT NULL`,
      [req.params.id],
    );
    const proof = rows[0];
    if (!proof) return res.status(404).json({ error: "Transfer proof was not found." });
    res.set("X-Content-Type-Options", "nosniff");
    res.set("Content-Disposition", "inline");
    return res.type(proof.proof_content_type).send(proof.proof_image);
  }),
);

app.post(
  "/api/finance/bank-transfers/:id/review",
  requireRoles(["finance_officer"]),
  asyncRoute(async (req, res) => {
    if (!/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(req.params.id)) {
      return res.status(400).json({ error: "Invalid bank transfer reference." });
    }
    const action = String(req.body?.action || "");
    const reviewNote = String(req.body?.reviewNote || "").trim();
    if (!["approve", "reject"].includes(action)) {
      return res.status(400).json({ error: "Choose approve or reject." });
    }
    if (
      action === "reject" &&
      (!reviewNote || reviewNote.length > 500 || /[\u0000-\u001f\u007f]/.test(reviewNote))
    ) {
      return res.status(400).json({
        error: "Enter a rejection reason of 1 to 500 characters.",
      });
    }

    const client = await pool.connect();
    let transactionStarted = false;
    try {
      await client.query("BEGIN");
      transactionStarted = true;
      const { rows } = await client.query(
        `SELECT * FROM bank_transfer_submissions
         WHERE id = $1 FOR UPDATE`,
        [req.params.id],
      );
      const submission = rows[0];
      if (!submission) {
        await client.query("ROLLBACK");
        transactionStarted = false;
        return res.status(404).json({ error: "Bank transfer was not found." });
      }
      if (submission.status !== "pending") {
        await client.query("ROLLBACK");
        transactionStarted = false;
        return res.status(409).json({
          error: "This bank transfer has already been reviewed.",
        });
      }

      if (action === "approve" && !submission.proof_image) {
        await client.query("ROLLBACK");
        transactionStarted = false;
        return res.status(409).json({
          error: "A transfer receipt image is required before this transfer can be approved.",
        });
      }

      if (action === "reject") {
        await client.query(
          `UPDATE bank_transfer_submissions
           SET status = 'rejected', review_note = $1, reviewed_by = $2,
               reviewed_at = NOW(), updated_at = NOW()
           WHERE id = $3`,
          [reviewNote, req.admin.id, submission.id],
        );
        await client.query(
          `INSERT INTO admin_audit_log (actor_id, action, target_username)
           VALUES ($1, 'bank_transfer_rejected', $2)`,
          [req.admin.id, submission.institution_id],
        );
        await client.query("COMMIT");
        transactionStarted = false;
        return res.json({ status: "rejected" });
      }

      const assessmentResult = await client.query(
        `SELECT assessment.id, assessment.total_tax_payable,
                assessment.calculation_snapshot,
                category.name AS tax_category
         FROM tax_assessments assessment
         LEFT JOIN tax_categories category ON category.id = assessment.tax_category_id
         WHERE assessment.id = $1 AND assessment.taxpayer_id = $2
         FOR UPDATE OF assessment`,
        [submission.assessment_id, submission.taxpayer_id],
      );
      const assessment = assessmentResult.rows[0];
      if (!assessment) {
        await client.query("ROLLBACK");
        transactionStarted = false;
        return res.status(409).json({
          error: "The assessment for this bank transfer is unavailable.",
        });
      }
      const runtime = await getTaxCollectionRuntime(client);
      const collectionError = getCollectionPaymentError(runtime);
      if (collectionError) {
        await client.query("ROLLBACK");
        transactionStarted = false;
        return res.status(403).json({ error: collectionError });
      }
      const pendingOnlinePayment = await client.query(
        `SELECT 1 FROM payment_intents
         WHERE assessment_id = $1 AND status = 'pending' LIMIT 1`,
        [assessment.id],
      );
      if (pendingOnlinePayment.rowCount) {
        await client.query("ROLLBACK");
        transactionStarted = false;
        return res.status(409).json({
          error: "An online payment is pending for this assessment. Verify it before approving this transfer.",
        });
      }
      const balanceState = await getAssessmentBalance(
        client,
        assessment,
        runtime,
      );
      const amount = Number(submission.amount);
      if (amount > balanceState.outstandingBalance) {
        await client.query("ROLLBACK");
        transactionStarted = false;
        return res.status(409).json({
          error: `The transfer exceeds the outstanding balance of ${balanceState.outstandingBalance.toFixed(2)} ETB.`,
        });
      }
      const penaltyAmount =
        Math.round(Math.min(amount, balanceState.penaltyOutstanding) * 100) /
        100;
      const principalAmount = Math.round((amount - penaltyAmount) * 100) / 100;
      const remainingBalance =
        Math.round((balanceState.outstandingBalance - amount) * 100) / 100;
      const collectionResult = await client.query(
        `INSERT INTO tax_collections
           (taxpayer_id, assessment_id, tax_category, amount,
            principal_amount, penalty_amount, payment_method, collected_by)
         VALUES ($1,$2,$3,$4,$5,$6,'Bank transfer',$7)
         RETURNING id`,
        [
          submission.taxpayer_id,
          assessment.id,
          assessment.tax_category || "Uncategorized",
          amount,
          principalAmount,
          penaltyAmount,
          req.admin.id,
        ],
      );
      await client.query(
        `UPDATE bank_transfer_submissions
         SET status = 'approved', collection_id = $1, reviewed_by = $2,
             reviewed_at = NOW(), updated_at = NOW()
         WHERE id = $3`,
        [collectionResult.rows[0].id, req.admin.id, submission.id],
      );
      await client.query(
        `INSERT INTO admin_audit_log (actor_id, action, target_username)
         VALUES ($1, 'bank_transfer_approved', $2)`,
        [req.admin.id, submission.institution_id],
      );
      await client.query("COMMIT");
      transactionStarted = false;
      return res.json({
        status: "approved",
        collectionId: collectionResult.rows[0].id,
        remainingBalance,
        clearanceCertificateAvailable: remainingBalance === 0,
      });
    } catch (error) {
      if (transactionStarted) await client.query("ROLLBACK");
      if (error.code === "23505") {
        return res.status(409).json({
          error: "This transfer reference has already been submitted.",
        });
      }
      throw error;
    } finally {
      client.release();
    }
  }),
);

app.use(
  "/api/manager",
  createManagerTaxConfigRouter({
    pool,
    requireRoles,
    asyncRoute,
    createTaxAssessmentSnapshot,
  }),
);

function unlinkNewsFiles(files) {
  for (const file of Object.values(files || {}).flat()) {
    fs.unlink(file.path, (error) => {
      if (error && error.code !== "ENOENT") console.error(error);
    });
  }
}

const ANNOUNCEMENT_CATEGORIES = Object.freeze([
  "notice",
  "event",
  "update",
  "law",
  "publication",
]);

function unlinkStoredNewsUrls(fileUrls) {
  for (const fileUrl of fileUrls || []) {
    if (typeof fileUrl !== "string" || !fileUrl.startsWith("/news-files/")) {
      continue;
    }
    const filename = path.basename(fileUrl);
    const filePath = path.join(publicNewsDirectory, filename);
    if (path.dirname(filePath) !== publicNewsDirectory) continue;
    fs.unlink(filePath, (error) => {
      if (error && error.code !== "ENOENT") console.error(error);
    });
  }
}

function normalizeStoredPaths(arrayValue, singleValue) {
  const paths = Array.isArray(arrayValue)
    ? arrayValue.filter((item) => typeof item === "string" && item.trim())
    : [];
  if (!paths.length && typeof singleValue === "string" && singleValue.trim()) {
    paths.push(singleValue.trim());
  }
  return paths;
}

function parseAnnouncementSubmission(body, files, existing = null) {
  const title = String(body?.title || "").trim();
  const text = String(body?.body || "").trim();
  const category = body?.category
    ? String(body.category).trim()
    : existing?.category || (isApprovedTaxLawTitle(title) ? "law" : "notice");

  if (!title || title.length > 160 || !text || text.length > 10000) {
    return {
      error:
        "Enter a title (up to 160 characters) and publication text (up to 10,000 characters).",
    };
  }
  if (!ANNOUNCEMENT_CATEGORIES.includes(category)) {
    return { error: "Select a valid publication category." };
  }

  const uploadedImages = (files?.image || []).map(
    (file) => `/news-files/${file.filename}`,
  );
  const uploadedDocuments = (files?.document || []).map(
    (file) => `/news-files/${file.filename}`,
  );
  const existingImages = normalizeStoredPaths(
    existing?.image_paths,
    existing?.image_path,
  );
  const existingDocuments = normalizeStoredPaths(
    existing?.document_paths,
    existing?.document_path,
  );
  const removeImage = body?.removeImage === "true";
  const removeDocument = body?.removeDocument === "true";

  const imagePaths = uploadedImages.length
    ? uploadedImages
    : removeImage
    ? []
    : existingImages;

  const documentPaths = uploadedDocuments.length
    ? uploadedDocuments
    : removeDocument
    ? []
    : existingDocuments;

  if (category === "law" && !documentPaths.length) {
    return {
      error: "Attach at least one official PDF document for a tax-law publication.",
    };
  }

  return {
    title,
    text,
    category,
    imagePath: imagePaths[0] || null,
    documentPath: documentPaths[0] || null,
    imagePaths,
    documentPaths,
    replacedUrls: [
      ...(uploadedImages.length || removeImage ? existingImages : []),
      ...(uploadedDocuments.length || removeDocument ? existingDocuments : []),
    ],
  };
}

app.get(
  "/api/announcements",
  asyncRoute(async (_req, res) => {
    const { rows } = await pool.query(
      `SELECT id, title, body, category, image_path, document_path,
              image_paths, document_paths, created_at, updated_at
       FROM public_announcements
       ORDER BY created_at DESC LIMIT 100`,
    );
    return res.json({
      announcements: rows,
      approvedLegalSourceTitles: APPROVED_TAX_LAW_TITLES,
      taxRuleDocuments: TAX_RULE_DOCUMENTS,
      officialTaxLawReferences: OFFICIAL_TAX_LAW_REFERENCES,
    });
  }),
);

app.post(
  "/api/manager/announcements",
  requireRoles(["manager"]),
  publicNewsUpload.fields([{ name: "image" }, { name: "document" }]),
  asyncRoute(async (req, res) => {
    const parsed = parseAnnouncementSubmission(req.body, req.files);
    if (parsed.error) {
      unlinkNewsFiles(req.files);
      return res.status(400).json({ error: parsed.error });
    }
    try {
      const { rows } = await pool.query(
        `INSERT INTO public_announcements
           (title, body, category, image_path, document_path, image_paths, document_paths, created_by)
         VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, $8)
         RETURNING id, title, body, category, image_path, document_path,
                   image_paths, document_paths, created_at, updated_at`,
        [
          parsed.title,
          parsed.text,
          parsed.category,
          parsed.imagePath,
          parsed.documentPath,
          JSON.stringify(parsed.imagePaths),
          JSON.stringify(parsed.documentPaths),
          req.admin.id,
        ],
      );
      return res.status(201).json({ announcement: rows[0] });
    } catch (error) {
      unlinkNewsFiles(req.files);
      throw error;
    }
  }),
);

app.put(
  "/api/manager/announcements/:id",
  requireRoles(["manager"]),
  publicNewsUpload.fields([{ name: "image" }, { name: "document" }]),
  asyncRoute(async (req, res) => {
    if (!/^[1-9]\d*$/.test(req.params.id)) {
      unlinkNewsFiles(req.files);
      return res.status(400).json({ error: "Invalid publication." });
    }
    const client = await pool.connect();
    let updatedRow;
    let replacedUrls = [];
    try {
      await client.query("BEGIN");
      const current = await client.query(
        `SELECT id, category, image_path, document_path, image_paths, document_paths
         FROM public_announcements WHERE id = $1 FOR UPDATE`,
        [req.params.id],
      );
      if (!current.rows[0]) {
        await client.query("ROLLBACK");
        unlinkNewsFiles(req.files);
        return res.status(404).json({ error: "Publication not found." });
      }
      const parsed = parseAnnouncementSubmission(
        req.body,
        req.files,
        current.rows[0],
      );
      if (parsed.error) {
        await client.query("ROLLBACK");
        unlinkNewsFiles(req.files);
        return res.status(400).json({ error: parsed.error });
      }
      replacedUrls = parsed.replacedUrls;
      const updated = await client.query(
        `UPDATE public_announcements
         SET title = $1,
             body = $2,
             category = $3,
             image_path = $4,
             document_path = $5,
             image_paths = $6::jsonb,
             document_paths = $7::jsonb,
             updated_at = NOW()
         WHERE id = $8
         RETURNING id, title, body, category, image_path, document_path,
                   image_paths, document_paths, created_at, updated_at`,
        [
          parsed.title,
          parsed.text,
          parsed.category,
          parsed.imagePath,
          parsed.documentPath,
          JSON.stringify(parsed.imagePaths),
          JSON.stringify(parsed.documentPaths),
          req.params.id,
        ],
      );
      updatedRow = updated.rows[0];
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      unlinkNewsFiles(req.files);
      throw error;
    } finally {
      client.release();
    }
    unlinkStoredNewsUrls(replacedUrls);
    return res.json({ announcement: updatedRow });
  }),
);

app.delete(
  "/api/manager/announcements/:id",
  requireRoles(["manager"]),
  asyncRoute(async (req, res) => {
    if (!/^[1-9]\d*$/.test(req.params.id)) {
      return res.status(400).json({ error: "Invalid announcement." });
    }
    const client = await pool.connect();
    let announcement;
    try {
      await client.query("BEGIN");
      const current = await client.query(
        "SELECT id, category FROM public_announcements WHERE id = $1 FOR UPDATE",
        [req.params.id],
      );
      if (!current.rows[0]) {
        await client.query("ROLLBACK");
        return res.status(404).json({ error: "Announcement not found." });
      }
      if (current.rows[0].category === "law") {
        const reference = await client.query(
          "SELECT 1 FROM taxpayers WHERE daily_income_law_source_id = $1 LIMIT 1",
          [req.params.id],
        );
        if (reference.rowCount) {
          await client.query("ROLLBACK");
          return res.status(409).json({
            error: "This legal publication is referenced by a taxpayer assignment and cannot be deleted.",
          });
        }
      }
      const deleted = await client.query(
        `DELETE FROM public_announcements WHERE id = $1
         RETURNING image_path, document_path, image_paths, document_paths`,
        [req.params.id],
      );
      announcement = deleted.rows[0];
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
    unlinkStoredNewsUrls([
      ...normalizeStoredPaths(announcement.image_paths, announcement.image_path),
      ...normalizeStoredPaths(
        announcement.document_paths,
        announcement.document_path,
      ),
    ]);
    return res.json({ success: true });
  }),
);

function validateAccountUsername(username) {
  const normalized = normalizeUsername(username);
  if (!isValidUsername(normalized)) {
    return null;
  }
  return normalized;
}

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many login attempts. Try again later." },
});

app.post(
  "/api/auth/login",
  loginLimiter,
  asyncRoute(async (req, res) => {
    const body = req.body || {};
    const username = normalizeUsername(body.username);
    const password = body.password;
    if (!username || typeof password !== "string") {
      return res.status(400).json({ error: "Enter a username and password." });
    }

    const { rows } = await pool.query(
      `SELECT id, username, role, password_hash, is_active, is_trashed, must_change_password
       FROM admin_accounts WHERE LOWER(username) = $1`,
      [username],
    );
    const account = rows[0];
    const passwordMatches =
      account && (await bcrypt.compare(password, account.password_hash));
    if (!account || !account.is_active || account.is_trashed || !passwordMatches) {
      return res.status(401).json({ error: "Invalid username or password." });
    }

    await new Promise((resolve, reject) =>
      req.session.regenerate((error) => (error ? reject(error) : resolve())),
    );
    req.session.adminId = account.id;
    await pool.query(
      "UPDATE admin_accounts SET last_login_at = NOW() WHERE id = $1",
      [account.id],
    );
    return res.json({
      authenticated: true,
      mustChangePassword: account.must_change_password,
    });
  }),
);

const ADMIN_SELF_PROFILE_COLUMNS = `
  id, username, role, full_name,
  TO_CHAR(date_of_birth, 'YYYY-MM-DD') AS date_of_birth,
  gender, phone, email, department, profile_photo, employee_id,
  is_active, must_change_password AS "mustChangePassword",
  created_at, last_login_at
`;

function validateSelfProfileUpdate(body) {
  const cleanText = (value) =>
    typeof value === "string" ? value.trim() : "";
  const hasControlChars = (value) => /[\u0000-\u001f\u007f]/.test(value);

  const username = validateAccountUsername(body?.username);
  if (!username) {
    return {
      error:
        "Username must be 3 to 32 characters (letters, numbers, dots, underscores, or hyphens).",
    };
  }

  const fullName = cleanText(body?.fullName);
  if (!fullName || fullName.length > 120 || hasControlChars(fullName)) {
    return { error: "Enter a full name of 1 to 120 characters." };
  }

  const dateOfBirth = cleanText(body?.dateOfBirth);
  if (dateOfBirth) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateOfBirth)) {
      return { error: "Enter a valid date of birth (YYYY-MM-DD)." };
    }
    const [year, month, day] = dateOfBirth.split("-").map(Number);
    const parsedDate = new Date(Date.UTC(year, month - 1, day));
    if (
      parsedDate.getUTCFullYear() !== year ||
      parsedDate.getUTCMonth() !== month - 1 ||
      parsedDate.getUTCDate() !== day ||
      parsedDate > new Date()
    ) {
      return { error: "Enter a valid date of birth not in the future." };
    }
  }

  const gender = cleanText(body?.gender);
  if (gender && !["Female", "Male", "Other"].includes(gender)) {
    return { error: "Select a valid gender." };
  }

  const phone = cleanText(body?.phone);
  if (phone.length > 32 || hasControlChars(phone)) {
    return { error: "Phone number must be 32 characters or fewer." };
  }

  const email = cleanText(body?.email);
  if (email) {
    if (email.length > 160 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return { error: "Enter a valid email address." };
    }
  }

  const department = cleanText(body?.department);
  if (department.length > 120 || hasControlChars(department)) {
    return { error: "Department must be 120 characters or fewer." };
  }

  const employeeId = cleanText(body?.employeeId);
  if (employeeId.length > 32 || hasControlChars(employeeId)) {
    return { error: "Employee ID must be 32 characters or fewer." };
  }

  return {
    username,
    fullName,
    dateOfBirth: dateOfBirth || null,
    gender: gender || null,
    phone: phone || null,
    email: email || null,
    department: department || null,
    employeeId: employeeId || null,
  };
}

app.get(
  "/api/auth/session",
  asyncRoute(async (req, res) => {
    if (!req.session.adminId) {
      return res.json({ authenticated: false });
    }
    const { rows } = await pool.query(
      `SELECT ${ADMIN_SELF_PROFILE_COLUMNS}, is_trashed
       FROM admin_accounts WHERE id = $1`,
      [req.session.adminId],
    );
    const account = rows[0];
    if (!account || !account.is_active || account.is_trashed) {
      await new Promise((resolve, reject) =>
        req.session.destroy((error) => (error ? reject(error) : resolve())),
      );
      return res.json({ authenticated: false });
    }
    const { is_trashed: _isTrashed, ...profile } = account;
    return res.json({
      authenticated: true,
      account: profile,
    });
  }),
);

app.get(
  "/api/auth/profile",
  accountFromRequest,
  requireChangedPassword,
  asyncRoute(async (req, res) => {
    const { rows } = await pool.query(
      `SELECT ${ADMIN_SELF_PROFILE_COLUMNS}
       FROM admin_accounts WHERE id = $1`,
      [req.admin.id],
    );
    if (!rows[0]) {
      return res.status(401).json({ error: "Please log in again." });
    }
    return res.json({ account: rows[0] });
  }),
);

app.put(
  "/api/auth/profile",
  accountFromRequest,
  requireChangedPassword,
  asyncRoute(async (req, res) => {
    const parsed = validateSelfProfileUpdate(req.body || {});
    if (parsed.error) {
      return res.status(400).json({ error: parsed.error });
    }

    const client = await pool.connect();
    let transactionStarted = false;
    try {
      await client.query("BEGIN");
      transactionStarted = true;
      const { rows } = await client.query(
        `UPDATE admin_accounts
         SET username = $1,
             full_name = $2,
             date_of_birth = $3,
             gender = $4,
             phone = $5,
             email = $6,
             department = $7,
             employee_id = $8
         WHERE id = $9 AND is_active AND NOT is_trashed
         RETURNING ${ADMIN_SELF_PROFILE_COLUMNS}`,
        [
          parsed.username,
          parsed.fullName,
          parsed.dateOfBirth,
          parsed.gender,
          parsed.phone,
          parsed.email,
          parsed.department,
          parsed.employeeId,
          req.admin.id,
        ],
      );
      if (!rows[0]) {
        await client.query("ROLLBACK");
        transactionStarted = false;
        return res.status(401).json({ error: "Please log in again." });
      }
      await client.query(
        `INSERT INTO admin_audit_log (actor_id, action, target_username)
         VALUES ($1, 'self_profile_updated', $2)`,
        [req.admin.id, rows[0].username],
      );
      await client.query("COMMIT");
      transactionStarted = false;
      return res.json({ account: rows[0] });
    } catch (error) {
      if (transactionStarted) await client.query("ROLLBACK");
      if (error.code === "23505") {
        return res.status(409).json({ error: "That username is already in use." });
      }
      throw error;
    } finally {
      client.release();
    }
  }),
);

function legacyStaffPhotoPath(profilePhoto) {
  if (typeof profilePhoto !== "string") return null;
  const isLegacyUpload = profilePhoto.startsWith("/uploads/");
  const isLegacyStaffDir = profilePhoto.startsWith("/assets/profiles image/staff/");
  if (!isLegacyUpload && !isLegacyStaffDir) return null;
  const filename = path.basename(profilePhoto);
  if (filename !== profilePhoto.slice(profilePhoto.lastIndexOf("/") + 1)) return null;
  return path.join(
    isLegacyUpload ? uploadsDirectory : staffProfileDirectory,
    filename,
  );
}

async function migrateLegacyStaffProfilePhotos() {
  const { rows } = await pool.query(
    `SELECT id, profile_photo
     FROM admin_accounts
     WHERE profile_photo IS NOT NULL AND profile_photo_data IS NULL`,
  );
  for (const row of rows) {
    const filePath = legacyStaffPhotoPath(row.profile_photo);
    if (!filePath) continue;
    try {
      const data = await fs.promises.readFile(filePath);
      const ext = path.extname(filePath).toLowerCase();
      const mime =
        ext === ".png" ? "image/png" : ext === ".webp" ? "image/webp" : "image/jpeg";
      await pool.query(
        `UPDATE admin_accounts
         SET profile_photo_data = $1,
             profile_photo_mime = $2,
             profile_photo = $3
         WHERE id = $4`,
        [data, mime, `/api/staff-profile-photo/${row.id}`, row.id],
      );
    } catch (error) {
      if (error.code !== "ENOENT") {
        console.error("Could not migrate legacy staff profile photo:", error.message);
      }
    }
  }
}

function legacyTaxpayerPhotoInfo(photoPath) {
  if (typeof photoPath !== "string") return null;
  const legacyLocations = [
    {
      prefix: "/assets/profiles image/taxpayers/",
      directory: taxpayerProfileDirectory,
    },
    { prefix: "/uploads/", directory: uploadsDirectory },
  ];
  const location = legacyLocations.find(({ prefix }) =>
    photoPath.startsWith(prefix),
  );
  if (!location) return null;
  const filename = photoPath.slice(location.prefix.length);
  if (
    !filename ||
    filename.includes("/") ||
    filename.includes("\\") ||
    path.basename(filename) !== filename
  ) {
    return null;
  }
  const mime = {
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".png": "image/png",
    ".webp": "image/webp",
  }[path.extname(filename).toLowerCase()];
  return mime ? { filePath: path.join(location.directory, filename), mime } : null;
}

async function migrateLegacyTaxpayerProfilePhotos() {
  const { rows } = await pool.query(
    `SELECT id, photo_path
     FROM taxpayers
     WHERE photo_path IS NOT NULL AND profile_photo_data IS NULL`,
  );
  for (const row of rows) {
    const photo = legacyTaxpayerPhotoInfo(row.photo_path);
    if (!photo) continue;
    try {
      const data = await fs.promises.readFile(photo.filePath);
      await pool.query(
        `UPDATE taxpayers
         SET profile_photo_data = $1, profile_photo_mime = $2
         WHERE id = $3 AND profile_photo_data IS NULL`,
        [data, photo.mime, row.id],
      );
    } catch (error) {
      if (error.code === "ENOENT") {
        console.warn(
          `Legacy taxpayer photo file is missing for taxpayer ${row.id}.`,
        );
        continue;
      }
      throw error;
    }
  }
}

app.get(
  "/api/staff-profile-photo/:id",
  accountFromRequest,
  requireChangedPassword,
  asyncRoute(async (req, res) => {
    const accountId = req.params.id;
    if (!/^\d+$/.test(accountId)) {
      return res.sendStatus(400);
    }
    const { rows } = await pool.query(
      `SELECT profile_photo, profile_photo_data, profile_photo_mime
       FROM admin_accounts
       WHERE id = $1 AND NOT is_trashed`,
      [accountId],
    );
    const row = rows[0];
    if (!row) return res.sendStatus(404);
    res.set("Cache-Control", "no-store");
    if (row.profile_photo_data) {
      return res
        .type(row.profile_photo_mime || "image/jpeg")
        .send(row.profile_photo_data);
    }
    const legacyPath = legacyStaffPhotoPath(row.profile_photo);
    if (legacyPath && fs.existsSync(legacyPath)) {
      return res.sendFile(legacyPath);
    }
    return res.sendStatus(404);
  }),
);

app.post(
  "/api/auth/profile-photo",
  accountFromRequest,
  requireChangedPassword,
  staffProfilePhotoUpload.single("profilePhoto"),
  asyncRoute(async (req, res) => {
    if (!req.file || !req.file.buffer?.length) {
      return res.status(400).json({ error: "Select a profile photo to upload." });
    }

    const profilePhoto = `/api/staff-profile-photo/${req.admin.id}?v=${Date.now()}`;
    const { rows } = await pool.query(
      `UPDATE admin_accounts
       SET profile_photo = $1,
           profile_photo_data = $2,
           profile_photo_mime = $3
       WHERE id = $4
       RETURNING profile_photo`,
      [profilePhoto, req.file.buffer, req.file.mimetype, req.admin.id],
    );

    if (!rows[0]) {
      return res.status(401).json({ error: "Please log in again." });
    }

    const legacyPath = legacyStaffPhotoPath(req.admin.profile_photo);
    if (legacyPath) {
      fs.promises.unlink(legacyPath).catch((error) => {
        if (error.code !== "ENOENT") {
          console.error("Could not remove previous profile photo:", error.message);
        }
      });
    }

    return res.json({ profile_photo: rows[0].profile_photo });
  }),
);

app.post(
  "/api/auth/change-password",
  accountFromRequest,
  asyncRoute(async (req, res) => {
    const body = req.body || {};
    const currentPassword = body.currentPassword;
    const newPassword = body.newPassword;
    if (!req.admin.must_change_password && typeof currentPassword !== "string") {
      return res.status(400).json({ error: "Enter your current password." });
    }
    const currentAccount = await pool.query(
      "SELECT password_hash FROM admin_accounts WHERE id = $1",
      [req.admin.id],
    );
    if (!currentAccount.rows[0]) {
      return res.status(401).json({ error: "Please log in again." });
    }
    if (!req.admin.must_change_password) {
      const currentMatches = await bcrypt.compare(
        currentPassword,
        currentAccount.rows[0].password_hash,
      );
      if (!currentMatches) {
        return res.status(401).json({ error: "Your current password is incorrect." });
      }
    }
    if (!isValidPassword(newPassword)) {
      return res.status(400).json({
        error: "Use a password with at least 12 characters and no more than 72 UTF-8 bytes.",
      });
    }

    const passwordHash = await bcrypt.hash(newPassword, 12);
    const { rows } = await pool.query(
      `UPDATE admin_accounts
       SET password_hash = $1, must_change_password = FALSE
       WHERE id = $2 AND is_active = TRUE
       RETURNING id, username, role`,
      [passwordHash, req.admin.id],
    );
    if (!rows[0]) {
      return res.status(401).json({ error: "Please log in again." });
    }
    try {
      await new Promise((resolve, reject) =>
        req.session.regenerate((error) => (error ? reject(error) : resolve())),
      );
      req.session.adminId = rows[0].id;
    } catch (sessionError) {
      console.error("Session regenerate failed after password change:", sessionError);
    }
    return res.json({
      account: {
        id: rows[0].id,
        username: rows[0].username,
        role: rows[0].role,
      },
    });
  }),
);

app.post(
  "/api/auth/logout",
  asyncRoute(async (req, res) => {
    if (!req.session) return res.json({ success: true });
    await new Promise((resolve, reject) =>
      req.session.destroy((error) => (error ? reject(error) : resolve())),
    );
    res.clearCookie("sawla_admin", {
      httpOnly: true,
      secure: isProduction,
      sameSite: "strict",
    });
    return res.json({ success: true });
  }),
);

app.get("/api/admin/accounts", requireSystemAdministrator, asyncRoute(async (_req, res) => {
  const { rows } = await pool.query(
    `SELECT id, username, role, full_name, date_of_birth, gender, phone, email,
            department, profile_photo, employee_id,
            is_active, is_trashed, trashed_at, created_at, last_login_at
     FROM admin_accounts
     ORDER BY is_trashed ASC, created_at DESC`,
  );
  return res.json({ accounts: rows });
}));

app.get("/api/admin/overview", requireSystemAdministrator, asyncRoute(async (_req, res) => {
  const accountQuery = await pool.query(
    `SELECT
       COUNT(*)::int AS total,
       COUNT(*) FILTER (WHERE is_active AND NOT is_trashed)::int AS active,
       COUNT(*) FILTER (WHERE NOT is_active AND NOT is_trashed)::int AS inactive,
       COUNT(*) FILTER (WHERE is_trashed)::int AS trashed,
       COUNT(*) FILTER (WHERE role = 'system_administrator' AND NOT is_trashed)::int AS system_administrators,
       COUNT(*) FILTER (WHERE role = 'manager' AND NOT is_trashed)::int AS managers,
       COUNT(*) FILTER (WHERE role = 'registrar_officer' AND NOT is_trashed)::int AS registrar_officers,
       COUNT(*) FILTER (WHERE role = 'finance_officer' AND NOT is_trashed)::int AS finance_officers,
       COUNT(*) FILTER (WHERE role = 'tax_assessment_officer' AND NOT is_trashed)::int AS tax_assessment_officers
     FROM admin_accounts`,
  );
  const activityQuery = await pool.query(
    `SELECT DATE(created_at) AS day, COUNT(*)::int AS count
     FROM admin_audit_log
     WHERE created_at >= NOW() - INTERVAL '7 days'
     GROUP BY DATE(created_at)
     ORDER BY day`,
  );
  const health = await pool.query("SELECT NOW() AS server_time");
  return res.json({
    accounts: accountQuery.rows[0],
    activity: activityQuery.rows,
    system: {
      database: "Connected",
      serverTime: health.rows[0].server_time,
      environment: process.env.NODE_ENV || "development",
    },
  });
}));

app.post(
  "/api/admin/accounts",
  requireSystemAdministrator,
  staffProfilePhotoUpload.single("profilePhoto"),
  asyncRoute(async (req, res) => {
    const body = req.body || {};
    const allowedRoles = new Set([
      "manager",
      "registrar_officer",
      "finance_officer",
      "tax_assessment_officer",
    ]);
    const role = allowedRoles.has(body.role) ? body.role : null;
    if (!role) {
      return res.status(400).json({ error: "Select a valid account role." });
    }
    const fullName = String(body.fullName || "").trim();
    const phone = String(body.phone || "").trim();
    const email = String(body.email || "").trim();
    const department = String(body.department || "").trim();
    const gender = String(body.gender || "").trim();
    const dateOfBirth = String(body.dateOfBirth || "").trim();
    if (!fullName || !phone || !department || !gender || !dateOfBirth) {
      return res.status(400).json({
        error: "Full name, date of birth, gender, phone, and department are required.",
      });
    }
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ error: "Enter a valid email address." });
    }
    const initialPassword = String(body.initialPassword || "");
    const initialPasswordConfirm = String(body.initialPasswordConfirm || "");
    if (initialPassword !== initialPasswordConfirm) {
      return res.status(400).json({ error: "Temporary passwords do not match." });
    }
    if (!isValidPassword(initialPassword)) {
      return res.status(400).json({
        error: "Temporary password must contain at least 12 characters.",
      });
    }
    const passwordHash = await bcrypt.hash(initialPassword, 12);
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("SELECT pg_advisory_xact_lock($1)", [
        role === "manager" ? 781301
          : role === "registrar_officer" ? 781302
            : role === "finance_officer" ? 781303 : 781304,
      ]);
      const prefix = {
        manager: "mgr",
        registrar_officer: "rgl",
        finance_officer: "fnc",
        tax_assessment_officer: "tas",
      }[role];
      const countResult = await client.query(
        "SELECT COUNT(*)::int AS count FROM admin_accounts WHERE role = $1",
        [role],
      );
      const sequence = countResult.rows[0].count + 1;
      const username = `${prefix}${sequence}`;
      const employeeId = `GSZ-${prefix.toUpperCase()}-${String(sequence).padStart(4, "0")}`;
      const { rows } = await client.query(
        `INSERT INTO admin_accounts (
           username, password_hash, role, full_name, date_of_birth, gender,
           phone, email, department, profile_photo_data, profile_photo_mime,
           employee_id, must_change_password
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, NULLIF($8, ''), $9, $10, $11, $12, TRUE)
         RETURNING id, username, role, full_name, employee_id, profile_photo,
                   is_active, is_trashed, created_at, last_login_at`,
        [
          username,
          passwordHash,
          role,
          fullName,
          dateOfBirth,
          gender,
          phone,
          email,
          department,
          req.file ? req.file.buffer : null,
          req.file ? req.file.mimetype : null,
          employeeId,
        ],
      );
      if (req.file) {
        const photoUrl = `/api/staff-profile-photo/${rows[0].id}?v=${Date.now()}`;
        await client.query(
          "UPDATE admin_accounts SET profile_photo = $1 WHERE id = $2",
          [photoUrl, rows[0].id],
        );
        rows[0].profile_photo = photoUrl;
      }
      await client.query(
        `INSERT INTO admin_audit_log (actor_id, action, target_username)
         VALUES ($1, 'account_created', $2)`,
        [req.admin.id, username],
      );
      await client.query("COMMIT");
      return res.status(201).json({
        account: rows[0],
        temporaryPassword: initialPassword,
      });
    } catch (error) {
      await client.query("ROLLBACK");
      if (error.code === "23505") {
        return res.status(409).json({ error: "That username already exists." });
      }
      throw error;
    } finally {
      client.release();
    }
  }),
);

app.patch(
  "/api/admin/accounts/:id/status",
  requireSystemAdministrator,
  asyncRoute(async (req, res) => {
    const accountId = req.params.id;
    const active = (req.body || {}).active;
    if (!/^\d+$/.test(accountId) || typeof active !== "boolean") {
      return res.status(400).json({ error: "Invalid account status request." });
    }
    if (!active && String(req.admin.id) === accountId) {
      return res.status(400).json({ error: "You cannot deactivate your own account." });
    }

    const client = await pool.connect();
    let transactionStarted = false;
    try {
      await client.query("BEGIN");
      transactionStarted = true;
      await client.query("SELECT pg_advisory_xact_lock(781205)");
      const { rows } = await client.query(
        "SELECT id, username, is_active FROM admin_accounts WHERE id = $1 FOR UPDATE",
        [accountId],
      );
      const target = rows[0];
      if (!target) {
        await client.query("ROLLBACK");
        return res.status(404).json({ error: "Account not found." });
      }
      if (target.is_active === active) {
        await client.query("COMMIT");
        return res.json({ success: true });
      }
      if (!active && target.is_active) {
        const { rows: activeRows } = await client.query(
          "SELECT COUNT(*)::int AS count FROM admin_accounts WHERE is_active = TRUE",
        );
        if (activeRows[0].count <= 1) {
          await client.query("ROLLBACK");
          return res.status(400).json({
            error: "The last active administrator cannot be deactivated.",
          });
        }
      }
      await client.query(
        "UPDATE admin_accounts SET is_active = $1 WHERE id = $2",
        [active, accountId],
      );
      await client.query(
        `INSERT INTO admin_audit_log (actor_id, action, target_username)
         VALUES ($1, $2, $3)`,
        [req.admin.id, active ? "account_activated" : "account_deactivated", target.username],
      );
      await client.query("COMMIT");
      return res.json({ success: true });
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }),
);

app.patch(
  "/api/admin/accounts/:id/role",
  requireSystemAdministrator,
  asyncRoute(async (req, res) => {
    const accountId = req.params.id;
    const role = (req.body || {}).role;
    const allowedRoles = new Set([
      "system_administrator",
      "manager",
      "registrar_officer",
      "finance_officer",
      "tax_assessment_officer",
    ]);
    if (!/^\d+$/.test(accountId) || !allowedRoles.has(role)) {
      return res.status(400).json({ error: "Invalid role update." });
    }
    if (String(req.admin.id) === accountId) {
      return res.status(400).json({ error: "You cannot change your own role." });
    }
    const { rows } = await pool.query(
      `UPDATE admin_accounts SET role = $1
       WHERE id = $2 AND NOT is_trashed
       RETURNING id, username`,
      [role, accountId],
    );
    if (!rows[0]) {
      return res.status(404).json({ error: "Active account not found." });
    }
    await pool.query(
      `INSERT INTO admin_audit_log (actor_id, action, target_username)
       VALUES ($1, 'role_changed', $2)`,
      [req.admin.id, rows[0].username],
    );
    return res.json({ success: true });
  }),
);

app.post(
  "/api/admin/accounts/:id/trash",
  requireSystemAdministrator,
  asyncRoute(async (req, res) => {
    const accountId = req.params.id;
    if (!/^\d+$/.test(accountId)) {
      return res.status(400).json({ error: "Invalid account." });
    }
    if (String(req.admin.id) === accountId) {
      return res.status(400).json({ error: "You cannot move your own account to trash." });
    }
    const { rows } = await pool.query(
      `UPDATE admin_accounts
       SET is_trashed = TRUE, trashed_at = NOW(), is_active = FALSE
       WHERE id = $1 AND NOT is_trashed
       RETURNING username`,
      [accountId],
    );
    if (!rows[0]) {
      return res.status(404).json({ error: "Account not found or already in trash." });
    }
    await pool.query(
      `INSERT INTO admin_audit_log (actor_id, action, target_username)
       VALUES ($1, 'account_moved_to_trash', $2)`,
      [req.admin.id, rows[0].username],
    );
    return res.json({ success: true });
  }),
);

app.post(
  "/api/admin/accounts/:id/restore",
  requireSystemAdministrator,
  asyncRoute(async (req, res) => {
    const accountId = req.params.id;
    if (!/^\d+$/.test(accountId)) {
      return res.status(400).json({ error: "Invalid account." });
    }
    const { rows } = await pool.query(
      `UPDATE admin_accounts
       SET is_trashed = FALSE, trashed_at = NULL, is_active = TRUE
       WHERE id = $1 AND is_trashed
       RETURNING username`,
      [accountId],
    );
    if (!rows[0]) {
      return res.status(404).json({ error: "Account not found in trash." });
    }
    await pool.query(
      `INSERT INTO admin_audit_log (actor_id, action, target_username)
       VALUES ($1, 'account_restored', $2)`,
      [req.admin.id, rows[0].username],
    );
    return res.json({ success: true });
  }),
);

app.delete(
  "/api/admin/accounts/:id",
  requireSystemAdministrator,
  asyncRoute(async (req, res) => {
    const accountId = req.params.id;
    if (!/^\d+$/.test(accountId)) {
      return res.status(400).json({ error: "Invalid account." });
    }
    if (String(req.admin.id) === accountId) {
      return res.status(400).json({ error: "You cannot permanently delete your own account." });
    }
    const { rows } = await pool.query(
      "SELECT username, profile_photo, is_trashed FROM admin_accounts WHERE id = $1",
      [accountId],
    );
    if (!rows[0]) {
      return res.status(404).json({ error: "Account not found." });
    }
    if (!rows[0].is_trashed) {
      return res.status(400).json({ error: "Move the account to trash before permanent deletion." });
    }
    await pool.query(
      `INSERT INTO admin_audit_log (actor_id, action, target_username)
       VALUES ($1, 'account_permanently_deleted', $2)`,
      [req.admin.id, rows[0].username],
    );
    await pool.query("DELETE FROM admin_accounts WHERE id = $1", [accountId]);
    const legacyPath = legacyStaffPhotoPath(rows[0].profile_photo);
    if (legacyPath) {
      fs.unlink(legacyPath, () => {});
    }
    return res.json({ success: true });
  }),
);

app.post(
  "/api/admin/accounts/:id/reset-password",
  requireSystemAdministrator,
  asyncRoute(async (req, res) => {
    const accountId = req.params.id;
    if (!/^\d+$/.test(accountId)) {
      return res.status(400).json({ error: "Invalid account." });
    }
    if (String(req.admin.id) === accountId) {
      return res.status(400).json({ error: "You cannot reset your own password here." });
    }
    const body = req.body || {};
    const newPassword = String(body.newPassword || "");
    const confirmPassword = String(body.confirmPassword || "");
    if (newPassword !== confirmPassword) {
      return res.status(400).json({ error: "Passwords do not match." });
    }
    if (!isValidPassword(newPassword)) {
      return res.status(400).json({
        error: "Password must contain at least 12 characters.",
      });
    }
    const passwordHash = await bcrypt.hash(newPassword, 12);
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const { rows } = await client.query(
        "SELECT username FROM admin_accounts WHERE id = $1 FOR UPDATE",
        [accountId],
      );
      if (!rows[0]) {
        await client.query("ROLLBACK");
        return res.status(404).json({ error: "Account not found." });
      }
      await client.query(
        `UPDATE admin_accounts
         SET password_hash = $1, must_change_password = TRUE
         WHERE id = $2`,
        [passwordHash, accountId],
      );
      await client.query(
        `INSERT INTO admin_audit_log (actor_id, action, target_username)
         VALUES ($1, 'password_reset', $2)`,
        [req.admin.id, rows[0].username],
      );
      await client.query("COMMIT");
      return res.json({ success: true });
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }),
);

app.get(
  "/api/role/dashboard",
  requireAdmin,
  asyncRoute(async (req, res) => {
    const role = req.admin.role;
    if (role === "system_administrator") {
      return res.json({ role, dashboard: "system_administrator" });
    }
    if (role === "manager") {
      const staff = await pool.query(
        `SELECT role, COUNT(*)::int AS count
         FROM admin_accounts
         WHERE NOT is_trashed
         GROUP BY role ORDER BY role`,
      );
      const collections = await pool.query(
        `SELECT COALESCE(SUM(amount), 0)::float AS total,
                COUNT(*)::int AS payments,
                COUNT(DISTINCT taxpayer_id)::int AS taxpayers
         FROM tax_collections
         WHERE collected_at >= CURRENT_DATE`,
      );
      const setting = await pool.query(
        "SELECT value FROM system_settings WHERE key = 'tax_collection_enabled'",
      );
      const periodSetting = await pool.query(
        "SELECT value FROM system_settings WHERE key = 'tax_billing_period'",
      );
      const attendance = await pool.query(
        `SELECT session_id,
                COUNT(*) FILTER (WHERE status = 'present')::int AS present,
                COUNT(*) FILTER (WHERE status = 'absent')::int AS absent,
                COUNT(*) FILTER (WHERE status = 'pending')::int AS pending
         FROM attendance_records
         GROUP BY session_id
         ORDER BY session_id DESC LIMIT 1`,
      );
      return res.json({
        role,
        dashboard: "manager",
        staffByRole: staff.rows,
        collectionsToday: collections.rows[0],
        taxCollectionEnabled: setting.rows[0]?.value === "true",
        taxBillingPeriod: periodSetting.rows[0]?.value || "annual",
        latestAttendance: attendance.rows[0] || { present: 0, absent: 0, pending: 0 },
      });
    }
    if (role === "finance_officer") {
      const summary = await pool.query(
        `SELECT COALESCE(SUM(amount), 0)::float AS total,
                COUNT(*)::int AS payments
         FROM tax_collections`,
      );
      const categories = await pool.query(
        `SELECT tax_category, COALESCE(SUM(amount), 0)::float AS total
         FROM tax_collections GROUP BY tax_category ORDER BY total DESC`,
      );
      const taxpayers = await pool.query(
        `SELECT t.id, t.organization_name, t.tin_number, t.tax_category,
                COALESCE(SUM(c.amount), 0)::float AS paid
         FROM taxpayers t
         LEFT JOIN tax_collections c ON c.taxpayer_id = t.id
         WHERE t.status = 'active'
         GROUP BY t.id
         ORDER BY t.organization_name`,
      );
      return res.json({
        role,
        dashboard: "finance",
        summary: summary.rows[0],
        categories: categories.rows,
        taxpayers: taxpayers.rows,
      });
    }
    if (role === "tax_assessment_officer") {
      const summary = await pool.query(
        `SELECT COUNT(*)::int AS total,
                COUNT(*) FILTER (WHERE status = 'active')::int AS active,
                COUNT(*) FILTER (WHERE status = 'inactive')::int AS inactive
         FROM taxpayers`,
      );
      return res.json({
        role,
        dashboard: "tax_assessment",
        summary: summary.rows[0],
      });
    }
    const summary = await pool.query(
      `SELECT COUNT(*)::int AS total,
              COUNT(*) FILTER (WHERE status = 'active')::int AS active,
              COUNT(*) FILTER (WHERE status = 'inactive')::int AS inactive
       FROM taxpayers`,
    );
    return res.json({
      role,
      dashboard: "registrar",
      summary: summary.rows[0],
      taxCategories: [
        "Business Income Tax",
        "Employment Income Tax",
        "Rental Income Tax",
        "Property Tax",
        "Urban Land Use Tax",
        "Value Added Tax (VAT)",
        "Turnover Tax",
        "Advertisement Tax",
        "Market Tax",
        "Vehicle-Related Fees",
        "Penalties and Fines",
        "Municipal Service Charges",
      ],
    });
  }),
);

app.post(
  "/api/manager/tax-collection-config",
  requireRoles(["manager"]),
  asyncRoute(async (req, res) => {
    let configuration;
    try {
      configuration = validateCollectionConfiguration(req.body || {});
    } catch (error) {
      if (error instanceof TypeError) {
        return res.status(400).json({ error: error.message });
      }
      throw error;
    }

    const client = await pool.connect();
    let transactionStarted = false;
    let assessmentsCreated = 0;
    try {
      await client.query("BEGIN");
      transactionStarted = true;
      const settings = [
        ["tax_billing_period", configuration.period],
        ["tax_collection_start_date", configuration.startDate],
        ["tax_collection_end_date", configuration.endDate],
        ["tax_penalty_grace_days", configuration.graceDays],
        [
          "tax_penalty_daily_rate_percent",
          configuration.dailyPenaltyRatePercent,
        ],
        ["tax_penalty_cap_amount", configuration.penaltyCapAmount],
        ["tax_collection_enabled", true],
      ];
      for (const [key, value] of settings) {
        await client.query(
          `INSERT INTO system_settings (key, value, updated_at)
           VALUES ($1, $2, NOW())
           ON CONFLICT (key)
           DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
          [key, String(value)],
        );
      }
      assessmentsCreated = await refreshTaxAssessmentsForCollection(
        client,
        configuration,
        req.admin.id,
      );
      await client.query(
        `INSERT INTO admin_audit_log (actor_id, action, target_username)
         VALUES ($1, 'tax_collection_configured', 'tax_collection_system')`,
        [req.admin.id],
      );
      await client.query("COMMIT");
      transactionStarted = false;
    } catch (error) {
      if (transactionStarted) await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }

    const runtime = await getTaxCollectionRuntime(pool);
    return res.json({
      ...runtime,
      annualTaxRateBands: ANNUAL_TAX_RATE_BANDS,
      assessmentsCreated,
    });
  }),
);

app.get(
  "/api/manager/tax-collection-config",
  requireRoles(["manager"]),
  asyncRoute(async (_req, res) => {
    const runtime = await getTaxCollectionRuntime(pool);
    return res.json({
      ...runtime,
      annualTaxRateBands: ANNUAL_TAX_RATE_BANDS,
    });
  }),
);

app.post(
  "/api/manager/tax-collection",
  requireRoles(["manager"]),
  asyncRoute(async (req, res) => {
    const enabled = (req.body || {}).enabled;
    if (typeof enabled !== "boolean") {
      return res.status(400).json({ error: "Enabled must be true or false." });
    }
    if (enabled) {
      const runtime = await getTaxCollectionRuntime(pool);
      if (!runtime.configuration) {
        return res.status(409).json({
          error: "Configure the collection dates and penalty settings before enabling collection.",
        });
      }
    }
    await pool.query(
      `INSERT INTO system_settings (key, value, updated_at)
       VALUES ('tax_collection_enabled', $1, NOW())
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
      [String(enabled)],
    );
    await pool.query(
      `INSERT INTO admin_audit_log (actor_id, action, target_username)
       VALUES ($1, $2, 'tax_collection_system')`,
      [req.admin.id, enabled ? "tax_collection_enabled" : "tax_collection_disabled"],
    );
    return res.json({ enabled });
  }),
);

app.post(
  "/api/manager/tax-billing-period",
  requireRoles(["manager"]),
  asyncRoute(async (req, res) => {
    const period = String((req.body || {}).period || "");
    if (!["annual", "half_year", "quarter_year"].includes(period)) {
      return res.status(400).json({
        error: "Select annual, half-year, or quarter-year billing.",
      });
    }
    await pool.query(
      `INSERT INTO system_settings (key, value, updated_at)
       VALUES ('tax_billing_period', $1, NOW())
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
      [period],
    );
    await pool.query(
      `INSERT INTO admin_audit_log (actor_id, action, target_username)
       VALUES ($1, 'tax_billing_period_changed', $2)`,
      [req.admin.id, period],
    );
    return res.json({ period });
  }),
);

app.get(
  "/api/organization-contact",
  asyncRoute(async (_req, res) => {
    const settingKeys = {
      email: "organization_contact_email",
      whatsapp: "organization_contact_whatsapp",
      officePhone: "organization_contact_office_phone",
      facebook: "organization_social_facebook",
      instagram: "organization_social_instagram",
      x: "organization_social_x",
      youtube: "organization_social_youtube",
      telegram: "organization_social_telegram",
      tiktok: "organization_social_tiktok",
    };
    const { rows } = await pool.query(
      "SELECT key, value FROM system_settings WHERE key = ANY($1::text[])",
      [Object.values(settingKeys)],
    );
    const settings = new Map(rows.map(({ key, value }) => [key, value]));
    return res.json({
      email: settings.get(settingKeys.email) || "",
      whatsapp: settings.get(settingKeys.whatsapp) || "",
      officePhone: settings.get(settingKeys.officePhone) || "",
      facebook: settings.get(settingKeys.facebook) || "",
      instagram: settings.get(settingKeys.instagram) || "",
      x: settings.get(settingKeys.x) || "",
      youtube: settings.get(settingKeys.youtube) || "",
      telegram: settings.get(settingKeys.telegram) || "",
      tiktok: settings.get(settingKeys.tiktok) || "",
    });
  }),
);

app.get(
  "/api/public/manager-profile",
  asyncRoute(async (_req, res) => {
    const { rows } = await pool.query(
      `SELECT profile_photo, (profile_photo_data IS NOT NULL) AS has_photo_data
       FROM admin_accounts
       WHERE role = 'manager' AND is_active AND NOT is_trashed
       ORDER BY last_login_at DESC NULLS LAST, created_at ASC, id ASC
       LIMIT 1`,
    );
    const hasPhoto = Boolean(rows[0]?.has_photo_data || rows[0]?.profile_photo);
    return res.json({
      profile_photo: hasPhoto
        ? "/api/public/manager-profile/photo"
        : null,
    });
  }),
);

app.get(
  "/api/public/manager-profile/photo",
  asyncRoute(async (_req, res) => {
    const { rows } = await pool.query(
      `SELECT profile_photo, profile_photo_data, profile_photo_mime
       FROM admin_accounts
       WHERE role = 'manager' AND is_active AND NOT is_trashed
       ORDER BY last_login_at DESC NULLS LAST, created_at ASC, id ASC
       LIMIT 1`,
    );
    const row = rows[0];
    if (!row) return res.sendStatus(404);
    res.set("Cache-Control", "no-store");
    if (row.profile_photo_data) {
      return res
        .type(row.profile_photo_mime || "image/jpeg")
        .send(row.profile_photo_data);
    }
    const legacyPath = legacyStaffPhotoPath(row.profile_photo);
    if (legacyPath && fs.existsSync(legacyPath)) {
      return res.sendFile(legacyPath);
    }
    return res.sendStatus(404);
  }),
);

app.post(
  "/api/manager/organization-contact",
  requireRoles(["manager"]),
  asyncRoute(async (req, res) => {
    const submitted = req.body || {};
    const fields = [
      { key: "email", label: "Email", settingKey: "organization_contact_email", maxLength: 254 },
      { key: "whatsapp", label: "WhatsApp number", settingKey: "organization_contact_whatsapp", maxLength: 32 },
      { key: "officePhone", label: "Office phone number", settingKey: "organization_contact_office_phone", maxLength: 32 },
      { key: "facebook", label: "Facebook URL", settingKey: "organization_social_facebook", maxLength: 500 },
      { key: "instagram", label: "Instagram URL", settingKey: "organization_social_instagram", maxLength: 500 },
      { key: "x", label: "X URL", settingKey: "organization_social_x", maxLength: 500 },
      { key: "youtube", label: "YouTube URL", settingKey: "organization_social_youtube", maxLength: 500 },
      { key: "telegram", label: "Telegram URL", settingKey: "organization_social_telegram", maxLength: 500 },
      { key: "tiktok", label: "TikTok URL", settingKey: "organization_social_tiktok", maxLength: 500 },
    ];
    const contact = {};
    for (const field of fields) {
      if (typeof submitted[field.key] !== "string") {
        return res.status(400).json({ error: "Contact fields must be text." });
      }
      const value = submitted[field.key].trim();
      if (value.length > field.maxLength) {
        return res.status(400).json({
          error: `${field.label} must be at most ${field.maxLength} characters.`,
        });
      }
      if (/[\u0000-\u001f\u007f]/.test(value)) {
        return res.status(400).json({
          error: "Contact fields must not contain line breaks or control characters.",
        });
      }
      contact[field.key] = value;
    }

    if (contact.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact.email)) {
      return res.status(400).json({
        error: "Enter a valid email address.",
      });
    }
    for (const key of ["facebook", "instagram", "x", "youtube", "telegram", "tiktok"]) {
      if (!contact[key]) continue;
      try {
        const url = new URL(contact[key]);
        if (!["http:", "https:"].includes(url.protocol)) throw new Error();
      } catch {
        return res.status(400).json({
          error: `${fields.find((field) => field.key === key).label} must be a valid HTTP or HTTPS URL.`,
        });
      }
    }

    await pool.query(
      `INSERT INTO system_settings (key, value, updated_at)
       VALUES ($1, $2, NOW()), ($3, $4, NOW()), ($5, $6, NOW()),
              ($7, $8, NOW()), ($9, $10, NOW()), ($11, $12, NOW()),
              ($13, $14, NOW()), ($15, $16, NOW()), ($17, $18, NOW())
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
      fields.flatMap((field) => [field.settingKey, contact[field.key]]),
    );
    await pool.query(
      `INSERT INTO admin_audit_log (actor_id, action, target_username)
       VALUES ($1, 'organization_contact_updated', 'organization_contact_information')`,
      [req.admin.id],
    );
    return res.json(contact);
  }),
);

app.post(
  "/api/manager/attendance/start",
  requireRoles(["manager"]),
  asyncRoute(async (req, res) => {
    const period = (req.body || {}).period;
    if (!["morning", "afternoon"].includes(period)) {
      return res.status(400).json({ error: "Select morning or afternoon attendance." });
    }
    await pool.query(
      `UPDATE attendance_sessions SET status = 'closed'
       WHERE status = 'open' AND expires_at <= NOW()`,
    );
    const existing = await pool.query(
      `SELECT id FROM attendance_sessions
       WHERE period = $1 AND status = 'open'
         AND DATE(started_at) = CURRENT_DATE`,
      [period],
    );
    if (existing.rows[0]) {
      return res.status(409).json({ error: "An attendance session is already open for this period." });
    }
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const sessionResult = await client.query(
        `INSERT INTO attendance_sessions (period, started_by, expires_at)
         VALUES ($1, $2, NOW() + INTERVAL '10 minutes')
         RETURNING id, period, started_at, expires_at`,
        [period, req.admin.id],
      );
      const session = sessionResult.rows[0];
      const officers = await client.query(
        `SELECT id FROM admin_accounts
         WHERE role IN ('registrar_officer', 'finance_officer')
           AND is_active = TRUE AND NOT is_trashed`,
      );
      for (const officer of officers.rows) {
        await client.query(
          `INSERT INTO attendance_records (session_id, officer_id)
           VALUES ($1, $2)
           ON CONFLICT (session_id, officer_id) DO NOTHING`,
          [session.id, officer.id],
        );
      }
      await client.query(
        `INSERT INTO admin_audit_log (actor_id, action, target_username)
         VALUES ($1, 'attendance_started', $2)`,
        [req.admin.id, `${period} attendance`],
      );
      await client.query("COMMIT");
      return res.status(201).json({ session, officerCount: officers.rows.length });
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }),
);

app.get(
  "/api/attendance/active",
  requireRoles(["manager", "registrar_officer", "finance_officer"]),
  asyncRoute(async (req, res) => {
    await pool.query(
      `UPDATE attendance_records r
       SET status = 'absent'
       FROM attendance_sessions s
       WHERE r.session_id = s.id
         AND s.status = 'open'
         AND s.expires_at <= NOW()
         AND r.status = 'pending'`,
    );
    await pool.query(
      `UPDATE attendance_sessions
       SET status = 'closed'
       WHERE status = 'open' AND expires_at <= NOW()`,
    );
    const sessionResult = await pool.query(
      `SELECT id, period, started_at, expires_at, status
       FROM attendance_sessions
       WHERE status = 'open'
       ORDER BY started_at DESC LIMIT 1`,
    );
    const session = sessionResult.rows[0];
    if (!session) return res.json({ session: null });
    if (req.admin.role === "manager") {
      const records = await pool.query(
        `SELECT r.status, r.responded_at, a.full_name, a.username, a.role
         FROM attendance_records r
         JOIN admin_accounts a ON a.id = r.officer_id
         WHERE r.session_id = $1
         ORDER BY a.full_name`,
        [session.id],
      );
      return res.json({ session, records: records.rows });
    }
    const record = await pool.query(
      `SELECT status, responded_at
       FROM attendance_records
       WHERE session_id = $1 AND officer_id = $2`,
      [session.id, req.admin.id],
    );
    return res.json({
      session,
      record: record.rows[0] || { status: "absent", responded_at: null },
    });
  }),
);

app.post(
  "/api/attendance/present",
  requireRoles(["registrar_officer", "finance_officer"]),
  asyncRoute(async (req, res) => {
    const sessionResult = await pool.query(
      `SELECT id, expires_at, status
       FROM attendance_sessions
       WHERE status = 'open' ORDER BY started_at DESC LIMIT 1`,
    );
    const session = sessionResult.rows[0];
    if (!session) return res.status(404).json({ error: "No attendance request is active." });
    if (new Date(session.expires_at).getTime() <= Date.now()) {
      await pool.query(
        `UPDATE attendance_records SET status = 'absent'
         WHERE session_id = $1 AND officer_id = $2 AND status = 'pending'`,
        [session.id, req.admin.id],
      );
      return res.status(410).json({ error: "The 10-minute attendance window has ended." });
    }
    await pool.query(
      `UPDATE attendance_records
       SET status = 'present', responded_at = NOW()
       WHERE session_id = $1 AND officer_id = $2`,
      [session.id, req.admin.id],
    );
    await pool.query(
      `INSERT INTO admin_audit_log (actor_id, action, target_username)
       VALUES ($1, 'attendance_present', $2)`,
      [req.admin.id, 'morning/afternoon attendance'],
    );
    return res.json({ status: "present" });
  }),
);

app.get(
  "/api/tax-estimator/options",
  asyncRoute(async (_req, res) => {
    const categories = await pool.query(
      "SELECT id, name FROM tax_categories WHERE is_active ORDER BY sort_order",
    );
    return res.json({ taxCategories: categories.rows });
  }),
);

app.post(
  "/api/tax-estimator/calculate",
  asyncRoute(async (req, res) => {
    const body = req.body || {};
    const taxCategoryId = String(body.taxCategoryId || "");
    const dailyIncome = Number(body.dailyIncome);
    const period = String(body.period || "");
    if (!/^[1-9]\d*$/.test(taxCategoryId)) {
      return res.status(400).json({ error: "Select a valid tax category." });
    }
    if (!Number.isFinite(dailyIncome) || dailyIncome < 0) {
      return res.status(400).json({ error: "Enter a valid non-negative daily income." });
    }
    if (dailyIncome > MAX_DAILY_INCOME) {
      return res.status(400).json({
        error: `Daily income must not exceed ${MAX_DAILY_INCOME} ETB.`,
      });
    }
    if (!Object.prototype.hasOwnProperty.call(WORKING_DAYS, period)) {
      return res.status(400).json({ error: "Select a valid assessment period." });
    }
    const categoryResult = await pool.query(
      `SELECT name, CURRENT_DATE::text AS assessment_date
       FROM tax_categories WHERE id = $1 AND is_active`,
      [taxCategoryId],
    );
    const category = categoryResult.rows[0];
    if (!category) {
      return res.status(404).json({ error: "Select an active tax category." });
    }
    const calculation = calculateAnnualizedTaxAssessment({
      dailyIncome,
      period,
    });
    return res.json({
      taxCategory: category.name,
      assessmentDate: category.assessment_date,
      calculation,
    });
  }),
);

app.get(
  "/api/taxpayer-registration/options",
  requireRoles(["registrar_officer"]),
  asyncRoute(async (_req, res) => {
    const [kebeles, businessAreas, businessConditions, taxCategories, businessTypes] =
      await Promise.all([
        pool.query("SELECT id, name FROM tax_kebeles WHERE is_active ORDER BY sort_order"),
        pool.query(
          `SELECT id, kebele_id, name FROM business_areas
           WHERE is_active ORDER BY name`,
        ),
        pool.query(
          "SELECT id, name FROM business_conditions WHERE is_active ORDER BY sort_order",
        ),
        pool.query(
          "SELECT id, name FROM tax_categories WHERE is_active ORDER BY sort_order",
        ),
        pool.query(
          `SELECT id, tax_category_id, name FROM business_types
           WHERE is_active ORDER BY name`,
        ),
      ]);
    return res.json({
      kebeles: kebeles.rows,
      businessAreas: businessAreas.rows,
      businessConditions: businessConditions.rows,
      taxCategories: taxCategories.rows,
      businessTypes: businessTypes.rows,
    });
  }),
);

app.get(
  "/api/tax-assessment/taxpayers/:tin",
  requireRoles(["tax_assessment_officer"]),
  asyncRoute(async (req, res) => {
    const tin = String(req.params.tin || "").trim();
    if (!tin || tin.length > 32) {
      return res.status(400).json({ error: "Enter a valid TIN." });
    }
    const taxpayerResult = await pool.query(
      `SELECT taxpayer.id, taxpayer.organization_name, taxpayer.owner_name,
              taxpayer.tin_number, taxpayer.fayda_number, taxpayer.kebele,
              taxpayer.phone, taxpayer.tax_category, taxpayer.address,
              taxpayer.photo_path, taxpayer.tin_document_path,
              taxpayer.fayda_document_path, taxpayer.kebele_document_path,
              taxpayer.organization_document_path, taxpayer.status,
              taxpayer.license_number, taxpayer.daily_income,
              taxpayer.assessment_rule_version, taxpayer.assessment_effective_date,
              taxpayer.daily_income_rule_document,
              taxpayer.daily_income_official_reference,
              taxpayer.daily_income_assigned_at,
              taxpayer.created_at, kebele.name AS kebele_name,
              area.name AS business_area_name,
              condition.name AS business_condition_name,
              category.name AS tax_category_name,
              business_type.name AS business_type_name,
              standard.effective_from AS income_rule_effective_from,
              standard.effective_to AS income_rule_effective_to
       FROM taxpayers taxpayer
       LEFT JOIN tax_kebeles kebele ON kebele.id = taxpayer.kebele_id
       LEFT JOIN business_areas area ON area.id = taxpayer.business_area_id
       LEFT JOIN business_conditions condition
         ON condition.id = taxpayer.business_condition_id
       LEFT JOIN tax_categories category ON category.id = taxpayer.tax_category_id
       LEFT JOIN business_types business_type ON business_type.id = taxpayer.business_type_id
       LEFT JOIN daily_income_assessment_standards standard
         ON standard.id = taxpayer.assessment_standard_id
       WHERE taxpayer.tin_number = $1`,
      [tin],
    );
    const taxpayer = taxpayerResult.rows[0];
    if (!taxpayer) return res.status(404).json({ error: "No taxpayer found for that TIN." });

    const [assessments, payments, pendingReassignmentResult] = await Promise.all([
      pool.query(
        `SELECT assessment.id, assessment.assessment_period,
                assessment.daily_income, assessment.gross_income,
                assessment.total_tax_payable, assessment.assessment_status,
                assessment.assessment_effective_date, assessment.created_at,
                assessment.calculation_snapshot,
                COALESCE(paid.amount_paid, 0)::numeric(14,2) AS amount_paid
         FROM tax_assessments assessment
         LEFT JOIN LATERAL (
           SELECT SUM(amount) AS amount_paid FROM tax_collections
           WHERE assessment_id = assessment.id
         ) paid ON TRUE
         WHERE assessment.taxpayer_id = $1
         ORDER BY assessment.created_at DESC`,
        [taxpayer.id],
      ),
      pool.query(
        `SELECT id, assessment_id, tax_category, amount, payment_method, collected_at
         FROM tax_collections WHERE taxpayer_id = $1
         ORDER BY collected_at DESC`,
        [taxpayer.id],
      ),
      pool.query(
        `SELECT id, requested_by, created_at, previous_daily_income
         FROM taxpayer_income_reassignment_requests
         WHERE taxpayer_id = $1 AND status = 'pending'
         ORDER BY created_at DESC LIMIT 1`,
        [taxpayer.id],
      ),
    ]);
    const latestAssessment = assessments.rows[0] || null;
    const runtime = await getTaxCollectionRuntime(pool);
    const balanceState = latestAssessment
      ? await getAssessmentBalance(pool, latestAssessment, runtime)
      : null;
    const totalTaxPayable = Number(latestAssessment?.total_tax_payable || 0);
    return res.json({
      taxpayer,
      assessments: assessments.rows.map((item, index) =>
        index === 0 && balanceState && item.total_tax_payable !== null
          ? {
              ...item,
              total_tax_payable:
                Number(item.total_tax_payable) + balanceState.penaltyAmount,
              amount_paid: balanceState.amountPaid,
            }
          : item,
      ),
      payments: payments.rows,
      pendingReassignment: pendingReassignmentResult.rows[0] || null,
      currentAssessment: latestAssessment,
      currentAmountPaid: balanceState?.amountPaid || 0,
      currentLatePenalty: balanceState?.penaltyAmount || 0,
      currentBalance: latestAssessment?.total_tax_payable === null
        ? null
        : balanceState?.outstandingBalance ?? totalTaxPayable,
    });
  }),
);

app.get(
  "/api/tax-assessment/reassignment-requests",
  requireRoles(["tax_assessment_officer"]),
  asyncRoute(async (_req, res) => {
    const result = await pool.query(
      `SELECT reassignment.id, reassignment.created_at,
              reassignment.previous_daily_income,
              reassignment.previous_classification,
              reassignment.new_classification,
              taxpayer.id AS taxpayer_id, taxpayer.organization_name,
              taxpayer.owner_name, taxpayer.tin_number, taxpayer.status,
              taxpayer.daily_income,
              kebele.name AS kebele_name, area.name AS business_area_name,
              condition.name AS business_condition_name,
              category.name AS tax_category_name,
              business_type.name AS business_type_name,
              requester.username AS requested_by_username
       FROM taxpayer_income_reassignment_requests reassignment
       JOIN taxpayers taxpayer ON taxpayer.id = reassignment.taxpayer_id
       LEFT JOIN tax_kebeles kebele ON kebele.id = taxpayer.kebele_id
       LEFT JOIN business_areas area ON area.id = taxpayer.business_area_id
       LEFT JOIN business_conditions condition
         ON condition.id = taxpayer.business_condition_id
       LEFT JOIN tax_categories category ON category.id = taxpayer.tax_category_id
       LEFT JOIN business_types business_type
         ON business_type.id = taxpayer.business_type_id
       JOIN admin_accounts requester ON requester.id = reassignment.requested_by
       WHERE reassignment.status = 'pending'
       ORDER BY reassignment.created_at, reassignment.id`,
    );
    return res.json({ requests: result.rows });
  }),
);

app.post(
  "/api/tax-assessment/taxpayers/:tin/daily-income",
  requireRoles(["tax_assessment_officer"]),
  asyncRoute(async (req, res) => {
    const tin = String(req.params.tin || "").trim();
    const dailyIncomeText = String((req.body || {}).dailyIncome || "").trim();
    const ruleDocument = String((req.body || {}).ruleDocument || "").trim();
    const officialReference = String((req.body || {}).officialReference || "").trim();
    if (!tin || tin.length > 32) {
      return res.status(400).json({ error: "Enter a valid TIN." });
    }
    if (!/^\d{1,12}(?:\.\d{1,2})?$/.test(dailyIncomeText)) {
      return res.status(400).json({
        error: "Enter a daily income amount with no more than 12 whole digits and 2 decimal places.",
      });
    }
    const dailyIncome = Number(dailyIncomeText);
    if (!Number.isFinite(dailyIncome)) {
      return res.status(400).json({ error: "Enter a valid daily income amount." });
    }
    if (dailyIncome > MAX_DAILY_INCOME) {
      return res.status(400).json({
        error: `Daily income must not exceed ${MAX_DAILY_INCOME} ETB.`,
      });
    }
    if (!isTaxRuleDocument(ruleDocument)) {
      return res.status(400).json({
        error: "Select one of the listed Ethiopian Tax Rule Documents.",
      });
    }
    if (!isOfficialTaxLawReference(officialReference)) {
      return res.status(400).json({
        error: "Select one of the listed Official Constitutional / Tax-Law References.",
      });
    }
    const client = await pool.connect();
    let transactionStarted = false;
    try {
      await client.query("BEGIN");
      transactionStarted = true;
      const taxpayerResult = await client.query(
        `SELECT taxpayer.id, taxpayer.organization_name, taxpayer.tin_number,
                taxpayer.status, taxpayer.daily_income,
                taxpayer.daily_income_law_reference,
                taxpayer.daily_income_law_source_id,
                taxpayer.daily_income_rule_document,
                taxpayer.daily_income_official_reference,
                taxpayer.assessment_standard_id, taxpayer.assessment_rule_version,
                taxpayer.assessment_effective_date, taxpayer.kebele_id,
                taxpayer.business_area_id, taxpayer.business_condition_id,
                taxpayer.tax_category_id, taxpayer.business_type_id,
                kebele.name AS kebele_name, area.name AS business_area_name,
                condition.name AS business_condition_name,
                category.name AS tax_category_name,
                business_type.name AS business_type_name,
                CURRENT_DATE::text AS assessment_date
         FROM taxpayers taxpayer
         LEFT JOIN tax_kebeles kebele ON kebele.id = taxpayer.kebele_id
         LEFT JOIN business_areas area ON area.id = taxpayer.business_area_id
         LEFT JOIN business_conditions condition
           ON condition.id = taxpayer.business_condition_id
         LEFT JOIN tax_categories category ON category.id = taxpayer.tax_category_id
         LEFT JOIN business_types business_type
           ON business_type.id = taxpayer.business_type_id
         WHERE taxpayer.tin_number = $1 FOR UPDATE OF taxpayer`,
        [tin],
      );
      const taxpayer = taxpayerResult.rows[0];
      if (!taxpayer) {
        await client.query("ROLLBACK");
        transactionStarted = false;
        return res.status(404).json({ error: "No taxpayer found for that TIN." });
      }
      if (taxpayer.status !== "active") {
        await client.query("ROLLBACK");
        transactionStarted = false;
        return res.status(409).json({ error: "Only active taxpayers can receive a new daily-income assignment." });
      }
      const criteria = {
        kebeleId: String(taxpayer.kebele_id || ""),
        businessAreaId: String(taxpayer.business_area_id || ""),
        businessConditionId: String(taxpayer.business_condition_id || ""),
        taxCategoryId: String(taxpayer.tax_category_id || ""),
        businessTypeId: String(taxpayer.business_type_id || ""),
      };
      if (Object.values(criteria).some((value) => !/^[1-9]\d*$/.test(value))) {
        await client.query("ROLLBACK");
        transactionStarted = false;
        return res.status(409).json({
          error: "This taxpayer has incomplete business classification. Update the classification through an authorized registration workflow first.",
        });
      }
      const standard = {
        id: null,
        version: null,
        daily_income: dailyIncome,
        assessment_date: taxpayer.assessment_date,
        effective_from: taxpayer.assessment_date,
        effective_to: null,
        rule_reference: null,
        assignment_type: "manual_law_based",
        rule_document: ruleDocument,
        official_reference: officialReference,
        tax_category_id: taxpayer.tax_category_id,
        kebele_name: taxpayer.kebele_name,
        business_area_name: taxpayer.business_area_name,
        business_condition_name: taxpayer.business_condition_name,
        tax_category_name: taxpayer.tax_category_name,
        business_type_name: taxpayer.business_type_name,
      };
      const periodResult = await client.query(
        "SELECT value FROM system_settings WHERE key = 'tax_billing_period'",
      );
      const period = periodResult.rows[0]?.value || "annual";
      if (!WORKING_DAYS[period]) {
        throw new Error("The configured tax billing period is invalid.");
      }
      const previousAssessmentResult = await client.query(
        `SELECT id FROM tax_assessments
         WHERE taxpayer_id = $1 ORDER BY created_at DESC LIMIT 1 FOR UPDATE`,
        [taxpayer.id],
      );
      const pendingReassignmentResult = await client.query(
        `SELECT id FROM taxpayer_income_reassignment_requests
         WHERE taxpayer_id = $1 AND status = 'pending'
         ORDER BY created_at DESC LIMIT 1 FOR UPDATE`,
        [taxpayer.id],
      );
      const pendingReassignment = pendingReassignmentResult.rows[0] || null;
      const previous = {
        dailyIncome: taxpayer.daily_income,
        standardId: taxpayer.assessment_standard_id,
        standardVersion: taxpayer.assessment_rule_version,
        effectiveDate: taxpayer.assessment_effective_date,
        lawReference: taxpayer.daily_income_law_reference,
        lawSourceId: taxpayer.daily_income_law_source_id,
        ruleDocument: taxpayer.daily_income_rule_document,
        officialReference: taxpayer.daily_income_official_reference,
        assessmentId: previousAssessmentResult.rows[0]?.id || null,
      };
      await client.query(
        `UPDATE taxpayers
         SET daily_income = $1, assessment_standard_id = NULL,
             assessment_rule_version = NULL, assessment_effective_date = $2,
             daily_income_law_reference = NULL,
             daily_income_law_source_id = NULL,
             daily_income_rule_document = $3,
             daily_income_official_reference = $4,
             daily_income_assigned_by = $5, daily_income_assigned_at = NOW()
         WHERE id = $6`,
        [
          dailyIncome,
          standard.assessment_date,
          ruleDocument,
          officialReference,
          req.admin.id,
          taxpayer.id,
        ],
      );
      const result = await createTaxAssessmentSnapshot(client, {
        taxpayerId: taxpayer.id,
        standard,
        period,
        createdBy: req.admin.id,
        reassessesAssessmentId: previous.assessmentId,
      });
      if (pendingReassignment) {
        const completedRequest = await client.query(
          `UPDATE taxpayer_income_reassignment_requests
           SET status = 'completed', completed_by = $1, completed_at = NOW(),
               completed_assessment_id = $2
           WHERE id = $3 AND status = 'pending'
           RETURNING id`,
          [req.admin.id, result.assessment.id, pendingReassignment.id],
        );
        if (!completedRequest.rowCount) {
          throw new Error("The pending reassignment request could not be completed.");
        }
      }
      await client.query(
        `INSERT INTO configuration_audit_history
           (staff_user_id, entity_type, entity_id, action, previous_value, new_value, reason)
         VALUES ($1, 'taxpayer_income', $2, 'daily_income_assigned',
                 $3::jsonb, $4::jsonb, $5)`,
        [
          req.admin.id,
          taxpayer.id,
          JSON.stringify(previous),
          JSON.stringify({
            dailyIncome,
            standardId: standard.id,
            standardVersion: standard.version,
            effectiveDate: standard.assessment_date,
            ruleDocument,
            officialReference,
            assessmentId: result.assessment.id,
            reassignmentRequestId: pendingReassignment?.id || null,
          }),
          pendingReassignment
            ? `Pending reassignment completed under "${ruleDocument}" and "${officialReference}".`
            : `Daily income assigned under "${ruleDocument}" and "${officialReference}".`,
        ],
      );
      await client.query(
        `INSERT INTO admin_audit_log (actor_id, action, target_username)
         VALUES ($1, 'daily_income_assigned', $2)`,
        [req.admin.id, taxpayer.tin_number],
      );
      await client.query("COMMIT");
      transactionStarted = false;
      return res.json({
        assessment: result.assessment,
        calculation: result.calculation,
        reassignmentRequestCompleted: Boolean(pendingReassignment),
      });
    } catch (error) {
      if (transactionStarted) await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }),
);

app.get(
  "/api/taxpayers",
  requireRoles(["registrar_officer", "finance_officer", "manager"]),
  asyncRoute(async (_req, res) => {
    const { rows } = await pool.query(
      `SELECT taxpayer.id, taxpayer.organization_name, taxpayer.owner_name,
              taxpayer.tin_number, taxpayer.fayda_number, taxpayer.phone,
              taxpayer.nationality, taxpayer.address, taxpayer.tax_category, taxpayer.status,
              taxpayer.license_number, taxpayer.photo_path,
              taxpayer.tin_document_path, taxpayer.fayda_document_path,
              taxpayer.kebele_document_path, taxpayer.organization_document_path,
              taxpayer.kebele_id, taxpayer.business_area_id,
              taxpayer.business_condition_id, taxpayer.tax_category_id,
              taxpayer.business_type_id, taxpayer.daily_income, taxpayer.created_at,
              kebele.name AS kebele_name,
              area.name AS business_area_name,
              condition.name AS business_condition_name,
              category.name AS tax_category_name,
              business_type.name AS business_type_name
       FROM taxpayers taxpayer
       LEFT JOIN tax_kebeles kebele ON kebele.id = taxpayer.kebele_id
       LEFT JOIN business_areas area ON area.id = taxpayer.business_area_id
       LEFT JOIN business_conditions condition
         ON condition.id = taxpayer.business_condition_id
       LEFT JOIN tax_categories category ON category.id = taxpayer.tax_category_id
       LEFT JOIN business_types business_type
         ON business_type.id = taxpayer.business_type_id
       ORDER BY taxpayer.created_at DESC`,
    );
    return res.json({ taxpayers: rows });
  }),
);

app.post(
  "/api/taxpayers/:id/reset-password",
  requireRoles(["registrar_officer"]),
  asyncRoute(async (req, res) => {
    const taxpayerId = String(req.params.id || "").trim();
    if (!/^[1-9]\d*$/.test(taxpayerId)) {
      return res.status(400).json({ error: "Select a valid taxpayer." });
    }
    const body = req.body || {};
    const newPassword = String(body.newPassword || "");
    const confirmPassword = String(body.confirmPassword || "");
    if (newPassword !== confirmPassword) {
      return res.status(400).json({ error: "Passwords do not match." });
    }
    if (!isValidPassword(newPassword)) {
      return res.status(400).json({
        error: "Password must contain at least 12 characters.",
      });
    }

    const passwordHash = await bcrypt.hash(newPassword, 12);
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const { rows } = await client.query(
        "SELECT tin_number FROM taxpayers WHERE id = $1 FOR UPDATE",
        [taxpayerId],
      );
      if (!rows[0]) {
        await client.query("ROLLBACK");
        return res.status(404).json({ error: "Taxpayer not found." });
      }
      await client.query(
        `UPDATE taxpayers
         SET password_hash = $1, must_change_password = TRUE
         WHERE id = $2`,
        [passwordHash, taxpayerId],
      );
      await client.query(
        `INSERT INTO admin_audit_log (actor_id, action, target_username)
         VALUES ($1, 'taxpayer_password_reset', $2)`,
        [req.admin.id, rows[0].tin_number],
      );
      await client.query("COMMIT");
      return res.json({ success: true });
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }),
);

app.post(
  "/api/taxpayers",
  requireRoles(["registrar_officer"]),
  taxpayerDocumentUpload.fields([
    { name: "photo", maxCount: 1 },
    { name: "tinDocument", maxCount: 1 },
    { name: "faydaDocument", maxCount: 1 },
    { name: "kebeleDocument", maxCount: 1 },
    { name: "organizationDocument", maxCount: 1 },
  ]),
  asyncRoute(async (req, res) => {
    const body = req.body || {};
    const nationality = String(body.nationality || "").trim() || null;
    const uploadedFiles = Object.values(req.files || {})
      .flat()
      .map((file) => file.path);
    const cleanupUploadedFiles = () =>
      uploadedFiles.forEach((filePath) => fs.unlink(filePath, () => {}));
    if (!req.files?.photo?.[0]) {
      cleanupUploadedFiles();
      return res.status(400).json({ error: "Upload the taxpayer's 3×4 photograph." });
    }
    const required = [
      "organizationName",
      "ownerName",
      "tinNumber",
      "kebeleId",
      "businessAreaId",
      "businessConditionId",
      "taxCategoryId",
      "businessTypeId",
    ];
    if (required.some((field) => !String(body[field] || "").trim())) {
      cleanupUploadedFiles();
      return res.status(400).json({
        error: "Business name, owner name, TIN, kebele, business area, condition, tax category, and business type are required.",
      });
    }
    if (nationality && nationality.length > 80) {
      cleanupUploadedFiles();
      return res.status(400).json({ error: "Nationality must be 80 characters or fewer." });
    }
    const initialPassword = String(body.initialPassword || "");
    const initialPasswordConfirm = String(body.initialPasswordConfirm || "");
    if (initialPassword !== initialPasswordConfirm) {
      cleanupUploadedFiles();
      return res.status(400).json({ error: "Taxpayer passwords do not match." });
    }
    if (!isValidPassword(initialPassword)) {
      cleanupUploadedFiles();
      return res.status(400).json({
        error: "Taxpayer password must contain at least 12 characters.",
      });
    }
    const criteria = {
      kebeleId: String(body.kebeleId),
      businessAreaId: String(body.businessAreaId),
      businessConditionId: String(body.businessConditionId),
      taxCategoryId: String(body.taxCategoryId),
      businessTypeId: String(body.businessTypeId),
    };
    if (Object.values(criteria).some((value) => !/^[1-9]\d*$/.test(value))) {
      cleanupUploadedFiles();
      return res.status(400).json({ error: "Select valid business classification values." });
    }
    const passwordHash = await bcrypt.hash(initialPassword, 12);
    const filePath = (name) =>
      req.files?.[name]?.[0]
        ? name === "photo"
          ? `/assets/profiles image/taxpayers/${req.files[name][0].filename}`
          : `/uploads/${req.files[name][0].filename}`
        : null;
    const client = await pool.connect();
    let transactionStarted = false;
    try {
      await client.query("BEGIN");
      transactionStarted = true;
      const classificationResult = await client.query(
        `SELECT kebele.id AS kebele_id, kebele.name AS kebele_name,
                area.id AS business_area_id, area.name AS business_area_name,
                condition.id AS business_condition_id,
                condition.name AS business_condition_name,
                category.id AS tax_category_id, category.name AS tax_category_name,
                business_type.id AS business_type_id,
                business_type.name AS business_type_name
         FROM tax_kebeles kebele
         JOIN business_areas area
           ON area.kebele_id = kebele.id AND area.is_active
         JOIN business_conditions condition ON condition.is_active
         JOIN tax_categories category ON category.is_active
         JOIN business_types business_type
           ON business_type.tax_category_id = category.id AND business_type.is_active
         WHERE kebele.id = $1 AND kebele.is_active
           AND area.id = $2
           AND condition.id = $3
           AND category.id = $4
           AND business_type.id = $5
         FOR SHARE OF kebele, area, condition, category, business_type`,
        [
          criteria.kebeleId,
          criteria.businessAreaId,
          criteria.businessConditionId,
          criteria.taxCategoryId,
          criteria.businessTypeId,
        ],
      );
      const classification = classificationResult.rows[0];
      if (!classification) {
        await client.query("ROLLBACK");
        transactionStarted = false;
        cleanupUploadedFiles();
        return res.status(400).json({
          error: "Select an active business classification with a matching tax category and business type.",
        });
      }
      const existingTaxpayer = await client.query(
        "SELECT id FROM taxpayers WHERE tin_number = $1",
        [String(body.tinNumber).trim()],
      );
      if (existingTaxpayer.rowCount) {
        await client.query("ROLLBACK");
        transactionStarted = false;
        cleanupUploadedFiles();
        return res.status(409).json({
          error: "This TIN number is already registered.",
        });
      }
      const countResult = await client.query(
        "SELECT COUNT(*)::int AS count FROM taxpayers",
      );
      const licenseNumber =
        `LIC-${new Date().getFullYear()}-${String(countResult.rows[0].count + 1).padStart(5, "0")}`;
      const result = await client.query(
        `INSERT INTO taxpayers (
         organization_name, owner_name, tin_number, fayda_number, kebele,
         phone, tax_category, address, photo_path, tin_document_path,
         fayda_document_path, kebele_document_path, organization_document_path,
         profile_photo_data, profile_photo_mime,
         registered_by, password_hash, license_number, must_change_password,
         daily_income, kebele_id, business_area_id, business_condition_id,
         tax_category_id, business_type_id, assessment_standard_id,
         assessment_rule_version, assessment_effective_date, nationality
       ) VALUES (
         $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,TRUE,
         $19,$20,$21,$22,$23,$24,$25,$26,$27,$28
       )
       RETURNING *`,
        [
          body.organizationName.trim(),
          body.ownerName.trim(),
          body.tinNumber.trim(),
          String(body.faydaNumber || "").trim() || null,
          classification.kebele_name,
          String(body.phone || "").trim() || null,
          classification.tax_category_name,
          String(body.address || "").trim() || null,
          filePath("photo"),
          filePath("tinDocument"),
          filePath("faydaDocument"),
          filePath("kebeleDocument"),
          filePath("organizationDocument"),
          req.files?.photo?.[0] ? fs.readFileSync(req.files.photo[0].path) : null,
          req.files?.photo?.[0]?.mimetype || null,
          req.admin.id,
          passwordHash,
          licenseNumber,
          null,
          classification.kebele_id,
          classification.business_area_id,
          classification.business_condition_id,
          classification.tax_category_id,
          classification.business_type_id,
          null,
          null,
          null,
          nationality,
        ],
      );
      const taxpayer = result.rows[0];
      await client.query(
        `INSERT INTO admin_audit_log (actor_id, action, target_username)
         VALUES ($1, 'taxpayer_registered', $2)`,
        [req.admin.id, taxpayer.organization_name],
      );
      await client.query("COMMIT");
      transactionStarted = false;
      return res.status(201).json({
        taxpayer,
        taxAssessment: null,
        calculation: null,
        temporaryPassword: initialPassword,
      });
    } catch (error) {
      if (transactionStarted) await client.query("ROLLBACK");
      cleanupUploadedFiles();
      if (error.code === "23505") {
        return res.status(409).json({
          error: "This TIN number is already registered.",
        });
      }
      throw error;
    } finally {
      client.release();
    }
  }),
);

app.put(
  "/api/taxpayers/:id",
  requireRoles(["registrar_officer"]),
  taxpayerDocumentUpload.fields([
    { name: "photo", maxCount: 1 },
    { name: "tinDocument", maxCount: 1 },
    { name: "faydaDocument", maxCount: 1 },
    { name: "kebeleDocument", maxCount: 1 },
    { name: "organizationDocument", maxCount: 1 },
  ]),
  asyncRoute(async (req, res) => {
    const body = req.body || {};
    const uploadedFiles = Object.values(req.files || {}).flat();
    const cleanupUploadedFiles = () => {
      uploadedFiles.forEach((file) => {
        fs.unlink(file.path, (error) => {
          if (error && error.code !== "ENOENT") console.error(error);
        });
      });
    };
    const reject = (status, error) => {
      cleanupUploadedFiles();
      return res.status(status).json({ error });
    };
    const taxpayerId = String(req.params.id || "").trim();
    if (!/^[1-9]\d*$/.test(taxpayerId)) {
      return reject(400, "Select a valid taxpayer.");
    }

    const organizationName = String(body.organizationName || "").trim();
    const ownerName = String(body.ownerName || "").trim();
    const tinNumber = String(body.tinNumber || "").trim();
    const faydaNumber = String(body.faydaNumber || "").trim() || null;
    const nationality = String(body.nationality || "").trim() || null;
    const phone = String(body.phone || "").trim() || null;
    const address = String(body.address || "").trim() || null;
    const criteria = {
      kebeleId: String(body.kebeleId || "").trim(),
      businessAreaId: String(body.businessAreaId || "").trim(),
      businessConditionId: String(body.businessConditionId || "").trim(),
      taxCategoryId: String(body.taxCategoryId || "").trim(),
      businessTypeId: String(body.businessTypeId || "").trim(),
    };
    if (
      !organizationName ||
      organizationName.length > 160 ||
      !ownerName ||
      ownerName.length > 120 ||
      !tinNumber ||
      tinNumber.length > 32 ||
      (faydaNumber && faydaNumber.length > 32) ||
      (nationality && nationality.length > 80) ||
      (phone && phone.length > 32)
    ) {
      return reject(400, "Enter valid business, owner, nationality, TIN, Fayda, and phone details.");
    }
    if (Object.values(criteria).some(
      (value) => value && !/^[1-9]\d*$/.test(value),
    )) {
      return reject(400, "Select valid business classification values.");
    }

    let client;
    let transactionStarted = false;
    const rejectTransaction = async (status, error) => {
      await client.query("ROLLBACK");
      transactionStarted = false;
      return reject(status, error);
    };
    const filePath = (name, existingPath) =>
      req.files?.[name]?.[0]
        ? name === "photo"
          ? `/assets/profiles image/taxpayers/${req.files[name][0].filename}`
          : `/uploads/${req.files[name][0].filename}`
        : existingPath;
    try {
      client = await pool.connect();
      await client.query("BEGIN");
      transactionStarted = true;
      const currentResult = await client.query(
        `SELECT taxpayer.id, taxpayer.organization_name, taxpayer.owner_name,
                taxpayer.tin_number, taxpayer.fayda_number, taxpayer.kebele,
                taxpayer.nationality, taxpayer.phone, taxpayer.tax_category, taxpayer.address,
                taxpayer.photo_path, taxpayer.tin_document_path,
                taxpayer.fayda_document_path, taxpayer.kebele_document_path,
                taxpayer.organization_document_path, taxpayer.kebele_id,
                taxpayer.business_area_id, taxpayer.business_condition_id,
                taxpayer.tax_category_id, taxpayer.business_type_id,
                taxpayer.daily_income, taxpayer.assessment_standard_id,
                taxpayer.assessment_rule_version, taxpayer.assessment_effective_date,
                taxpayer.daily_income_law_reference,
                taxpayer.daily_income_law_source_id,
                taxpayer.daily_income_rule_document,
                taxpayer.daily_income_official_reference,
                kebele.name AS current_kebele_name,
                area.name AS current_business_area_name,
                condition.name AS current_business_condition_name,
                category.name AS current_tax_category_name,
                business_type.name AS current_business_type_name
         FROM taxpayers taxpayer
         LEFT JOIN tax_kebeles kebele ON kebele.id = taxpayer.kebele_id
         LEFT JOIN business_areas area ON area.id = taxpayer.business_area_id
         LEFT JOIN business_conditions condition
           ON condition.id = taxpayer.business_condition_id
         LEFT JOIN tax_categories category ON category.id = taxpayer.tax_category_id
         LEFT JOIN business_types business_type
           ON business_type.id = taxpayer.business_type_id
         WHERE taxpayer.id = $1 FOR UPDATE OF taxpayer`,
        [taxpayerId],
      );
      const current = currentResult.rows[0];
      if (!current) return await rejectTransaction(404, "Taxpayer not found.");

      const duplicateTin = await client.query(
        "SELECT 1 FROM taxpayers WHERE tin_number = $1 AND id <> $2 LIMIT 1",
        [tinNumber, taxpayerId],
      );
      if (duplicateTin.rowCount) {
        return await rejectTransaction(409, "This TIN number is already registered.");
      }

      const classificationChanged =
        hasBusinessClassificationChanged(current, criteria);
      const classificationComplete =
        Object.values(criteria).every((value) => Boolean(value));
      let classification = {
        kebele_name: current.current_kebele_name || current.kebele,
        business_area_name: current.current_business_area_name,
        business_condition_name: current.current_business_condition_name,
        tax_category_name: current.current_tax_category_name || current.tax_category,
        business_type_name: current.current_business_type_name,
      };
      if (classificationChanged && !classificationComplete) {
        return await rejectTransaction(
          400,
          "Select all business classification fields when correcting the classification.",
        );
      }
      if (classificationComplete) {
        const classificationResult = await client.query(
          `SELECT kebele.name AS kebele_name,
                  area.name AS business_area_name,
                  condition.name AS business_condition_name,
                  category.name AS tax_category_name,
                  business_type.name AS business_type_name
           FROM tax_kebeles kebele
           JOIN business_areas area
             ON area.kebele_id = kebele.id AND area.id = $2
           JOIN business_conditions condition ON condition.id = $3
           JOIN tax_categories category ON category.id = $4
           JOIN business_types business_type
             ON business_type.tax_category_id = category.id
            AND business_type.id = $5
           WHERE kebele.id = $1`,
          [
            criteria.kebeleId,
            criteria.businessAreaId,
            criteria.businessConditionId,
            criteria.taxCategoryId,
            criteria.businessTypeId,
          ],
        );
        classification = classificationResult.rows[0];
        if (!classification) {
          return await rejectTransaction(
            400,
            "The selected business classification values do not match.",
          );
        }
      }
      if (classificationChanged) {
        if (body.assessmentReviewed !== "true") {
          return await rejectTransaction(
            409,
            "Confirm that this classification change should be sent to a Tax Assessment Officer for daily-income reassignment.",
          );
        }
      }

      const photoPath = filePath("photo", current.photo_path);
      const tinDocumentPath = filePath("tinDocument", current.tin_document_path);
      const faydaDocumentPath = filePath("faydaDocument", current.fayda_document_path);
      const kebeleDocumentPath = filePath("kebeleDocument", current.kebele_document_path);
      const organizationDocumentPath = filePath(
        "organizationDocument",
        current.organization_document_path,
      );
      const values = [
        organizationName,
        ownerName,
        tinNumber,
        faydaNumber,
        classification.kebele_name,
        phone,
        classification.tax_category_name,
        address,
        photoPath,
        tinDocumentPath,
        faydaDocumentPath,
        kebeleDocumentPath,
        organizationDocumentPath,
        req.files?.photo?.[0] ? fs.readFileSync(req.files.photo[0].path) : null,
        req.files?.photo?.[0]?.mimetype || null,
        criteria.kebeleId || null,
        criteria.businessAreaId || null,
        criteria.businessConditionId || null,
        criteria.taxCategoryId || null,
        criteria.businessTypeId || null,
        current.id,
        nationality,
      ];
      const updatedResult = await client.query(
        `UPDATE taxpayers
         SET organization_name = $1, owner_name = $2, tin_number = $3,
             fayda_number = $4, kebele = $5, phone = $6, tax_category = $7,
             address = $8, photo_path = $9, tin_document_path = $10,
             fayda_document_path = $11, kebele_document_path = $12,
             organization_document_path = $13,
             profile_photo_data = COALESCE($14, profile_photo_data),
             profile_photo_mime = COALESCE($15, profile_photo_mime),
             kebele_id = $16,
             business_area_id = $17, business_condition_id = $18,
             tax_category_id = $19, business_type_id = $20, nationality = $22
         WHERE id = $21
         RETURNING id, organization_name, owner_name, tin_number, fayda_number,
                   nationality, kebele, phone, tax_category, address, photo_path,
                   profile_photo_data, profile_photo_mime,
                   tin_document_path, fayda_document_path, kebele_document_path,
                   organization_document_path, status, daily_income, kebele_id,
                   business_area_id, business_condition_id, tax_category_id,
                   business_type_id`,
        values,
      );
      const previousValue = {
        organizationName: current.organization_name,
        ownerName: current.owner_name,
        tinNumber: current.tin_number,
        faydaNumber: current.fayda_number,
        nationality: current.nationality,
        kebeleId: current.kebele_id,
        businessAreaId: current.business_area_id,
        businessConditionId: current.business_condition_id,
        taxCategoryId: current.tax_category_id,
        businessTypeId: current.business_type_id,
        phone: current.phone,
        address: current.address,
        photoPath: current.photo_path,
        tinDocumentPath: current.tin_document_path,
        faydaDocumentPath: current.fayda_document_path,
        kebeleDocumentPath: current.kebele_document_path,
        organizationDocumentPath: current.organization_document_path,
        dailyIncome: current.daily_income,
        assessmentStandardId: current.assessment_standard_id,
        assessmentRuleVersion: current.assessment_rule_version,
        assessmentEffectiveDate: current.assessment_effective_date,
        dailyIncomeLawReference: current.daily_income_law_reference,
        dailyIncomeLawSourceId: current.daily_income_law_source_id,
        dailyIncomeRuleDocument: current.daily_income_rule_document,
        dailyIncomeOfficialReference: current.daily_income_official_reference,
      };
      const newValue = {
        organizationName,
        ownerName,
        tinNumber,
        faydaNumber,
        nationality,
        kebeleId: criteria.kebeleId,
        businessAreaId: criteria.businessAreaId,
        businessConditionId: criteria.businessConditionId,
        taxCategoryId: criteria.taxCategoryId,
        businessTypeId: criteria.businessTypeId,
        phone,
        address,
        photoPath,
        tinDocumentPath,
        faydaDocumentPath,
        kebeleDocumentPath,
        organizationDocumentPath,
        classificationChanged,
        dailyIncome: current.daily_income,
        assessmentStandardId: current.assessment_standard_id,
        assessmentRuleVersion: current.assessment_rule_version,
        assessmentEffectiveDate: current.assessment_effective_date,
        dailyIncomeLawReference: current.daily_income_law_reference,
        dailyIncomeLawSourceId: current.daily_income_law_source_id,
        dailyIncomeRuleDocument: current.daily_income_rule_document,
        dailyIncomeOfficialReference: current.daily_income_official_reference,
        dailyIncomeReassignmentStatus: classificationChanged ? "pending" : null,
      };
      let reassignmentRequest = null;
      if (classificationChanged) {
        await client.query(
          `UPDATE taxpayer_income_reassignment_requests
           SET status = 'superseded', completed_at = NOW()
           WHERE taxpayer_id = $1 AND status = 'pending'`,
          [current.id],
        );
        const requestResult = await client.query(
          `INSERT INTO taxpayer_income_reassignment_requests
             (taxpayer_id, requested_by, previous_daily_income,
              previous_classification, new_classification)
           VALUES ($1, $2, $3, $4::jsonb, $5::jsonb)
           RETURNING id, status, created_at`,
          [
            current.id,
            req.admin.id,
            current.daily_income,
            JSON.stringify({
              kebeleId: current.kebele_id,
              businessAreaId: current.business_area_id,
              businessConditionId: current.business_condition_id,
              taxCategoryId: current.tax_category_id,
              businessTypeId: current.business_type_id,
              kebeleName: current.current_kebele_name,
              businessAreaName: current.current_business_area_name,
              businessConditionName: current.current_business_condition_name,
              taxCategoryName: current.current_tax_category_name,
              businessTypeName: current.current_business_type_name,
            }),
            JSON.stringify({
              kebeleId: criteria.kebeleId,
              businessAreaId: criteria.businessAreaId,
              businessConditionId: criteria.businessConditionId,
              taxCategoryId: criteria.taxCategoryId,
              businessTypeId: criteria.businessTypeId,
              kebeleName: classification.kebele_name,
              businessAreaName: classification.business_area_name,
              businessConditionName: classification.business_condition_name,
              taxCategoryName: classification.tax_category_name,
              businessTypeName: classification.business_type_name,
            }),
          ],
        );
        reassignmentRequest = requestResult.rows[0];
        newValue.reassignmentRequestId = reassignmentRequest.id;
      }
      const reason = classificationChanged
        ? "Registrar corrected the taxpayer classification and queued daily-income reassignment for a Tax Assessment Officer."
        : "Registrar corrected taxpayer registration details.";
      await client.query(
        `INSERT INTO configuration_audit_history
           (staff_user_id, entity_type, entity_id, action, previous_value, new_value, reason)
         VALUES ($1, 'taxpayer_registration', $2, 'registration_updated',
                 $3::jsonb, $4::jsonb, $5)`,
        [
          req.admin.id,
          current.id,
          JSON.stringify(previousValue),
          JSON.stringify(newValue),
          reason,
        ],
      );
      await client.query(
        `INSERT INTO admin_audit_log (actor_id, action, target_username)
         VALUES ($1, 'taxpayer_updated', $2)`,
        [req.admin.id, tinNumber],
      );
      await client.query("COMMIT");
      transactionStarted = false;
      return res.json({
        taxpayer: updatedResult.rows[0],
        classificationChanged,
        reassignmentRequest,
      });
    } catch (error) {
      if (transactionStarted) await client.query("ROLLBACK");
      cleanupUploadedFiles();
      if (error.code === "23505") {
        return res.status(409).json({ error: "This TIN number is already registered." });
      }
      throw error;
    } finally {
      if (client) client.release();
    }
  }),
);

app.post(
  "/api/taxpayers/:id/payment",
  requireRoles(["finance_officer", "manager"]),
  asyncRoute(async (req, res) => {
    const body = req.body || {};
    const amount =
      Math.round((Number(body.amount) + Number.EPSILON) * 100) / 100;
    if (!Number.isFinite(amount) || amount <= 0) {
      return res.status(400).json({ error: "Enter a valid payment amount." });
    }
    const paymentMethod = String(body.paymentMethod || "");
    if (![
      "Telebirr",
      "M-PESA",
      "CBE Birr",
      "Bank of Abyssinia",
      "Awash Bank",
    ].includes(paymentMethod)) {
      return res.status(400).json({ error: "Select a valid payment method." });
    }

    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const runtime = await getTaxCollectionRuntime(client);
      const collectionError = getCollectionPaymentError(runtime);
      if (collectionError) {
        await client.query("ROLLBACK");
        return res.status(403).json({ error: collectionError });
      }
      const assessmentResult = await client.query(
        `SELECT assessment.id, assessment.total_tax_payable,
                assessment.calculation_snapshot,
                category.name AS tax_category
         FROM tax_assessments assessment
         LEFT JOIN tax_categories category ON category.id = assessment.tax_category_id
         WHERE assessment.taxpayer_id = $1
           AND assessment.assessment_status = 'assessed'
         ORDER BY assessment.created_at DESC
         LIMIT 1 FOR UPDATE OF assessment`,
        [req.params.id],
      );
      const assessment = assessmentResult.rows[0];
      if (!assessment) {
        await client.query("ROLLBACK");
        return res.status(409).json({
          error: "This taxpayer has no approved tax assessment available for payment.",
        });
      }
      const pendingPayment = await client.query(
        `SELECT 1 FROM payment_intents
         WHERE assessment_id = $1 AND status = 'pending'
         LIMIT 1`,
        [assessment.id],
      );
      const pendingBankTransfer = await client.query(
        `SELECT 1 FROM bank_transfer_submissions
         WHERE assessment_id = $1 AND status = 'pending' LIMIT 1`,
        [assessment.id],
      );
      if (pendingPayment.rowCount || pendingBankTransfer.rowCount) {
        await client.query("ROLLBACK");
        return res.status(409).json({
          error: "A payment or bank transfer is still pending for this assessment. Review it before recording another payment.",
        });
      }
      const balanceState = await getAssessmentBalance(client, assessment, runtime);
      const amountPaid = balanceState.amountPaid;
      const balance = balanceState.outstandingBalance;
      if (amount > balance) {
        await client.query("ROLLBACK");
        return res.status(400).json({
          error: `Payment exceeds the outstanding balance of ${balance.toFixed(2)} ETB.`,
        });
      }
      const penaltyAmount =
        Math.round(Math.min(amount, balanceState.penaltyOutstanding) * 100) /
        100;
      const principalAmount = Math.round((amount - penaltyAmount) * 100) / 100;
      const { rows } = await client.query(
        `INSERT INTO tax_collections
           (taxpayer_id, assessment_id, tax_category, amount,
            principal_amount, penalty_amount, payment_method, collected_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
        [
          req.params.id,
          assessment.id,
          assessment.tax_category || "Uncategorized",
          amount,
          principalAmount,
          penaltyAmount,
          paymentMethod,
          req.admin.id,
        ],
      );
      await client.query(
        `INSERT INTO admin_audit_log (actor_id, action, target_username)
         VALUES ($1, 'payment_recorded', $2)`,
        [req.admin.id, String(req.params.id)],
      );
      await client.query("COMMIT");
      return res.status(201).json({
        payment: rows[0],
        amountPaid: amountPaid + amount,
        outstandingBalance: Math.max(0, balance - amount),
        latePenalty: Math.max(
          0,
          balanceState.penaltyOutstanding - penaltyAmount,
        ),
      });
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }),
);

function requireTaxpayer(req, res, next) {
  if (!req.session.taxpayerId) {
    return res.status(401).json({ error: "Please log in as a taxpayer." });
  }
  pool
    .query("SELECT id, tin_number, status FROM taxpayers WHERE id = $1", [req.session.taxpayerId])
    .then(({ rows }) => {
      if (!rows[0] || rows[0].status !== "active") {
        return req.session.destroy(() =>
          res.status(401).json({ error: "Taxpayer account is unavailable." }),
        );
      }
      req.taxpayer = rows[0];
      next();
    })
    .catch(next);
}

app.post(
  "/api/taxpayer/login",
  asyncRoute(async (req, res) => {
    const tinNumber = String((req.body || {}).tinNumber || "").trim();
    const password = String((req.body || {}).password || "");
    if (!tinNumber || !password) {
      return res.status(400).json({ error: "Enter TIN number and password." });
    }
    const { rows } = await pool.query(
      "SELECT id, password_hash, status, must_change_password FROM taxpayers WHERE tin_number = $1",
      [tinNumber],
    );
    const taxpayer = rows[0];
    const passwordMatches =
      taxpayer && taxpayer.password_hash &&
      await bcrypt.compare(password, taxpayer.password_hash);
    if (!taxpayer || !passwordMatches || taxpayer.status !== "active") {
      return res.status(401).json({ error: "Invalid TIN number or password." });
    }
    await new Promise((resolve, reject) =>
      req.session.regenerate((error) => (error ? reject(error) : resolve())),
    );
    req.session.taxpayerId = taxpayer.id;
    return res.json({
      authenticated: true,
      mustChangePassword: taxpayer.must_change_password,
    });
  }),
);

app.post(
  "/api/taxpayer/change-password",
  requireTaxpayer,
  asyncRoute(async (req, res) => {
    const body = req.body || {};
    const currentPassword = body.currentPassword;
    const newPassword = String(body.newPassword || "");
    if (!isValidPassword(newPassword)) {
      return res.status(400).json({
        error: "Password must contain at least 12 characters.",
      });
    }
    const taxpayerResult = await pool.query(
      "SELECT password_hash, must_change_password FROM taxpayers WHERE id = $1",
      [req.taxpayer.id],
    );
    const taxpayer = taxpayerResult.rows[0];
    if (!taxpayer) {
      return res.status(401).json({ error: "Please log in again." });
    }
    if (!taxpayer.must_change_password) {
      if (typeof currentPassword !== "string") {
        return res.status(400).json({ error: "Enter your current password." });
      }
      if (!(await bcrypt.compare(currentPassword, taxpayer.password_hash))) {
        return res.status(401).json({ error: "Your current password is incorrect." });
      }
    }
    const passwordHash = await bcrypt.hash(newPassword, 12);
    await pool.query(
      `UPDATE taxpayers SET password_hash = $1, must_change_password = FALSE
       WHERE id = $2`,
      [passwordHash, req.taxpayer.id],
    );
    return res.json({ success: true });
  }),
);

app.get(
  "/api/taxpayer/session",
  requireTaxpayer,
  asyncRoute(async (req, res) => {
    const taxpayerQuery = await pool.query(
      `SELECT taxpayer.id, taxpayer.organization_name, taxpayer.owner_name,
              taxpayer.tin_number, taxpayer.fayda_number, taxpayer.kebele,
              taxpayer.phone, taxpayer.tax_category, taxpayer.address,
              taxpayer.photo_path, taxpayer.license_number,
              taxpayer.must_change_password, taxpayer.daily_income,
              taxpayer.business_area_id, taxpayer.business_condition_id,
              taxpayer.tax_category_id, taxpayer.business_type_id,
              taxpayer.assessment_standard_id, taxpayer.assessment_rule_version,
              taxpayer.assessment_effective_date,
              taxpayer.daily_income_rule_document,
              taxpayer.daily_income_official_reference,
              taxpayer.daily_income_assigned_at,
              taxpayer.created_at
       FROM taxpayers taxpayer
       LEFT JOIN daily_income_assessment_standards standard
         ON standard.id = taxpayer.assessment_standard_id
       WHERE taxpayer.id = $1`,
      [req.taxpayer.id],
    );
    const paymentsQuery = await pool.query(
      `SELECT id, tax_category, amount, payment_method, collected_at
       FROM tax_collections WHERE taxpayer_id = $1
       ORDER BY collected_at DESC`,
      [req.taxpayer.id],
    );
    const paymentIntentsQuery = await pool.query(
      `SELECT tx_ref, assessment_id, tax_category, amount, status,
              collection_id, created_at, payment_provider
       FROM payment_intents
       WHERE taxpayer_id = $1
       ORDER BY created_at DESC`,
      [req.taxpayer.id],
    );
    const bankTransfersQuery = await pool.query(
     `SELECT id, tx_ref, assessment_id, tax_category, institution_name, amount,
             transfer_reference, proof_content_type, status, collection_id,
             review_note, reviewed_at, created_at
      FROM bank_transfer_submissions
      WHERE taxpayer_id = $1
      ORDER BY created_at DESC`,
     [req.taxpayer.id],
    );
    const assessmentResult = await pool.query(
      `SELECT assessment.*
       FROM tax_assessments assessment
       WHERE assessment.taxpayer_id = $1
       ORDER BY assessment.created_at DESC
       LIMIT 1`,
      [req.taxpayer.id],
    );
    const assessment = assessmentResult.rows[0] || null;
    const runtime = await getTaxCollectionRuntime(pool);
    const balanceState = assessment?.assessment_status === "assessed"
      ? await getAssessmentBalance(pool, assessment, runtime)
      : null;
    const totalTaxPayable = assessment?.total_tax_payable === null
      ? null
      : Number(assessment?.total_tax_payable || 0);
    const calculation = assessment?.assessment_status === "assessed"
      ? {
          ...assessment.calculation_snapshot.calculation,
          totalTaxPayable: totalTaxPayable + balanceState.penaltyAmount,
          amountPaid: balanceState.amountPaid,
          latePenalty: balanceState.penaltyAmount,
          latePenaltyOutstanding: balanceState.penaltyOutstanding,
          lateDays: balanceState.lateDays,
          penaltyStartDate: balanceState.penaltyStartDate,
          outstandingBalance: balanceState.outstandingBalance,
        }
      : null;
    const collectionNotification =
      runtime.enabled && runtime.configuration
        ? {
            status: runtime.status,
            period: runtime.period,
            startDate: runtime.configuration.startDate,
            endDate: runtime.configuration.endDate,
            amountDue: calculation?.totalTaxPayable ?? null,
          }
        : null;
    return res.json({
      taxpayer: taxpayerQuery.rows[0],
      payments: paymentsQuery.rows,
      paymentIntents: paymentIntentsQuery.rows,
      bankTransfers: bankTransfersQuery.rows,
      assessment,
      calculation,
      collectionNotification,
    });
  }),
);

app.get(
  "/api/taxpayer/payment-options",
  requireTaxpayer,
  asyncRoute(async (_req, res) => {
    const bankAccounts = await readBankAccounts();
    return res.json({
      bankAccounts,
      manualTransferAvailable: bankAccounts.length > 0,
    });
  }),
);

app.get(
  "/api/taxpayer/bank-transfers/:id/proof",
  requireTaxpayer,
  asyncRoute(async (req, res) => {
    if (!/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(req.params.id)) {
      return res.status(400).json({ error: "Invalid bank transfer reference." });
    }
    const { rows } = await pool.query(
      `SELECT proof_image, proof_content_type
       FROM bank_transfer_submissions
       WHERE id = $1 AND taxpayer_id = $2 AND proof_image IS NOT NULL`,
      [req.params.id, req.taxpayer.id],
    );
    const proof = rows[0];
    if (!proof) return res.status(404).json({ error: "Transfer proof was not found." });
    res.set("X-Content-Type-Options", "nosniff");
    res.set("Content-Disposition", "inline");
    return res.type(proof.proof_content_type).send(proof.proof_image);
  }),
);

const paymentAttemptLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many payment attempts. Try again later." },
});
const paymentVerificationLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many payment verification requests." },
});

app.post(
  "/api/taxpayer/bank-transfers",
  requireTaxpayer,
  paymentAttemptLimiter,
  bankTransferProofUpload.single("proof"),
  asyncRoute(async (req, res) => {
    if (!req.file) {
      return res.status(400).json({ error: "Upload an image of your transfer receipt." });
    }
    const proofContentType = detectReceiptImageContentType(req.file.buffer);
    if (!proofContentType) {
      return res.status(400).json({
        error: "The uploaded file is not a supported image. Upload a genuine image file.",
      });
    }
    const configuredAccounts = await readBankAccounts();
    let transfer;
    try {
      transfer = validateBankTransferSubmission(
        req.body || {},
        configuredAccounts,
      );
    } catch (error) {
      if (error instanceof TypeError) {
        return res.status(400).json({ error: error.message });
      }
      throw error;
    }

    const client = await pool.connect();
    let transactionStarted = false;
    try {
      await client.query("BEGIN");
      transactionStarted = true;
      const runtime = await getTaxCollectionRuntime(client);
      const collectionError = getCollectionPaymentError(runtime);
      if (collectionError) {
        await client.query("ROLLBACK");
        transactionStarted = false;
        return res.status(403).json({ error: collectionError });
      }
      const assessmentResult = await client.query(
        `SELECT assessment.id, assessment.total_tax_payable,
                assessment.calculation_snapshot,
                category.name AS tax_category
         FROM tax_assessments assessment
         LEFT JOIN tax_categories category ON category.id = assessment.tax_category_id
         WHERE assessment.taxpayer_id = $1
           AND assessment.assessment_status = 'assessed'
         ORDER BY assessment.created_at DESC
         LIMIT 1 FOR UPDATE OF assessment`,
        [req.taxpayer.id],
      );
      const assessment = assessmentResult.rows[0];
      if (!assessment) {
        await client.query("ROLLBACK");
        transactionStarted = false;
        return res.status(409).json({
          error: "No approved tax assessment is available for this taxpayer.",
        });
      }
      const pendingOnlinePayment = await client.query(
        `SELECT 1 FROM payment_intents
         WHERE assessment_id = $1 AND status = 'pending' LIMIT 1`,
        [assessment.id],
      );
      const pendingTransfer = await client.query(
        `SELECT 1 FROM bank_transfer_submissions
         WHERE assessment_id = $1 AND status = 'pending' LIMIT 1`,
        [assessment.id],
      );
      if (pendingOnlinePayment.rowCount || pendingTransfer.rowCount) {
        await client.query("ROLLBACK");
        transactionStarted = false;
        return res.status(409).json({
          error: "A payment is already pending for this assessment. Check its status before submitting another transfer.",
        });
      }
      const balanceState = await getAssessmentBalance(
        client,
        assessment,
        runtime,
      );
      if (transfer.amount > balanceState.outstandingBalance) {
        await client.query("ROLLBACK");
        transactionStarted = false;
        return res.status(400).json({
          error: `Transfer exceeds the outstanding balance of ${balanceState.outstandingBalance.toFixed(2)} ETB.`,
        });
      }
      const txRef = `bank-${crypto.randomUUID()}`;
      await client.query(
        `INSERT INTO bank_transfer_submissions
           (id, tx_ref, taxpayer_id, assessment_id, tax_category, institution_id,
            institution_name, account_name_snapshot, account_number_snapshot,
            amount, transfer_reference, proof_image, proof_content_type)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
        [
          crypto.randomUUID(),
          txRef,
          req.taxpayer.id,
          assessment.id,
          assessment.tax_category || "Uncategorized",
          transfer.account.id,
          transfer.account.name,
          transfer.account.accountName,
          transfer.account.accountNumber,
          transfer.amount,
          transfer.transferReference,
          req.file.buffer,
          proofContentType,
        ],
      );
      await client.query("COMMIT");
      transactionStarted = false;
      return res.status(201).json({ txRef, status: "pending" });
    } catch (error) {
      if (transactionStarted) await client.query("ROLLBACK");
      if (error.code === "23505") {
        return res.status(409).json({
          error: "A payment is already pending or this transfer reference was already submitted.",
        });
      }
      throw error;
    } finally {
      client.release();
    }
  }),
);

function getChapaCallbackUrls(txRef) {
  const configuredOrigin =
    process.env.PUBLIC_ORIGIN || `http://localhost:${port}`;
  const parsedOrigin = new URL(configuredOrigin);
  if (
    !["http:", "https:"].includes(parsedOrigin.protocol) ||
    (isProduction && parsedOrigin.protocol !== "https:") ||
    parsedOrigin.username ||
    parsedOrigin.password
  ) {
    const error = new Error(
      "PUBLIC_ORIGIN must be a valid origin and use HTTPS in production.",
    );
    error.status = 503;
    throw error;
  }
  const origin = parsedOrigin.origin;
  const callbackUrl = new URL("/api/chapa/callback", origin);
  callbackUrl.searchParams.set("tx_ref", txRef);
  const returnUrl = new URL("/api/chapa/return", origin);
  returnUrl.searchParams.set("tx_ref", txRef);
  return { callbackUrl: callbackUrl.href, returnUrl: returnUrl.href };
}

function getArifpayCallbackUrls(txRef) {
  const configuredOrigin =
    process.env.PUBLIC_ORIGIN || `http://localhost:${port}`;
  const parsedOrigin = new URL(configuredOrigin);
  if (
    !["http:", "https:"].includes(parsedOrigin.protocol) ||
    (isProduction && parsedOrigin.protocol !== "https:") ||
    parsedOrigin.username ||
    parsedOrigin.password
  ) {
    const error = new Error(
      "PUBLIC_ORIGIN must be a valid origin and use HTTPS in production.",
    );
    error.status = 503;
    throw error;
  }
  const origin = parsedOrigin.origin;
  const notifyUrl = new URL("/api/arifpay/notification", origin);
  notifyUrl.searchParams.set("tx_ref", txRef);
  const successUrl = new URL("/api/arifpay/return", origin);
  successUrl.searchParams.set("tx_ref", txRef);
  const cancelUrl = new URL("/api/arifpay/return", origin);
  cancelUrl.searchParams.set("tx_ref", txRef);
  return {
    notifyUrl: notifyUrl.href,
    successUrl: successUrl.href,
    cancelUrl: cancelUrl.href,
  };
}

function getActivePaymentGateway() {
  return {
    ready: false,
    configurationError:
      "Online checkout is disabled. Submit a bank or wallet transfer for Finance review.",
  };
}

async function verifyAndSettlePayment(txRef, expectedProvider = null) {
  const intentResult = await pool.query(
    `SELECT id, tx_ref, taxpayer_id, assessment_id, tax_category,
            amount, mode, status, collection_id, payment_provider,
            provider_session_id, provider_credential_encrypted
     FROM payment_intents
     WHERE tx_ref = $1`,
    [txRef],
  );
  const intent = intentResult.rows[0];
  if (!intent) {
    const error = new Error("Payment reference was not found.");
    error.status = 404;
    throw error;
  }
  if (expectedProvider && intent.payment_provider !== expectedProvider) {
    const error = new Error("Payment reference was not found.");
    error.status = 404;
    throw error;
  }
  if (intent.status === "successful") {
    return {
      status: intent.status,
      txRef: intent.tx_ref,
      receiptId: intent.collection_id,
    };
  }
  if (intent.status === "failed") {
    return {
      status: intent.status,
      txRef: intent.tx_ref,
      receiptId: intent.collection_id,
    };
  }

  let verified;
  if (intent.payment_provider === "arifpay") {
    const settings = await readArifpaySettings();
    const config = arifpayConfiguration(settings);
    if (
      !config.encryptionKeyConfigured ||
      !intent.provider_session_id ||
      !intent.provider_credential_encrypted
    ) {
      const error = new Error(
        config.configurationError ||
          "ArifPay session details are not available for verification.",
      );
      error.status = 503;
      throw error;
    }
    const session = await fetchArifpayCheckout({
      apiKey: decryptSecret(
        intent.provider_credential_encrypted,
        process.env.ARIFPAY_ENCRYPTION_KEY,
      ),
      mode: intent.mode === "test" ? "sandbox" : "live",
      sessionId: intent.provider_session_id,
    });
    verified = validateArifpaySession(session, {
      sessionId: intent.provider_session_id,
      amount: Number(intent.amount),
      mode: intent.mode === "test" ? "sandbox" : "live",
    });
  } else {
    const config = getChapaConfiguration();
    if (!config.secretKey) {
      const error = new Error(
        "Chapa verification credentials are not configured.",
      );
      error.status = 503;
      throw error;
    }
    const verification = await verifyChapaTransaction({
      secretKey: config.secretKey,
      txRef: intent.tx_ref,
    });
    verified = validateVerifiedTransaction(verification, {
      txRef: intent.tx_ref,
      amount: Number(intent.amount),
      mode: intent.mode,
    });
  }
  if (verified.status === "pending") {
    await pool.query(
      `UPDATE payment_intents SET updated_at = NOW()
       WHERE id = $1 AND status = 'pending'`,
      [intent.id],
    );
    const latest = await pool.query(
      "SELECT status, collection_id FROM payment_intents WHERE id = $1",
      [intent.id],
    );
    return {
      status: latest.rows[0].status,
      txRef: intent.tx_ref,
      receiptId: latest.rows[0].collection_id,
    };
  }
  if (verified.status === "failed") {
    const { rows } = await pool.query(
      `UPDATE payment_intents
       SET status = 'failed', checkout_url_encrypted = NULL,
           provider_credential_encrypted = NULL,
           updated_at = NOW(), verified_at = NOW()
       WHERE id = $1 AND status <> 'successful'
       RETURNING status, collection_id`,
      [intent.id],
    );
    const latest = rows[0] || (
      await pool.query(
        "SELECT status, collection_id FROM payment_intents WHERE id = $1",
        [intent.id],
      )
    ).rows[0];
    return {
      status: latest.status,
      txRef: intent.tx_ref,
      receiptId: latest.collection_id,
    };
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const lockedIntentResult = await client.query(
      `SELECT id, tx_ref, taxpayer_id, assessment_id, tax_category,
              amount, status, collection_id, payment_provider
       FROM payment_intents
       WHERE id = $1
       FOR UPDATE`,
      [intent.id],
    );
    const lockedIntent = lockedIntentResult.rows[0];
    if (!lockedIntent) {
      const error = new Error("Payment intent was not found.");
      error.status = 404;
      throw error;
    }
    if (lockedIntent.status === "successful") {
      await client.query("COMMIT");
      return {
        status: lockedIntent.status,
        txRef: lockedIntent.tx_ref,
        receiptId: lockedIntent.collection_id,
      };
    }

    const assessmentResult = await client.query(
      `SELECT assessment.id, assessment.total_tax_payable,
              assessment.calculation_snapshot,
              category.name AS tax_category
       FROM tax_assessments assessment
       LEFT JOIN tax_categories category ON category.id = assessment.tax_category_id
       WHERE assessment.id = $1 AND assessment.taxpayer_id = $2
       FOR UPDATE OF assessment`,
      [lockedIntent.assessment_id, lockedIntent.taxpayer_id],
    );
    const assessment = assessmentResult.rows[0];
    if (!assessment) {
      const error = new Error("The tax assessment for this payment is unavailable.");
      error.status = 409;
      throw error;
    }
    const runtime = await getTaxCollectionRuntime(client);
    const balanceState = await getAssessmentBalance(client, assessment, runtime);
    const amount = Number(lockedIntent.amount);
    const penaltyAmount =
      Math.round(Math.min(amount, balanceState.penaltyOutstanding) * 100) / 100;
    const principalAmount = Math.round((amount - penaltyAmount) * 100) / 100;
    const collectionResult = await client.query(
      `INSERT INTO tax_collections
         (taxpayer_id, assessment_id, tax_category, amount,
          principal_amount, penalty_amount, payment_method, collected_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,NULL)
       RETURNING id`,
      [
        lockedIntent.taxpayer_id,
        lockedIntent.assessment_id,
        assessment.tax_category || lockedIntent.tax_category,
        amount,
        principalAmount,
        penaltyAmount,
        lockedIntent.payment_provider === "arifpay" ? "ArifPay" : "Chapa",
      ],
    );
    const collectionId = collectionResult.rows[0].id;
    await client.query(
      `UPDATE payment_intents
       SET status = 'successful', provider_reference = $1, collection_id = $2,
           checkout_url_encrypted = NULL, provider_credential_encrypted = NULL,
           verified_at = NOW(), updated_at = NOW()
       WHERE id = $3`,
      [verified.reference, collectionId, lockedIntent.id],
    );
    await client.query("COMMIT");
    return {
      status: "successful",
      txRef: lockedIntent.tx_ref,
      receiptId: collectionId,
    };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

app.post(
  "/api/taxpayer/payment",
  requireTaxpayer,
  paymentAttemptLimiter,
  asyncRoute(async (req, res) => {
    const body = req.body || {};
    const amount =
      Math.round((Number(body.amount) + Number.EPSILON) * 100) / 100;
    if (!Number.isFinite(amount) || amount <= 0) {
      return res.status(400).json({ error: "Enter a valid payment amount." });
    }
    const gateway = getActivePaymentGateway();
    if (!gateway.ready) {
      return res.status(410).json({
        error:
          gateway.configurationError ||
          "Online checkout is disabled. Submit a bank or wallet transfer for Finance review.",
      });
    }
    const depositAccount = await readDepositAccount();
    if (gateway.provider === "chapa" && !depositAccount.accountNumber) {
      return res.status(409).json({
        error: "The central CBE deposit account has not been configured by Finance.",
      });
    }
    const client = await pool.connect();
    let txRef;
    let paymentIntentId;
    let transactionStarted = false;
    try {
      await client.query("BEGIN");
      transactionStarted = true;
      const runtime = await getTaxCollectionRuntime(client);
      const collectionError = getCollectionPaymentError(runtime);
      if (collectionError) {
        await client.query("ROLLBACK");
        transactionStarted = false;
        return res.status(403).json({ error: collectionError });
      }
      const taxpayerResult = await client.query(
        `SELECT id, tax_category, owner_name FROM taxpayers WHERE id = $1`,
        [req.taxpayer.id],
      );
      const taxpayer = taxpayerResult.rows[0];
      if (!taxpayer) {
        await client.query("ROLLBACK");
        transactionStarted = false;
        return res.status(404).json({ error: "Taxpayer not found." });
      }
      const assessmentResult = await client.query(
        `SELECT assessment.id, assessment.total_tax_payable,
                assessment.calculation_snapshot,
                category.name AS tax_category
         FROM tax_assessments assessment
         LEFT JOIN tax_categories category ON category.id = assessment.tax_category_id
         WHERE assessment.taxpayer_id = $1
           AND assessment.assessment_status = 'assessed'
         ORDER BY assessment.created_at DESC
         LIMIT 1 FOR UPDATE OF assessment`,
        [req.taxpayer.id],
      );
      const assessment = assessmentResult.rows[0];
      if (!assessment) {
        await client.query("ROLLBACK");
        transactionStarted = false;
        return res.status(409).json({
          error: "No approved tax assessment is available for this taxpayer. Please contact the manager.",
        });
      }
      const pendingPayment = await client.query(
        `SELECT 1 FROM payment_intents
         WHERE assessment_id = $1 AND status = 'pending'
         LIMIT 1`,
        [assessment.id],
      );
      const pendingBankTransfer = await client.query(
        `SELECT 1 FROM bank_transfer_submissions
         WHERE assessment_id = $1 AND status = 'pending' LIMIT 1`,
        [assessment.id],
      );
      if (pendingPayment.rowCount || pendingBankTransfer.rowCount) {
        await client.query("ROLLBACK");
        transactionStarted = false;
        return res.status(409).json({
          error: "A payment is already pending for this assessment. Check its status before starting another payment.",
        });
      }
      const balanceState = await getAssessmentBalance(client, assessment, runtime);
      const balance = balanceState.outstandingBalance;
      if (amount > balance) {
        await client.query("ROLLBACK");
        transactionStarted = false;
        return res.status(400).json({
          error: `Payment exceeds the outstanding balance of ${balance.toFixed(2)} ETB.`,
        });
      }
      txRef = `sawla-${crypto.randomUUID()}`;
      paymentIntentId = crypto.randomUUID();
      await client.query(
        `INSERT INTO payment_intents
           (id, tx_ref, taxpayer_id, assessment_id, tax_category,
            amount, currency, mode, status, payment_provider)
         VALUES ($1,$2,$3,$4,$5,$6,'ETB',$7,'pending',$8)`,
        [
          paymentIntentId,
          txRef,
          req.taxpayer.id,
          assessment.id,
          assessment.tax_category || taxpayer.tax_category,
          amount,
          gateway.providerMode,
          gateway.provider,
        ],
      );
      await client.query("COMMIT");
      transactionStarted = false;
    } catch (error) {
      if (transactionStarted) await client.query("ROLLBACK");
      if (error.code === "23505") {
        return res.status(409).json({
          error: "A payment is already pending for this assessment.",
        });
      }
      throw error;
    } finally {
      client.release();
    }
    let checkoutUrl;
    try {
      let encryptedCheckoutUrl;
      let providerSessionId = null;
      let encryptedProviderCredential = null;
      if (gateway.provider === "arifpay") {
        const urls = getArifpayCallbackUrls(txRef);
        const session = await initializeArifpayCheckout({
          apiKey: gateway.apiKey,
          mode: gateway.mode,
          amount,
          txRef,
          ...urls,
        });
        checkoutUrl = session.checkoutUrl;
        providerSessionId = session.sessionId;
        encryptedCheckoutUrl = encryptSecret(
          checkoutUrl,
          process.env.ARIFPAY_ENCRYPTION_KEY,
        );
        encryptedProviderCredential = encryptSecret(
          gateway.apiKey,
          process.env.ARIFPAY_ENCRYPTION_KEY,
        );
      } else {
        const { callbackUrl, returnUrl } = getChapaCallbackUrls(txRef);
        checkoutUrl = await initializeChapaTransaction({
          secretKey: gateway.secretKey,
          amount,
          txRef,
          callbackUrl,
          returnUrl,
          customerName: req.taxpayer.owner_name,
        });
        encryptedCheckoutUrl = encryptCheckoutUrl(
          checkoutUrl,
          gateway.encryptionKey,
        );
      }
      const savedIntent = await pool.query(
        `UPDATE payment_intents
         SET checkout_url_encrypted = $1, provider_session_id = $2,
             provider_credential_encrypted = $3, updated_at = NOW()
         WHERE id = $4 AND status = 'pending'
         RETURNING id`,
        [
          encryptedCheckoutUrl,
          providerSessionId,
          encryptedProviderCredential,
          paymentIntentId,
        ],
      );
      if (!savedIntent.rowCount) {
        throw new Error("The payment checkout details could not be saved.");
      }
    } catch (error) {
      await pool.query(
        `UPDATE payment_intents
         SET status = 'failed', checkout_url_encrypted = NULL,
             provider_credential_encrypted = NULL, updated_at = NOW()
         WHERE id = $1 AND status = 'pending'`,
        [paymentIntentId],
      );
      throw error;
    }
    return res.status(201).json({
      txRef,
      status: "pending",
      checkoutUrl,
      provider: gateway.provider,
      mode: gateway.mode,
    });
  }),
);

app.get(
  "/api/chapa/callback",
  paymentVerificationLimiter,
  asyncRoute(async (req, res) => {
    const txRef = String(req.query.tx_ref || "");
    if (!/^[a-zA-Z0-9._-]{1,100}$/.test(txRef)) {
      return res.status(400).json({ error: "Invalid Chapa transaction reference." });
    }
    const payment = await verifyAndSettlePayment(txRef, "chapa");
    return res.json({ status: payment.status });
  }),
);

app.post(
  "/api/chapa/callback",
  paymentVerificationLimiter,
  asyncRoute(async (req, res) => {
    const txRef = String(req.query.tx_ref || (req.body || {}).tx_ref || "");
    if (!/^[a-zA-Z0-9._-]{1,100}$/.test(txRef)) {
      return res.status(400).json({ error: "Invalid Chapa transaction reference." });
    }
    const payment = await verifyAndSettlePayment(txRef, "chapa");
    return res.json({ status: payment.status });
  }),
);

app.get(
  "/api/chapa/return",
  paymentVerificationLimiter,
  asyncRoute(async (req, res) => {
    const txRef = String(req.query.tx_ref || "");
    if (!/^[a-zA-Z0-9._-]{1,100}$/.test(txRef)) {
      return res.status(400).send("Invalid Chapa transaction reference.");
    }
    const payment = await verifyAndSettlePayment(txRef, "chapa");
    const returnUrl = new URL("/", process.env.PUBLIC_ORIGIN || `http://localhost:${port}`);
    returnUrl.searchParams.set("chapa_tx_ref", txRef);
    returnUrl.searchParams.set("chapa_status", payment.status);
    return res.redirect(returnUrl.href);
  }),
);

app.get(
  "/api/arifpay/return",
  paymentVerificationLimiter,
  asyncRoute(async (req, res) => {
    const txRef = String(req.query.tx_ref || "");
    if (!/^[a-zA-Z0-9._-]{1,100}$/.test(txRef)) {
      return res.status(400).send("Invalid ArifPay transaction reference.");
    }
    const payment = await verifyAndSettlePayment(txRef, "arifpay");
    const returnUrl = new URL(
      "/",
      process.env.PUBLIC_ORIGIN || `http://localhost:${port}`,
    );
    returnUrl.searchParams.set("arifpay_tx_ref", txRef);
    returnUrl.searchParams.set("arifpay_status", payment.status);
    return res.redirect(returnUrl.href);
  }),
);

app.post(
  "/api/arifpay/notification",
  paymentVerificationLimiter,
  asyncRoute(async (req, res) => {
    const body = req.body || {};
    let txRef = String(req.query.tx_ref || body.tx_ref || "");
    if (!txRef) {
      const sessionId = String(
        body.sessionId ||
          body.session_id ||
          body.uuid ||
          body.data?.sessionId ||
          body.data?.uuid ||
          "",
      );
      if (!sessionId || sessionId.length > 120) {
        return res.status(400).json({ error: "Invalid ArifPay notification." });
      }
      const intentResult = await pool.query(
        `SELECT tx_ref FROM payment_intents
         WHERE payment_provider = 'arifpay' AND provider_session_id = $1`,
        [sessionId],
      );
      txRef = intentResult.rows[0]?.tx_ref || "";
    }
    if (!/^[a-zA-Z0-9._-]{1,100}$/.test(txRef)) {
      return res.status(404).json({ error: "Payment reference was not found." });
    }
    const payment = await verifyAndSettlePayment(txRef, "arifpay");
    return res.json({ status: payment.status });
  }),
);

app.get(
  "/api/taxpayer/payments/:txRef/checkout",
  requireTaxpayer,
  paymentVerificationLimiter,
  asyncRoute(async (req, res) => {
    if (!/^[a-zA-Z0-9._-]{1,100}$/.test(req.params.txRef)) {
      return res.status(400).json({ error: "Invalid payment reference." });
    }
    const { rows } = await pool.query(
      `SELECT status, checkout_url_encrypted, payment_provider
       FROM payment_intents
       WHERE tx_ref = $1 AND taxpayer_id = $2`,
      [req.params.txRef, req.taxpayer.id],
    );
    const intent = rows[0];
    if (!intent) {
      return res.status(404).json({ error: "Payment reference was not found." });
    }
    if (intent.status !== "pending" || !intent.checkout_url_encrypted) {
      return res.status(409).json({ error: "This payment is not available for checkout." });
    }
    let checkoutUrl;
    if (intent.payment_provider === "arifpay") {
      checkoutUrl = validateArifpayCheckoutUrl(
        decryptSecret(
          intent.checkout_url_encrypted,
          process.env.ARIFPAY_ENCRYPTION_KEY,
        ),
      );
    } else {
      const config = getChapaConfiguration();
      checkoutUrl = decryptCheckoutUrl(
        intent.checkout_url_encrypted,
        config.encryptionKey,
      );
      let parsedCheckoutUrl;
      try {
        parsedCheckoutUrl = new URL(checkoutUrl);
      } catch {
        const error = new Error("The saved Chapa checkout link is invalid.");
        error.status = 503;
        throw error;
      }
      if (
        parsedCheckoutUrl.protocol !== "https:" ||
        parsedCheckoutUrl.hostname !== "checkout.chapa.co"
      ) {
        const error = new Error("The saved Chapa checkout link is invalid.");
        error.status = 503;
        throw error;
      }
    }
    return res.redirect(checkoutUrl);
  }),
);

app.get(
  "/api/taxpayer/payments/:txRef/status",
  requireTaxpayer,
  paymentVerificationLimiter,
  asyncRoute(async (req, res) => {
    if (!/^[a-zA-Z0-9._-]{1,100}$/.test(req.params.txRef)) {
      return res.status(400).json({ error: "Invalid payment reference." });
    }
    const ownedIntent = await pool.query(
      `SELECT 1 FROM payment_intents
       WHERE tx_ref = $1 AND taxpayer_id = $2`,
      [req.params.txRef, req.taxpayer.id],
    );
    if (!ownedIntent.rowCount) {
      return res.status(404).json({ error: "Payment reference was not found." });
    }
    const payment = await verifyAndSettlePayment(req.params.txRef);
    return res.json(payment);
  }),
);

app.post(
  "/api/chapa/webhook",
  paymentVerificationLimiter,
  asyncRoute(async (req, res) => {
    const config = getChapaConfiguration();
    if (!config.webhookSecretConfigured) {
      return res.status(503).json({ error: "Chapa webhook verification is not configured." });
    }
    if (
      !verifyChapaWebhookSignature({
        body: req.body,
        headers: req.headers,
        secret: config.webhookSecret,
      })
    ) {
      return res.status(401).json({ error: "Invalid Chapa webhook signature." });
    }
    const txRef = String((req.body || {}).tx_ref || "");
    if (!/^[a-zA-Z0-9._-]{1,100}$/.test(txRef)) {
      return res.status(400).json({ error: "Invalid Chapa transaction reference." });
    }
    const payment = await verifyAndSettlePayment(txRef, "chapa");
    return res.json({ status: payment.status });
  }),
);

app.post(
  "/api/taxpayer/logout",
  asyncRoute(async (req, res) => {
    if (req.session.taxpayerId) {
      await new Promise((resolve, reject) =>
        req.session.destroy((error) => (error ? reject(error) : resolve())),
      );
    }
    return res.json({ success: true });
  }),
);

function localizeStandaloneDocument(req, res, next) {
  if (!["am", "gofigna"].includes(req.query.lang)) return next();

  const send = res.send.bind(res);
  res.send = (html) => {
    if (typeof html !== "string") return send(html);
    const scripts =
      '<script src="/translations.js" defer></script><script src="/document-language.js" defer></script>';
    return send(html.replace("</body>", `${scripts}</body>`));
  };
  next();
}

app.get(
  "/api/taxpayer/license",
  requireTaxpayer,
  localizeStandaloneDocument,
  asyncRoute(async (req, res) => {
    const { rows } = await pool.query(
      `SELECT taxpayer.organization_name, taxpayer.owner_name,
              taxpayer.tin_number, taxpayer.license_number,
              taxpayer.tax_category, taxpayer.phone, taxpayer.address,
              taxpayer.photo_path, taxpayer.nationality, taxpayer.kebele,
              kebele.name AS kebele_name
       FROM taxpayers taxpayer
       LEFT JOIN tax_kebeles kebele ON kebele.id = taxpayer.kebele_id
       WHERE taxpayer.id = $1`,
      [req.taxpayer.id],
    );
    res.set("Cache-Control", "no-store");
    res.type("html").send(await createTaxpayerLicenseCard(rows[0]));
  }),
);

app.get(
  "/api/taxpayers/:id/license-card",
  requireRoles([
    "registrar_officer",
    "tax_assessment_officer",
    "manager",
    "system_administrator",
  ]),
  localizeStandaloneDocument,
  asyncRoute(async (req, res) => {
    if (!/^\d+$/.test(req.params.id)) return res.status(400).send("Invalid taxpayer.");
    const { rows } = await pool.query(
      `SELECT taxpayer.organization_name, taxpayer.owner_name,
              taxpayer.tin_number, taxpayer.license_number,
              taxpayer.tax_category, taxpayer.phone, taxpayer.address,
              taxpayer.photo_path, taxpayer.nationality, taxpayer.kebele,
              kebele.name AS kebele_name
       FROM taxpayers taxpayer
       LEFT JOIN tax_kebeles kebele ON kebele.id = taxpayer.kebele_id
       WHERE taxpayer.id = $1`,
      [req.params.id],
    );
    const taxpayer = rows[0];
    if (!taxpayer) return res.status(404).send("Taxpayer not found.");
    res.set("Cache-Control", "no-store");
    res.type("html").send(await createTaxpayerLicenseCard(taxpayer));
  }),
);

app.get(
  "/api/taxpayer/receipt/:id",
  requireTaxpayer,
  localizeStandaloneDocument,
  asyncRoute(async (req, res) => {
    if (!/^\d+$/.test(req.params.id)) return res.status(400).send("Invalid receipt.");
    const { rows } = await pool.query(
      `SELECT c.id, c.tax_category, c.amount, c.payment_method, c.collected_at,
              t.organization_name, t.owner_name, t.tin_number, t.photo_path, t.license_number
       FROM tax_collections c
       JOIN taxpayers t ON t.id = c.taxpayer_id
       WHERE c.id = $1 AND c.taxpayer_id = $2`,
      [req.params.id, req.taxpayer.id],
    );
    const payment = rows[0];
    if (!payment) return res.status(404).send("Receipt not found.");
    const escapeHtml = (value) =>
      String(value || "")
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;");
    const photo = payment.photo_path
      ? `<img src="${escapeHtml(payment.photo_path)}" alt="Taxpayer photo">`
      : "";
    res.type("html").send(`<!doctype html><html><head><meta charset="utf-8"><title>Payment Receipt</title><style>*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;background:#edf3ef;font-family:Segoe UI,Arial,sans-serif}.receipt{width:460px;padding:24px;border-radius:16px;background:#fff;box-shadow:0 12px 30px #10251c30}.head{text-align:center;border-bottom:2px solid #14532d;padding-bottom:14px}.head h1{margin:0;font-size:20px}.photo{width:86px;height:86px;margin:14px auto;border:3px solid #e9f0ec;border-radius:12px;overflow:hidden}.photo img{width:100%;height:100%;object-fit:cover}.row{display:flex;justify-content:space-between;gap:15px;margin:8px 0;font-size:12px}.amount{text-align:center;margin-top:16px;padding:14px;border-radius:10px;background:#ecfdf3;color:#14532d;font-size:22px;font-weight:800}@media print{body{background:#fff}.receipt{box-shadow:none}}</style></head><body><article class="receipt"><div class="head"><h1>South Ethiopia Gofa Zone Sawla City Administration Mehal Ketema Kebele Tax Center</h1><span>Official Payment Receipt</span></div><div class="photo">${photo}</div><div class="row"><b>Receipt</b><span>#${escapeHtml(payment.id)}</span></div><div class="row"><b>Organization</b><span>${escapeHtml(payment.organization_name)}</span></div><div class="row"><b>Owner</b><span>${escapeHtml(payment.owner_name)}</span></div><div class="row"><b>TIN</b><span>${escapeHtml(payment.tin_number)}</span></div><div class="row"><b>License</b><span>${escapeHtml(payment.license_number)}</span></div><div class="row"><b>Tax category</b><span>${escapeHtml(payment.tax_category)}</span></div><div class="row"><b>Payment method</b><span>${escapeHtml(payment.payment_method)}</span></div><div class="row"><b>Date</b><span>${escapeHtml(new Date(payment.collected_at).toLocaleString())}</span></div><div class="amount">${Number(payment.amount).toLocaleString()} ETB</div></article></body></html>`);
  }),
);

app.get(
  "/api/taxpayer/clearance-certificate",
  requireTaxpayer,
  localizeStandaloneDocument,
  asyncRoute(async (req, res) => {
    const taxpayerResult = await pool.query(
      `SELECT organization_name, owner_name, tin_number, license_number,
              tax_category, phone, kebele, address, photo_path,
               profile_photo_data, profile_photo_mime
       FROM taxpayers
       WHERE id = $1`,
      [req.taxpayer.id],
    );
    const taxpayer = taxpayerResult.rows[0];
    if (!taxpayer) return res.status(404).send("Taxpayer not found.");

    const assessmentResult = await pool.query(
      `SELECT assessment.*,
              category.name AS tax_category
       FROM tax_assessments assessment
       LEFT JOIN tax_categories category ON category.id = assessment.tax_category_id
       WHERE assessment.taxpayer_id = $1
         AND assessment.assessment_status = 'assessed'
       ORDER BY assessment.created_at DESC
       LIMIT 1`,
      [req.taxpayer.id],
    );
    const assessment = assessmentResult.rows[0];
    if (!assessment) {
      return res.status(409).send("No assessed tax account is available for clearance.");
    }

    const runtime = await getTaxCollectionRuntime(pool);
    const balanceState = await getAssessmentBalance(pool, assessment, runtime);
    if (balanceState.outstandingBalance > 0) {
      return res.status(409).send(
        `The outstanding balance must be paid before a clearance certificate can be issued (${balanceState.outstandingBalance.toFixed(2)} ETB remains).`,
      );
    }

    const escapeHtml = (value) =>
      String(value || "")
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;")
        .replaceAll('"', "&quot;")
        .replaceAll("'", "&#39;");
    const issuedAt = new Date();
    const certificateNumber =
      `STC-${assessment.id}-${issuedAt.toISOString().slice(0, 10).replaceAll("-", "")}`;
    const qrCodeDataUrl = await QRCode.toDataURL(
      JSON.stringify({
        type: "የግብር እዳ ክፍያ ማረጋገጫ",
        certificateNumber,
        issuer: "የሳውላ ከተማ አስተዳደር፣ መሐል ከተማ ቀበሌ የግብር ማዕከል",
      }),
      {
        errorCorrectionLevel: "M",
        margin: 1,
        width: 180,
        color: { dark: "#19352a", light: "#ffffff" },
      },
    );
    const formatEtb = (amount) =>
      `${new Intl.NumberFormat("am-ET", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      }).format(Number(amount) || 0)} ብር`;
    const assessmentPeriods = {
      annual: "ዓመታዊ",
      half_year: "ግማሽ ዓመት",
      quarter_year: "የሩብ ዓመት",
    };
    const effectiveDate = String(
      assessment.assessment_effective_date || "",
    ).slice(0, 10);
    const issuedDate = new Intl.DateTimeFormat("am-ET", {
      dateStyle: "long",
      timeStyle: "short",
      timeZone: "Africa/Addis_Ababa",
    }).format(issuedAt);
    const legacyPhoto = legacyTaxpayerPhotoInfo(taxpayer.photo_path);
    let legacyPhotoData = null;
    if (!taxpayer.profile_photo_data && legacyPhoto) {
      try {
        legacyPhotoData = await fs.promises.readFile(legacyPhoto.filePath);
      } catch (error) {
        if (error.code !== "ENOENT") throw error;
      }
    }
    const photoData = taxpayer.profile_photo_data || legacyPhotoData;
    const photoMime =
      taxpayer.profile_photo_mime || legacyPhoto?.mime || "image/jpeg";
    const taxpayerPhoto = photoData
      ? `<img src="data:${escapeHtml(photoMime)};base64,${Buffer.from(photoData).toString("base64")}" alt="የግብር ከፋይ ፎቶ">`
      : `<span class="photo-placeholder">ፎቶ አልተገኘም</span>`;
    const totalPayable =
      Number(assessment.total_tax_payable || 0) + balanceState.penaltyAmount;
    const periodLabel =
      assessmentPeriods[assessment.assessment_period] ||
      "አልተመዘገበም";
    const assessmentDate = effectiveDate || "አልተመዘገበም";
    const taxCategoryNames = {
      Trade: "ንግድ",
      "Food and Beverage": "ምግብና መጠጥ",
      Services: "አገልግሎት",
      Manufacturing: "ማምረት",
      Other: "ሌላ",
    };
    const taxCategoryName = assessment.tax_category || taxpayer.tax_category;
    const taxCategory = taxCategoryNames[taxCategoryName] || taxCategoryName;
    res.type("html").send(`<!doctype html>
<html lang="am">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>የግብር እዳ ክፍያ ማረጋገጫ - ${escapeHtml(taxpayer.organization_name)}</title>
  <style>
    *{box-sizing:border-box}
    body{margin:0;padding:32px;background:#edf2ee;color:#19352a;font-family:"Nyala","Segoe UI",Arial,sans-serif}
    .certificate{position:relative;max-width:1100px;margin:0 auto;padding:38px 48px;border:8px double #286344;background:#fff;box-shadow:0 18px 48px #10251c24}
    .certificate:before{position:absolute;inset:7px;border:1px solid #d3e2d7;content:"";pointer-events:none}
    .header{position:relative;display:grid;grid-template-columns:100px 1fr auto;align-items:center;gap:22px;padding-bottom:22px;border-bottom:2px solid #286344}
    .logo{display:grid;width:92px;height:92px;place-items:center;border:1px solid #dbe7de;border-radius:50%;background:#fff}
    .logo img{width:78px;height:78px;object-fit:contain}
    .authority{display:grid;gap:4px}
    .authority .region{color:#527360;font-size:12px;font-weight:700;letter-spacing:.08em;text-transform:uppercase}
    .authority strong{color:#14532d;font-family:Georgia,serif;font-size:22px}
    .authority span:last-child{color:#52675a;font-size:13px}
    .document-label{margin-top:8px;color:#8a6a2f;font-size:10px;font-weight:800;letter-spacing:.16em}
    .certificate-number{max-width:190px;text-align:right}
    .certificate-number span,.meta-label{display:block;margin-bottom:5px;color:#64736a;font-size:10px;font-weight:800;letter-spacing:.08em;text-transform:uppercase}
    .certificate-number strong{color:#19352a;font-size:13px;overflow-wrap:anywhere}
    .title{text-align:center}
    .eyebrow{margin:25px 0 7px;color:#8a6a2f;font-size:11px;font-weight:800;letter-spacing:.2em;text-transform:uppercase}
    h1{margin:0;color:#14532d;font-family:Georgia,serif;font-size:38px;letter-spacing:.02em}
    .intro{max-width:780px;margin:14px auto 24px;color:#52675a;font-size:14px;line-height:1.7;text-align:center}
    .profile{display:grid;grid-template-columns:104px 1fr auto;align-items:center;gap:20px;margin:0 0 22px;padding:17px;border:1px solid #dce8df;border-radius:12px;background:#f8fbf9}
    .profile-photo{width:90px;height:120px;display:grid;place-items:center;overflow:hidden;border:3px solid #fff;border-radius:8px;background:#e8f0ea;box-shadow:0 0 0 1px #cfddd2}
    .profile-photo img{width:100%;height:100%;object-fit:cover}
    .photo-placeholder{padding:8px;color:#64736a;font-size:11px;text-align:center}
    .identity h2{margin:0 0 7px;color:#19352a;font-size:21px;overflow-wrap:anywhere}
    .identity p{margin:5px 0;color:#52675a;font-size:13px}
    .identity b{color:#334c3d}
    .status{min-width:170px;padding:13px 15px;border:1px solid #b9ddc3;border-radius:10px;background:#ecfdf3;color:#14532d;text-align:center}
    .status span{display:block;font-size:9px;font-weight:800;letter-spacing:.14em;text-transform:uppercase}
    .status strong{display:block;margin:5px 0;font-size:18px;letter-spacing:.04em}
    .status small{font-size:10px}
    .section-title{margin:22px 0 10px;color:#14532d;font-family:Georgia,serif;font-size:17px}
    .details{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:9px}
    .detail{min-height:61px;padding:11px 13px;border:1px solid #dce8df;border-radius:8px;background:#fff}
    .detail strong{display:block;color:#19352a;font-size:13px;line-height:1.45;overflow-wrap:anywhere}
    .financials{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin-top:10px}
    .financial{padding:14px;border:1px solid #dce8df;border-radius:9px;background:#f8fbf9}
    .financial strong{display:block;color:#19352a;font-size:18px}
    .financial.cleared{border-color:#b9ddc3;background:#ecfdf3}
    .financial.cleared strong{color:#14532d}
    .footer{display:grid;grid-template-columns:repeat(3,minmax(0,1fr)) 120px;align-items:center;gap:20px;margin-top:28px;padding-top:15px;border-top:1px solid #dce8df;color:#52675a;font-size:11px;line-height:1.6}
    .footer strong{color:#19352a}
    .note{margin-top:15px;color:#718077;font-size:10px;text-align:center}
    .qr-footer{display:flex;align-items:center;justify-content:center;gap:14px;margin-top:12px;padding-top:12px;border-top:1px dashed #cbd9ce;text-align:left}
    .qr-footer img{display:block;width:82px;height:82px;image-rendering:pixelated}
    .qr-copy strong{display:block;margin-bottom:4px;color:#19352a;font-size:11px}
    .qr-copy span{display:block;max-width:250px;color:#64736a;font-size:10px;line-height:1.5}
    .stamp{width:112px;height:112px;display:grid;place-items:center;border:3px double #14532d;border-radius:50%;color:#14532d;font-size:9px;font-weight:800;line-height:1.2;text-align:center;transform:rotate(-5deg);opacity:0.9}
    .stamp-inner{display:grid;place-items:center;width:82px;height:82px;border:2px solid #14532d;border-radius:50%;font-size:8px;letter-spacing:.05em}
    .stamp-text{padding:4px;text-align:center}
    @media(max-width:700px){body{padding:10px}.certificate{padding:24px 18px;border-width:5px}.header{grid-template-columns:66px 1fr;gap:12px}.logo{width:62px;height:62px}.logo img{width:52px;height:52px}.authority strong{font-size:17px}.authority .region,.authority span:last-child{font-size:10px}.certificate-number{grid-column:1/-1;max-width:none;text-align:left}.eyebrow{margin-top:21px}h1{font-size:29px}.profile{grid-template-columns:76px 1fr;gap:12px;padding:12px}.profile-photo{width:72px;height:96px}.identity h2{font-size:17px}.status{grid-column:1/-1}.details{grid-template-columns:repeat(2,minmax(0,1fr))}.financials{grid-template-columns:1fr}.footer{grid-template-columns:1fr;gap:8px}.stamp{justify-self:center}.qr-footer{justify-content:flex-start}.qr-footer img{width:72px;height:72px}}
    @page{size:A4 landscape;margin:12mm}
    @media print{body{padding:0;background:#fff}.certificate{max-width:none;min-height:180mm;padding:30px 38px;border-radius:0;box-shadow:none;print-color-adjust:exact;-webkit-print-color-adjust:exact}.certificate:before{inset:6px}.footer{break-inside:avoid}}
  </style>
</head>
<body>
  <main class="certificate">
    <header class="header">
      <div class="logo"><img src="/assets/images/logo.png" alt="የሳውላ የግብር ማዕከል አርማ"></div>
      <div class="authority">
        <span class="region">የደቡብ ኢትዮጵያ ጎፋ ዞን</span>
        <strong>የሳውላ ከተማ አስተዳደር</strong>
        <span>መሐል ከተማ ቀበሌ የግብር ማዕከል</span>
        <span class="document-label">ይፋዊ የግብር ሰነድ</span>
      </div>
      <div class="certificate-number">
        <span>የሰርተፍኬት ቁጥር</span>
        <strong>${escapeHtml(certificateNumber)}</strong>
      </div>
    </header>
    <section class="title">
      <p class="eyebrow">የግብር ሂሳብ ሁኔታ</p>
      <h1>የግብር እዳ ክፍያ ማረጋገጫ</h1>
      <p class="intro">ይህ ሰርተፍኬት ከዚህ በታች የተገለጸው ግብር ከፋይ ለተጠቀሰው የግምገማ ዘመን የተጣለበትን ግብርና ተያያዥ ክፍያዎች ሙሉ በሙሉ መክፈሉን ያረጋግጣል።</p>
    </section>
    <section class="profile" aria-label="የግብር ከፋይ መለያ">
      <div class="profile-photo">${taxpayerPhoto}</div>
      <div class="identity">
        <span class="meta-label">የተመዘገበው ድርጅት</span>
        <h2>${escapeHtml(taxpayer.organization_name)}</h2>
        <p><b>የድርጅቱ ባለቤት / ግብር ከፋይ:</b> ${escapeHtml(taxpayer.owner_name)}</p>
        <p><b>የግብር ከፋይ መለያ ቁጥር:</b> ${escapeHtml(taxpayer.tin_number)}</p>
      </div>
      <div class="status">
        <span>የክፍያ ሁኔታ</span>
        <strong>ሙሉ በሙሉ ተከፍሏል</strong>
        <small>ቀሪ ዕዳ: 0.00 ብር</small>
      </div>
    </section>
    <h2 class="section-title">የግብር ከፋይ ዝርዝር</h2>
    <section class="details" aria-label="የግብር ከፋይ ዝርዝር">
      <div class="detail"><span class="meta-label">የንግድ ፈቃድ ቁጥር</span><strong>${escapeHtml(taxpayer.license_number || "አልተመዘገበም")}</strong></div>
      <div class="detail"><span class="meta-label">የግብር ዘርፍ</span><strong>${escapeHtml(taxCategory || "አልተመዘገበም")}</strong></div>
      <div class="detail"><span class="meta-label">ስልክ ቁጥር</span><strong>${escapeHtml(taxpayer.phone || "አልተመዘገበም")}</strong></div>
      <div class="detail"><span class="meta-label">ቀበሌ</span><strong>${escapeHtml(taxpayer.kebele || "አልተመዘገበም")}</strong></div>
      <div class="detail"><span class="meta-label">አድራሻ</span><strong>${escapeHtml(taxpayer.address || "አልተመዘገበም")}</strong></div>
      <div class="detail"><span class="meta-label">የግምገማ ዘመን</span><strong>${escapeHtml(periodLabel)}</strong></div>
      <div class="detail"><span class="meta-label">የግምገማ መጀመሪያ ቀን</span><strong>${escapeHtml(assessmentDate)}</strong></div>
    </section>
    <h2 class="section-title">የክፍያ ማጠቃለያ</h2>
    <section class="financials" aria-label="የክፍያ ማጠቃለያ">
      <div class="financial"><span class="meta-label">የተገመተ ጠቅላላ ግብር</span><strong>${escapeHtml(formatEtb(totalPayable))}</strong></div>
      <div class="financial"><span class="meta-label">የተከፈለ መጠን</span><strong>${escapeHtml(formatEtb(balanceState.amountPaid))}</strong></div>
      <div class="financial cleared"><span class="meta-label">ቀሪ ዕዳ</span><strong>0.00 ብር</strong></div>
    </section>
    <footer class="footer">
      <div><span class="meta-label">የተሰጠበት ቀን</span><strong>${escapeHtml(issuedDate)}</strong></div>
      <div><span class="meta-label">አውጪ ተቋም</span><strong>የሳውላ ከተማ አስተዳደር፣ መሐል ከተማ ቀበሌ የግብር ማዕከል</strong></div>
      <div><span class="meta-label">ማስታወሻ</span><strong>ይህ ሰርተፍኬት በተሰጠበት ቀን ያለውን የግብር ሂሳብ ሁኔታ ያሳያል።</strong></div>
      <div class="stamp" aria-label="የተቋሙ ማህተም">
        <div class="stamp-inner">
          <div class="stamp-text">የሳውላ ከተማ አስተዳደር<br>የግብር ማዕከል<br>ይፋዊ ማህተም</div>
        </div>
      </div>
    </footer>
    <section class="qr-footer" aria-label="የሰርተፍኬት የኪውአር ኮድ">
      <img src="${qrCodeDataUrl}" alt="የሰርተፍኬት ቁጥርና አውጪ ተቋም የያዘ የኪውአር ኮድ">
      <div class="qr-copy">
        <strong>የሰርተፍኬት ማጣቀሻ</strong>
        <span>ይህን ኮድ በመቃኘት የሰርተፍኬቱን ቁጥርና አውጪ ተቋም ይመልከቱ። ኮዱ የግብር ከፋዩን የግል መረጃ አይይዝም።</span>
      </div>
    </section>
  </main>
</body>
</html>`);
  }),
);

app.get("/api/admin/activity", requireSystemAdministrator, asyncRoute(async (_req, res) => {
  const { rows } = await pool.query(
    `SELECT log.id, log.action, log.target_username, account.username AS actor_username,
            log.created_at
     FROM admin_audit_log AS log
     LEFT JOIN admin_accounts AS account ON account.id = log.actor_id
     ORDER BY log.created_at DESC LIMIT 50`,
  );
  return res.json({ activity: rows });
}));

app.get(
  "/api/role/activity",
  requireAdmin,
  asyncRoute(async (req, res) => {
    const role = req.admin.role;
    let query;
    let params = [];
    if (role === "finance_officer") {
      query = `
        SELECT log.id, log.action, log.target_username, actor.username AS actor_username,
               actor.role AS actor_role, log.created_at
        FROM admin_audit_log log
        LEFT JOIN admin_accounts actor ON actor.id = log.actor_id
        WHERE log.action = 'payment_recorded' OR actor.role = 'finance_officer'
        ORDER BY log.created_at DESC LIMIT 100`;
    } else if (role === "registrar_officer") {
      query = `
        SELECT log.id, log.action, log.target_username, actor.username AS actor_username,
               actor.role AS actor_role, log.created_at
        FROM admin_audit_log log
        LEFT JOIN admin_accounts actor ON actor.id = log.actor_id
        WHERE log.action = 'taxpayer_registered' OR actor.role = 'registrar_officer'
        ORDER BY log.created_at DESC LIMIT 100`;
    } else if (role === "manager") {
      query = `
        SELECT log.id, log.action, log.target_username, actor.username AS actor_username,
               actor.role AS actor_role, log.created_at
        FROM admin_audit_log log
        LEFT JOIN admin_accounts actor ON actor.id = log.actor_id
        WHERE log.action IN (
          'tax_collection_enabled', 'tax_collection_disabled',
          'tax_collection_configured', 'attendance_started',
          'taxpayer_registered', 'payment_recorded'
        ) OR log.actor_id = $1
        ORDER BY log.created_at DESC LIMIT 100`;
      params = [req.admin.id];
    } else {
      query = `
        SELECT log.id, log.action, log.target_username, actor.username AS actor_username,
               actor.role AS actor_role, log.created_at
        FROM admin_audit_log log
        LEFT JOIN admin_accounts actor ON actor.id = log.actor_id
        ORDER BY log.created_at DESC LIMIT 100`;
    }
    const { rows } = await pool.query(query, params);
    return res.json({ activity: rows });
  }),
);

app.get(
  "/api/admin/accounts/:id/id-card",
  requireSystemAdministrator,
  localizeStandaloneDocument,
  asyncRoute(async (req, res) => {
    const accountId = req.params.id;
    if (!/^\d+$/.test(accountId)) {
      return res.status(400).send("Invalid account.");
    }
    const { rows } = await pool.query(
      `SELECT username, role, full_name, date_of_birth, gender, phone,
              email, department, profile_photo, profile_photo_data,
              profile_photo_mime, employee_id
       FROM admin_accounts WHERE id = $1 AND NOT is_trashed`,
      [accountId],
    );
    const account = rows[0];
    if (!account) return res.status(404).send("Account not found.");

    const { escapeHtml, renderStandaloneCard } = require("./card-templates");
    const roleName = {
      system_administrator: "System Administrator",
      manager: "Manager",
      registrar_officer: "Registrar Officer",
      finance_officer: "Finance Officer",
      tax_assessment_officer: "Tax Assessment Officer",
    }[account.role] || account.role;
    const photoSrc = account.profile_photo_data
      ? `data:${account.profile_photo_mime || "image/jpeg"};base64,${account.profile_photo_data.toString("base64")}`
      : account.profile_photo;
    const photo = photoSrc
      ? `<img src="${escapeHtml(photoSrc)}" alt="Staff profile photo">`
      : `<div class="placeholder">No Photo</div>`;
    const qrPayload = JSON.stringify({
      type: "Staff Identity Card",
      employeeId: account.employee_id || "",
      name: account.full_name || account.username,
      role: roleName,
      issuer: "Sawla City Administration, Gofa Zone",
    });
    const cardQr = await QRCode.toDataURL(qrPayload, {
      errorCorrectionLevel: "M",
      margin: 1,
      width: 120,
      color: { dark: "#19352a", light: "#ffffff" },
    });
    res.set("Cache-Control", "no-store");
    res.type("html").send(
      renderStandaloneCard({
        title: `${escapeHtml(account.employee_id)} ID Card`,
        mainAriaLabel: "Staff identity card front and back",
        frontAriaLabel: "Front of staff identity card",
        backAriaLabel: "Back of staff identity card",
        frontKind: "STAFF ID · የወዳጅ ካርድ · STAFF IDENTITY CARD",
        backKind: "BACK SIDE · የጀርባ ገጽ · STAFF HOLDER DETAILS",
        frontBody: `<div class="photo">${photo}</div><div class="details">
<h1>${escapeHtml(account.full_name || account.username)}</h1>
<p><b>Role</b> ${escapeHtml(roleName)}</p>
<p><b>Staff ID</b> ${escapeHtml(account.employee_id)}</p>
<p><b>User</b> ${escapeHtml(account.username)}</p>
<p><b>Dept.</b> ${escapeHtml(account.department)}</p>
<p><b>Phone</b> ${escapeHtml(account.phone)}</p>
</div>`,
        frontQr: cardQr,
        frontQrLabel: "Staff ID QR",
        backBody: `<dl class="address-details">
<div><dt>Date of Birth</dt><dd>${escapeHtml(account.date_of_birth || "Not recorded")}</dd></div>
<div><dt>Gender</dt><dd>${escapeHtml(account.gender || "Not recorded")}</dd></div>
<div><dt>Email</dt><dd>${escapeHtml(account.email || "Not recorded")}</dd></div>
<div><dt>Department</dt><dd>${escapeHtml(account.department || "Not recorded")}</dd></div>
</dl>`,
        backQr: cardQr,
        backQrLabel: "Staff record QR",
        issuerNote: "Issued by Sawla City Administration · Mehal Ketema Kebele Tax Center",
      }),
    );
  }),
);

app.get("/", (_req, res) => res.sendFile(path.join(__dirname, "index.html")));
app.get("/styles.css", (_req, res) =>
  res.sendFile(path.join(__dirname, "styles.css")),
);
app.get("/script.js", (_req, res) =>
  res.sendFile(path.join(__dirname, "script.js")),
);
app.get("/translations.js", (_req, res) =>
  res.sendFile(path.join(__dirname, "translations.js")),
);
app.get("/document-language.js", (_req, res) =>
  res.sendFile(path.join(__dirname, "document-language.js")),
);
app.use("/assets", express.static(path.join(__dirname, "assets")));
app.use("/news-files", express.static(publicNewsDirectory));
app.use("/uploads", (req, res, next) => {
  if (req.session.adminId) {
    return requireRoles([
      "system_administrator",
      "manager",
      "registrar_officer",
      "finance_officer",
      "tax_assessment_officer",
    ])(req, res, next);
  }
  if (req.session.taxpayerId) {
    return requireTaxpayer(req, res, next);
  }
  return res.status(401).json({ error: "Please log in." });
}, express.static(path.join(__dirname, "uploads")));

app.use((error, _req, res, _next) => {
  console.error(error);
  if (res.headersSent) return;
  const status = error instanceof multer.MulterError
    ? 400
    : Number.isInteger(error.status) && error.status >= 400 && error.status < 500
    ? error.status
    : 500;
  return res.status(status).json({
    error: status === 400 ? "Invalid request." : "An unexpected server error occurred.",
  });
});

async function start() {
  await pool.query("SELECT 1");
  await initializeDatabase();
  const host = isProduction ? "0.0.0.0" : "127.0.0.1";
  app.listen(port, host, () => {
    console.log(`Sawla Tax Center server listening on port ${port}`);
  });
}

if (require.main === module) {
  start().catch((error) => {
    console.error("Server startup failed:", error.message);
    process.exitCode = 1;
  });
}

module.exports = { app, initializeDatabase, pool };


