# Licensing: college project vs commercial launch

> General information only, not legal advice. Confirm with a lawyer/CA
> before any commercial launch.

## Short answer

As a **college project / demo** — built for coursework, demonstration and
portfolio, with demo/test payments and no real customers being charged or
carried — TRIPZOVA does **not** need a taxi aggregator licence, GST
registration for the demo, or Razorpay live activation. Keep it clearly
labelled as a demo (the payment UI already says "Demo payment — no real
money"), use synthetic/test data, and do not take real bookings or money
from the public.

## When licensing would start to matter

The moment it becomes a real commercial service offered to the public in
India — real passengers, real fares, real drivers — the position changes:

- **Aggregator licensing**: states regulate app-based taxi aggregators
  under the Motor Vehicles Act framework and state aggregator rules.
  Gujarat (Surat pilot) licensing, fare caps/rules, driver/vehicle
  eligibility, safety and grievance requirements would need review and
  approval before public launch. This is the "Gujarat licensing" blocker
  tracked in the tranche reports.
- **Business/tax**: business registration, GST registration and invoicing,
  TDS/TCS where applicable, and CA sign-off on fare/commission tax
  treatment (the owner-policy GST rate is still unapproved).
- **Payments**: Razorpay live activation needs KYC and a settlement bank
  account; marketplace payouts to partners need the right product/model.
- **Other compliance**: consumer-protection and IT/data-protection
  obligations, insurance, driver verification, and local municipal rules.

## Practical guidance for now

1. Keep payments in demo (default) or Razorpay test mode; live is refused
   in code until a separate approved change.
2. Do not onboard real paying customers or drivers on the public site as
   a "demo" — that is what turns it into a commercial operation.
3. For college evaluation, present the demo flow, test suite and this
   document; the licensing checklist in
   `docs/OWNER_LEGAL_DECISION_PACK.md` shows the launch path.
4. If you later decide to launch commercially, start with a Gujarat
   transport/aggregator lawyer and a CA before enabling live payments.
