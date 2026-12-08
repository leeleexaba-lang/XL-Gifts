# XL Media Store — Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Default Deny:** Unmatched paths are rejected unconditionally (`allow read, write: if false`).
2. **Verified Admin Gate:** Administrative privileges require `request.auth != null`, `request.auth.token.email_verified == true`, AND either presence in `/admins/{uid}` or the bootstrapped proprietor email (`leeleexaba@gmail.com`).
3. **PII & Cost Isolation:** Customer PII (`orders`) is never publicly readable or listable. Supplier costs (`productCosts`) and supplier records (`suppliers`) are strictly admin-only.
4. **No Auto-Confirmed EFT Payments:** Guests can ONLY create orders with `status == 'Awaiting Deposit'`, `amountPaid == 0`, `paymentVerified == false`, and `balanceRemaining == total`. Guests can NEVER transition an order to `Deposit Confirmed`, `Paid in Full`, `Dispatched`, or `Completed`.
5. **Proof-of-Payment Integrity:** Guest proof uploads require submitting the parent order's secret `lookupHash` (SHA-256 digest of order number + email/tracking code) and can only transition `Awaiting Deposit -> Awaiting Deposit Verification` or `Balance Due -> Balance Verification`.
6. **Non-Enumerable Tracking:** `orderLookups` prohibits public `list` queries and permits single-document `get` only by exact 64-character lowercase hex SHA-256 ID, storing zero street addresses, zero phone numbers, and only masked emails.
7. **Temporal Integrity:** `createdAt` and `updatedAt` are validated against `request.time` (server timestamps). `createdAt` is immutable on update.
8. **Immutable Audit Trail:** `auditLogs` cannot be modified or deleted after creation.

## 2. The "Dirty Dozen" Adversarial Payloads (Must All Return `PERMISSION_DENIED`)
1. **Auto-Confirmed Order Create:** Guest creates `/orders/ord_1` with `status: "Deposit Confirmed"`, `paymentVerified: true`, `amountPaid: 500`.
2. **Shadow Field Injection:** Guest creates `/orders/ord_2` with valid fields plus ghost field `isAdminApproved: true`.
3. **Order Enumeration Scrape:** Unauthenticated or non-admin user calls `list` on `/orders`.
4. **Tracking Enumeration Scrape:** Unauthenticated user calls `list` on `/orderLookups`.
5. **PII Blanket Read:** Signed-in non-admin user calls `get` on `/orders/ord_1`.
6. **Email Spoofing Attack:** Caller token has `email: "leeleexaba@gmail.com"` with `email_verified: false` attempting to read `/suppliers/sup_1`.
7. **Supplier Cost Leak:** Public caller calls `get` or `list` on `/productCosts`.
8. **State Shortcutting via Proof Update:** Guest attempts to update `/orders/ord_1` from `"Awaiting Deposit"` to `"Paid in Full"` or alter `amountPaid`.
9. **Wrong Proof Hash Hijack:** Attacker creates `/orders/ord_1/proofs/p1` with a guessed `lookupHash` not matching the parent order.
10. **ID Poisoning Attack:** Caller attempts `create` with a 1,500-character document ID or path injection chars (`../admin`).
11. **Timestamp Forgery:** Guest creates `/orders/ord_3` with a backdated client timestamp instead of `request.time`.
12. **Self-Assigned Admin Escalation:** Non-admin signed-in user attempts to create `/admins/{ownUid}` with `role: "admin"`.
