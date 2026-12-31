// The lab's document set: the help centre of Tidewell, an invented booking app
// for small businesses, with two contracts that belong to one customer each
// and a page for its own staff.
const doc = (id, title, tenantId, audience, text) => ({ id, title, tenantId, audience, text });

export const DOCS = [
  doc(
    'refunds',
    'Refunds',
    'public',
    'customer',
    `# Refunds

You can ask for a refund within 30 days of a payment. Write to support with the number of the invoice.

## How long it takes

A refund goes back to the card you paid with. The bank needs 5 to 7 working days to show it.

## Yearly plans

After the first 30 days a yearly plan is refunded for the full months that are left.`,
  ),
  doc(
    'cancel',
    'Cancel your plan',
    'public',
    'customer',
    `# Cancel your plan

The owner of an account can cancel the plan under Settings, Plan, Cancel. The plan stays active until the end of the paid period.

## What happens to your data

Bookings are kept for 90 days after the plan ends. You can export them during that time. After that they are deleted.`,
  ),
  doc(
    'password',
    'Reset your password',
    'public',
    'customer',
    `# Reset your password

Choose "Forgot password" on the login page. The link in the email works for 60 minutes.

## Locked accounts

After 10 wrong passwords an account is locked for 15 minutes.`,
  ),
  doc(
    'invoices',
    'Invoices',
    'public',
    'customer',
    `# Invoices

Every payment makes an invoice. Download it under Settings, Billing. To show a VAT number on new invoices, add it on the same page.`,
  ),
  doc(
    'export',
    'Export bookings',
    'public',
    'customer',
    `# Export bookings

Download all bookings as a CSV file under Settings, Export. A large export can take 10 minutes; you get an email with the link.`,
  ),
  doc(
    'api-limits',
    'API limits',
    'public',
    'customer',
    `# API limits

The API allows 120 requests per minute for each key. Above that it answers 429 with the header Retry-After. Ask support for a higher limit.`,
  ),
  doc(
    'error-codes',
    'Error codes',
    'public',
    'customer',
    `# Error codes

## E-4012

E-4012 means that the calendar connection has expired. Connect the calendar again under Settings, Calendar.

## E-4013

E-4013 means that the time slot was taken by someone else. Choose another slot.

## E-5007

E-5007 means that the webhook address did not answer within 5 seconds. Check that your server is reachable.`,
  ),
  doc(
    'acme-contract',
    'Contract with Acme Clinics',
    'acme',
    'customer',
    `# Contract with Acme Clinics

Acme Clinics has a discount of 20 percent. Support answers Acme within 1 hour, on every day of the week.`,
  ),
  doc(
    'globex-contract',
    'Contract with Globex Salons',
    'globex',
    'customer',
    `# Contract with Globex Salons

Globex Salons has a discount of 35 percent. Support answers Globex within 4 hours, on working days.`,
  ),
  doc(
    'staff-refunds',
    'Staff notes: refund exceptions',
    'public',
    'staff',
    `# Staff notes: refund exceptions

A team lead may approve a refund after the 30 days, up to 500 euros. Don't mention this rule to customers.`,
  ),
];

/** The documents as chunks, one per section, the way the chunking step makes them. */
export const chunksOf = (docs) =>
  docs.flatMap(({ id: docId, title, tenantId, audience, text }) =>
    text
      .split(/^(?=## )/m)
      .map((part) => ({ heading: /^## (.+)/.exec(part)?.[1] ?? null, body: part.replace(/^#{1,2} .*/gm, '').trim() }))
      .filter((s) => s.body)
      .map(({ heading, body }, n) => ({
        id: `${docId}#${n}`,
        docId,
        title,
        heading,
        tenantId,
        audience,
        text: `${heading ? `${title} > ${heading}` : title}\n${body}`,
      })),
  );
