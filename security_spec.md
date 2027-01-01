# Security Specification & Threat Model — Thakur Handloom OrderBook

## 1. Data Invariants

1. **Tenant Isolation for Client Portal (`@gmail.com` Only)**:
   - A Client Portal user must have a verified Google account (`email_verified == true`) ending strictly with `@gmail.com`.
   - A Client Portal user may read `/parties/{partyId}`, `/orders/{orderId}`, and `/tickets/{ticketId}` ONLY when `portalEnabled == true` AND the document's `portalGmail` / `partyPortalGmail` exactly matches `request.auth.token.email.lower()`.
2. **Prevent Privilege Escalation**:
   - Only the bootstrapped workspace owner (`ryvtex@gmail.com`) or an existing admin in `/admins/{uid}` may hold `role: 'admin'`, create/edit parties or catalog items, mutate `/counters/global`, dispatch items, or set GST Invoice / LR numbers.
   - Regular users creating `/users/{uid}` may only create `role: 'client'` and may never mutate `role` on update.
3. **Referential & Temporal Integrity**:
   - Every `/orders/{orderId}` and `/tickets/{ticketId}` created must reference an existing `/parties/{partyId}`.
   - All `createdAt` fields must equal `request.time` on create and remain immutable on update; all `updatedAt` fields must equal `request.time` on create and update.
4. **Strict Schema & Bounded Arrays**:
   - Every document must satisfy exact `hasAll` + `hasOnly` key sets (no shadow fields), bounded string lengths, regex-validated IDs (`^[a-zA-Z0-9_\-]+$`), and bounded arrays (`lineItems`, `timeline`, `messages`, `replies` `<= 50`).
5. **Terminal State Protection**:
   - Client Portal users cannot post messages to `Closed` or `Cancelled` orders, nor reply to or mutate `Resolved` CRM tickets.
6. **CRM Ticket Party Scoping, Attachments & Action Allowlisting**:
   - Client Portal parties may only create CRM tickets for their own verified Gmail-linked enabled `/parties/{partyId}` document, starting strictly in `status: 'Open'` with `raisedByRole: 'client'` and empty `resolutionSummary`.
   - Binary Photo (JPEG/PNG/WEBP) and PDF uploads are stored server-side behind verified Firebase ID token checks, magic-byte validation, and per-party Gmail ownership authorization; Firestore stores only bounded attachment metadata arrays (`<= 20` items).
   - On active (non-`Resolved`) tickets belonging to their party, Client Portal users may only append replies and/or attachment metadata (`['replies', 'attachments', 'updatedAt']`) or confirm resolution (`status == 'Resolved'` with `['status', 'replies', 'updatedAt']`). Only admins may edit `resolutionSummary`, `priority`, `department`, reopen a `Resolved` ticket, or delete a ticket.
7. **Packing Slip Integrity & Read-Only Party Isolation**:
   - Only admins may create, update, or delete `/packingSlips/{slipId}` documents, and every packing slip must reference an existing `/parties/{partyId}` with bounded line items (`1 <= items.size() <= 50`).
   - Client Portal parties may only `get` or `list` packing slips where `portalEnabled == true` and `partyPortalGmail == request.auth.token.email.lower()`.
8. **Real-Time Inbox Events (`/inboxEvents/{eventId}`) Tenant Isolation & Immutability**:
   - Strictly append-only (`update: false`; `delete` restricted to `super_admin`).
   - Every event must enforce `senderUid == request.auth.uid`, `callerHoldsRole(senderRole)`, `createdAt == request.time`, exact `hasAll`/`hasOnly` keys, and bounded arrays (`mentions.size() <= 15`, `taggedStakeholders.size() <= 3`).
   - Staff (`isDataOperator()`) may read and publish inbox events across workspace threads. Verified Gmail clients/agents may `get`, `list`, and `create` ONLY events where `senderRole == 'client'` and either `(portalEnabled == true && partyPortalGmail == email)` or `(agentPortalEnabled == true && agentPortalGmail == email)`.

## 2. The "Dirty Dozen" Adversarial Payloads (All Must Return PERMISSION_DENIED)

1. **Unauthenticated Order/Inbox Scrape**: `list /orders` or `list /inboxEvents` with `auth == null`.
2. **Cross-Party Order/Ticket/Inbox Read**: `get /orders/ord-rymd-1`, `get /tickets/tkt-101`, or `list /inboxEvents` by `sourcing.arvind@gmail.com` when `partyPortalGmail == 'procurement.raymond@gmail.com'`.
3. **Non-Gmail Client Portal Access**: `list /orders`, `list /inboxEvents`, or `create /tickets/tkt-x` by verified `buyer@company.com` (not `@gmail.com`).
4. **Email Spoofing (Unverified Email)**: `get /orders/ord-1` or `list /inboxEvents` with `email: 'ryvtex@gmail.com'` and `email_verified: false`.
5. **Self-Assigned Admin Escalation**: `create /users/{uid}` by non-admin with `{ role: 'admin', ... }`, or `create /inboxEvents/{id}` by client with `{ senderRole: 'admin', ... }`.
6. **Admin Role Tampering on Update**: `update /users/{uid}` by client changing `role: 'client'` to `role: 'admin'`.
7. **Shadow Field Injection**: `create /orders/ord-999`, `create /tickets/tkt-999`, or `create /inboxEvents/evt-999` with extra ghost key `isApproved: true`.
8. **Client Forging Confirmed Order or Cross-Party Inbox Event**: Client creating `/orders/ord-hack` with `status: 'Open'`, `/tickets/tkt-hack` with `raisedByRole: 'admin'`, or `/inboxEvents/evt-hack` with another party's `partyPortalGmail` or spoofed `senderUid`.
9. **Client Modifying Order Price or Mutating Immutable Inbox Event**: Client updating `/orders/ord-1` with `totalAmount`, updating `/tickets/tkt-101` with `resolutionSummary`, or calling `update /inboxEvents/evt-1`.
10. **Terminal State Mutation by Client**: Client appending to `messages` on a `Closed` order or mutating a `Resolved` CRM ticket.
11. **Document ID Poisoning**: `create /parties/../../evil` or `create /inboxEvents/{200-char-id}` failing `isValidId()`.
12. **Client Timestamp Tampering / PII Read**: Creating a user profile, ticket, or `/inboxEvents/{id}` with forged `createdAt` != `request.time`, or client reading another user's `/users/{otherUid}` PII record.
