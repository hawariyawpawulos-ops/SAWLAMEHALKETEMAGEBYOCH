# Sawla Tax Center

## Run locally

This site uses Node.js, Express, and PostgreSQL for administrator authentication.
Copy `.env.example` to `.env`, set `DATABASE_URL` and a random `SESSION_SECRET`
of at least 32 characters, then configure `BOOTSTRAP_ADMIN_PASSWORD`. The first
administrator username defaults to `admin`; the configured bootstrap password
is temporary and must be changed on first login.

To use the requested initial credentials, set `BOOTSTRAP_ADMIN_USERNAME=admin`
and `BOOTSTRAP_ADMIN_PASSWORD=admin123` in the server's environment or secret
manager. `admin123` is publicly known, so use a unique temporary secret for a
production deployment instead.

Create the PostgreSQL database, then run:

```text
npm install
npm start
```

Open `http://localhost:3000`. New administrator accounts and password resets
receive a randomly generated temporary password, shown only once; the new
administrator must change it at first login. Passwords are hashed, sessions are
stored in PostgreSQL, and administrator account changes are recorded in the
activity log. New passwords require at least 12 characters and are limited to
72 UTF-8 bytes.

## Manual bank and wallet transfers

Finance can enter the organization account name and account number for each
supported bank or wallet in the Finance dashboard. Saved accounts are displayed
to taxpayers. Taxpayers submit the amount and bank or wallet transaction
reference after making a transfer. The submission stays pending until Finance
checks the receiving account and approves it; approval records the collection
and makes a receipt available. Rejecting a transfer requires a reason, which is
shown to the taxpayer.

This workflow is manual and does not connect to bank APIs or require ArifPay or
Chapa credentials. Hosted checkout is disabled for new payments. Existing
payment-verification callbacks remain available for payment intents created
before the manual-only change.

## Tax assessment configuration

The numbered SQL migrations in `migrations/` run transactionally at application
startup. The business-tax migrations preserve existing taxpayers, collections,
and accounts. They seed the requested business areas under each kebele, the
`High`, `Medium`, and `Low` conditions, and the requested business types under
the `Trade`, `Food and Beverage`, `Service`, and `Manufacturing` groups. Managers
can add, rename, deactivate, and restore taxonomy entries from the tax
configuration dashboard; deactivation preserves existing references and audit
history. No daily-income standards, tax brackets, or adjustment amounts are
seeded.

Managers can use or extend the seeded business areas and must create and approve
daily-income standards and applicable tax brackets from official administration
documents before assignments can be used. Registrar users select a taxpayer's
business classification; the server assigns income only from a matching approved rule
and requires the officer to confirm the displayed amount. The server calculates
taxes using the selected annual, half-year, or quarterly working-day convention.
If a registration is awaiting an effective approved tax-bracket set, managers
can create a separate immutable assessment once a matching set is approved.
The public business-tax estimator also uses only current approved category
rules. Assessment snapshots and payment records are retained when future rules
change.

## Staff roles and public news

System administrators can create Manager, Registrar Officer, Finance Officer,
and Tax Assessment Officer accounts, and change account roles from the system
accounts dashboard. Tax Assessment Officers can search by TIN, view taxpayer
and assessment history, and assign or update daily income by choosing one
Ethiopian Tax Rule Document and one Official Constitutional / Tax-Law Reference. These two
selections are saved with the assignment and assessment audit; assigning income
does not require a separate published PDF or article/section citation. The
application records the selected basis but does not independently interpret or
verify legal text. Each assignment creates a new assessment while retaining
prior assessments and applying prior payments as credits; it does not edit
other taxpayer details or allow officers to create or approve tax rules.
Taxpayers can review the assigned categories and public legal documents.

Registrars can register a taxpayer with a complete business classification before
daily income is assigned. Tax Assessment Officers can later find that taxpayer by
TIN, review the business center, and assign income. They can repeat the assignment
when the applicable tax rule changes; each update retains the prior assessment and
payment history.

Registrar Officers can correct taxpayer registration details, including TIN,
contact information, business classification, and attached documents. A changed
business classification requires preview and confirmation of an approved
daily-income standard. Saving the confirmation applies the new amount and creates
a reassessment immediately while retaining payment and assessment history.
Registrars can reset a taxpayer's forgotten password to a temporary password;
the taxpayer must change it after logging in. Registrars cannot view existing
passwords, edit assigned daily income, payment records, or taxpayer status.

Managers can publish and remove public homepage news from the Manager dashboard.
Posts support text and optional JPG, PNG, or WebP images and PDF documents.
Tax-law posts require an attached PDF. Uploaded news and law attachments are
publicly accessible. The app does not independently verify tax-law documents.

## Production configuration

Do not use a shared or publicly known bootstrap password such as `admin123` on
a production service. Set the bootstrap password and `SESSION_SECRET` using the
hosting provider's secret manager, use a managed PostgreSQL database, enable
HTTPS, set `PUBLIC_ORIGIN` to the exact site origin, and set `TRUST_PROXY=1`
when running behind one trusted HTTPS proxy. The application does not include
hosting-provider infrastructure or perform deployment; a production hosting
target still needs to be selected and configured.
