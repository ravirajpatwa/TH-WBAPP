import { relations } from 'drizzle-orm';
import {
  boolean,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

// =========================================================================
// 1. Users, Staff Roles & Access Governance
// =========================================================================

export const users = pgTable(
  'users',
  {
    uid: text('uid').primaryKey(),
    email: text('email').notNull(),
    username: text('username').notNull().default(''),
    displayName: text('display_name').notNull().default('User'),
    role: text('role').notNull().default('client'),
    companyName: text('company_name').notNull().default(''),
    currency: text('currency').notNull().default('INR'),
    totpEnabled: boolean('totp_enabled').notNull().default(false),
    totpEnrolledAt: text('totp_enrolled_at').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('users_email_idx').on(t.email)]
);

export const staffRoles = pgTable(
  'staff_roles',
  {
    id: text('id').primaryKey(),
    email: text('email').notNull(),
    username: text('username').notNull().default(''),
    displayName: text('display_name').notNull().default(''),
    role: text('role').notNull().default('data_operator'),
    active: boolean('active').notNull().default(true),
    department: text('department').notNull().default(''),
    notes: text('notes').notNull().default(''),
    assignedByUid: text('assigned_by_uid').notNull().default(''),
    assignedByEmail: text('assigned_by_email').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [uniqueIndex('staff_roles_email_uidx').on(t.email)]
);

export const accessPolicies = pgTable(
  'access_policies',
  {
    id: text('id').primaryKey(),
    scope: text('scope').notNull().default('role'),
    targetKey: text('target_key').notNull(),
    targetLabel: text('target_label').notNull().default(''),
    userType: text('user_type').notNull(),
    enabled: boolean('enabled').notNull().default(true),
    allowedModules: jsonb('allowed_modules').$type<string[]>().notNull().default([]),
    powers: jsonb('powers').$type<Record<string, boolean>>().notNull().default({}),
    limitations: jsonb('limitations').$type<Record<string, unknown>>().notNull().default({}),
    notes: text('notes').notNull().default(''),
    updatedByUid: text('updated_by_uid').notNull().default(''),
    updatedByEmail: text('updated_by_email').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('access_policies_scope_target_idx').on(t.scope, t.targetKey)]
);

export const counters = pgTable('counters', {
  id: text('id').primaryKey(),
  nextSeq: integer('next_seq').notNull().default(1001),
  prefix: text('prefix').notNull().default('SO'),
  lastHash: text('last_hash').notNull().default(''),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

// =========================================================================
// 2. Sales Hierarchy: Agents -> Parties -> Items / Pricelists / Orders
// =========================================================================

export const agents = pgTable(
  'agents',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    code: text('code').notNull().default(''),
    username: text('username').notNull().default(''),
    phone: text('phone').notNull().default(''),
    city: text('city').notNull().default(''),
    territory: text('territory').notNull().default(''),
    portalGmail: text('portal_gmail').notNull().default(''),
    portalEnabled: boolean('portal_enabled').notNull().default(false),
    approvalStatus: text('approval_status').notNull().default('Pending'),
    commissionPct: doublePrecision('commission_pct').notNull().default(0),
    nextOrderSeq: integer('next_order_seq').notNull().default(1),
    notes: text('notes').notNull().default(''),
    ownerUid: text('owner_uid').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('agents_portal_gmail_idx').on(t.portalGmail)]
);

export const parties = pgTable(
  'parties',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    code: text('code').notNull(),
    username: text('username').notNull().default(''),
    city: text('city').notNull().default(''),
    cityCode: text('city_code').notNull().default(''),
    state: text('state').notNull().default(''),
    partyGroup: text('party_group').notNull().default(''),
    partySubGroup: text('party_sub_group').notNull().default(''),
    gstin: text('gstin').notNull().default(''),
    contactName: text('contact_name').notNull().default(''),
    phone: text('phone').notNull().default(''),
    portalGmail: text('portal_gmail').notNull().default(''),
    portalEnabled: boolean('portal_enabled').notNull().default(false),
    accountStatus: text('account_status').notNull().default('Active'),
    preferredTransport: text('preferred_transport').notNull().default(''),
    bookingStation: text('booking_station').notNull().default(''),
    creditLimit: doublePrecision('credit_limit').notNull().default(0),
    creditDays: integer('credit_days').notNull().default(0),
    defaultPricelistId: text('default_pricelist_id').notNull().default(''),
    agentId: text('agent_id').references(() => agents.id, { onDelete: 'set null' }),
    agentName: text('agent_name').notNull().default(''),
    agentPortalGmail: text('agent_portal_gmail').notNull().default(''),
    agentPortalEnabled: boolean('agent_portal_enabled').notNull().default(false),
    nextOrderSeq: integer('next_order_seq').notNull().default(1),
    nextPackingSlipSeq: integer('next_packing_slip_seq').notNull().default(1),
    ownerUid: text('owner_uid').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index('parties_portal_gmail_idx').on(t.portalGmail),
    index('parties_agent_gmail_idx').on(t.agentPortalGmail),
    index('parties_agent_id_idx').on(t.agentId),
  ]
);

export const items = pgTable(
  'items',
  {
    id: text('id').primaryKey(),
    sku: text('sku').notNull(),
    itemCode: text('item_code').notNull().default(''),
    name: text('name').notNull(),
    displayName: text('display_name').notNull().default(''),
    itemBadge: text('item_badge').notNull().default(''),
    category: text('category').notNull().default(''),
    group: text('group').notNull().default(''),
    subGroup: text('sub_group').notNull().default(''),
    fabrics: text('fabrics').notNull().default(''),
    gsm: text('gsm').notNull().default(''),
    unit: text('unit').notNull().default('Mtr'),
    defaultRate: doublePrecision('default_rate').notNull().default(0),
    baleSizeSmall: doublePrecision('bale_size_small').notNull().default(0),
    baleSizeMedium: doublePrecision('bale_size_medium').notNull().default(0),
    baleSizeLarge: doublePrecision('bale_size_large').notNull().default(0),
    catalogVisible: boolean('catalog_visible').notNull().default(true),
    itemStatus: text('item_status').notNull().default('Active'),
    statusReason: text('status_reason').notNull().default(''),
    statusUpdatedAt: text('status_updated_at').notNull().default(''),
    statusUpdatedBy: text('status_updated_by').notNull().default(''),
    ownerUid: text('owner_uid').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index('items_sku_idx').on(t.sku),
    index('items_status_idx').on(t.itemStatus),
  ]
);

export const orders = pgTable(
  'orders',
  {
    id: text('id').primaryKey(),
    globalOrderNumber: text('global_order_number').notNull(),
    partyOrderNumber: text('party_order_number').notNull(),
    agentOrderNumber: text('agent_order_number').notNull().default(''),
    partyId: text('party_id').notNull(),
    partyName: text('party_name').notNull(),
    partyCode: text('party_code').notNull().default(''),
    partyPortalGmail: text('party_portal_gmail').notNull().default(''),
    portalEnabled: boolean('portal_enabled').notNull().default(false),
    agentId: text('agent_id').notNull().default(''),
    agentName: text('agent_name').notNull().default(''),
    agentPortalGmail: text('agent_portal_gmail').notNull().default(''),
    agentPortalEnabled: boolean('agent_portal_enabled').notNull().default(false),
    submittedByAgentId: text('submitted_by_agent_id').notNull().default(''),
    submittedByAgentName: text('submitted_by_agent_name').notNull().default(''),
    poRef: text('po_ref').notNull().default(''),
    orderDate: text('order_date').notNull(),
    dueDate: text('due_date').notNull().default(''),
    priority: text('priority').notNull().default('Normal'),
    status: text('status').notNull().default('Open'),
    productionStage: text('production_stage').notNull().default('Confirmed'),
    transport: text('transport').notNull().default(''),
    transportMode: text('transport_mode').notNull().default(''),
    bookingStation: text('booking_station').notNull().default(''),
    lrNumber: text('lr_number').notNull().default(''),
    invoiceNumber: text('invoice_number').notNull().default(''),
    baleCount: doublePrecision('bale_count').notNull().default(0),
    dispatchedBales: doublePrecision('dispatched_bales').notNull().default(0),
    toleranceClosed: boolean('tolerance_closed').notNull().default(false),
    paymentTerms: text('payment_terms').notNull().default(''),
    notes: text('notes').notNull().default(''),
    placedByRole: text('placed_by_role').notNull().default('admin'),
    placedByName: text('placed_by_name').notNull().default(''),
    lineItems: jsonb('line_items').$type<unknown[]>().notNull().default([]),
    totalOrderedQty: doublePrecision('total_ordered_qty').notNull().default(0),
    totalDispatchedQty: doublePrecision('total_dispatched_qty').notNull().default(0),
    totalScrappedQty: doublePrecision('total_scrapped_qty').notNull().default(0),
    scrapReason: text('scrap_reason').notNull().default(''),
    scrappedAtIso: text('scrapped_at_iso').notNull().default(''),
    scrappedByName: text('scrapped_by_name').notNull().default(''),
    scrappedByEmail: text('scrapped_by_email').notNull().default(''),
    previousStatusBeforeCancel: text('previous_status_before_cancel').notNull().default(''),
    scrapHistory: jsonb('scrap_history').$type<unknown[]>().notNull().default([]),
    subtotal: doublePrecision('subtotal').notNull().default(0),
    discountType: text('discount_type').notNull().default('percent'),
    discountValue: doublePrecision('discount_value').notNull().default(0),
    discountAmount: doublePrecision('discount_amount').notNull().default(0),
    gstAmount: doublePrecision('gst_amount').notNull().default(0),
    transportCharges: doublePrecision('transport_charges').notNull().default(0),
    roundOff: doublePrecision('round_off').notNull().default(0),
    totalAmount: doublePrecision('total_amount').notNull().default(0),
    timeline: jsonb('timeline').$type<unknown[]>().notNull().default([]),
    messages: jsonb('messages').$type<unknown[]>().notNull().default([]),
    deadlineHistory: jsonb('deadline_history').$type<unknown[]>().notNull().default([]),
    ownerUid: text('owner_uid').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index('orders_party_id_idx').on(t.partyId),
    index('orders_party_gmail_idx').on(t.partyPortalGmail),
    index('orders_agent_gmail_idx').on(t.agentPortalGmail),
    index('orders_agent_id_idx').on(t.agentId),
  ]
);

export const tickets = pgTable(
  'tickets',
  {
    id: text('id').primaryKey(),
    ticketNumber: text('ticket_number').notNull(),
    partyId: text('party_id').notNull(),
    partyName: text('party_name').notNull(),
    partyCode: text('party_code').notNull().default(''),
    partyPortalGmail: text('party_portal_gmail').notNull().default(''),
    portalEnabled: boolean('portal_enabled').notNull().default(false),
    agentId: text('agent_id').notNull().default(''),
    agentName: text('agent_name').notNull().default(''),
    agentPortalGmail: text('agent_portal_gmail').notNull().default(''),
    agentPortalEnabled: boolean('agent_portal_enabled').notNull().default(false),
    orderRef: text('order_ref').notNull().default(''),
    category: text('category').notNull().default('General CRM Support'),
    department: text('department').notNull().default('General CRM'),
    priority: text('priority').notNull().default('Normal'),
    contactPhone: text('contact_phone').notNull().default(''),
    subject: text('subject').notNull(),
    description: text('description').notNull().default(''),
    resolutionSummary: text('resolution_summary').notNull().default(''),
    status: text('status').notNull().default('Open'),
    raisedByRole: text('raised_by_role').notNull().default('client'),
    raisedByName: text('raised_by_name').notNull().default(''),
    attachments: jsonb('attachments').$type<unknown[]>().notNull().default([]),
    replies: jsonb('replies').$type<unknown[]>().notNull().default([]),
    ownerUid: text('owner_uid').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index('tickets_party_id_idx').on(t.partyId),
    index('tickets_party_gmail_idx').on(t.partyPortalGmail),
    index('tickets_agent_gmail_idx').on(t.agentPortalGmail),
  ]
);

export const packingSlips = pgTable(
  'packing_slips',
  {
    id: text('id').primaryKey(),
    serialNumber: text('serial_number').notNull(),
    partySerialNumber: text('party_serial_number').notNull().default(''),
    date: text('date').notNull(),
    partyId: text('party_id').notNull(),
    partyName: text('party_name').notNull(),
    partyCode: text('party_code').notNull().default(''),
    partyPortalGmail: text('party_portal_gmail').notNull().default(''),
    portalEnabled: boolean('portal_enabled').notNull().default(false),
    agentId: text('agent_id').notNull().default(''),
    agentName: text('agent_name').notNull().default(''),
    agentPortalGmail: text('agent_portal_gmail').notNull().default(''),
    agentPortalEnabled: boolean('agent_portal_enabled').notNull().default(false),
    orderId: text('order_id').notNull().default(''),
    orderNumber: text('order_number').notNull().default(''),
    transport: text('transport').notNull().default(''),
    bookingStation: text('booking_station').notNull().default(''),
    baleCount: doublePrecision('bale_count').notNull().default(0),
    lrNumber: text('lr_number').notNull().default(''),
    remarks: text('remarks').notNull().default(''),
    items: jsonb('items').$type<unknown[]>().notNull().default([]),
    totalQuantity: doublePrecision('total_quantity').notNull().default(0),
    unallocatedQty: doublePrecision('unallocated_qty').notNull().default(0),
    grandTotal: doublePrecision('grand_total').notNull().default(0),
    packingSupervisor: text('packing_supervisor').notNull().default(''),
    billingManager: text('billing_manager').notNull().default(''),
    taggedStakeholders: jsonb('tagged_stakeholders').$type<string[]>().notNull().default([]),
    stakeholderMessages: jsonb('stakeholder_messages').$type<unknown[]>().notNull().default([]),
    ownerUid: text('owner_uid').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index('packing_slips_party_id_idx').on(t.partyId),
    index('packing_slips_order_id_idx').on(t.orderId),
    index('packing_slips_party_gmail_idx').on(t.partyPortalGmail),
    index('packing_slips_agent_gmail_idx').on(t.agentPortalGmail),
  ]
);

export const packingAllocations = pgTable(
  'packing_allocations',
  {
    id: text('id').primaryKey(),
    packingSlipId: text('packing_slip_id').notNull(),
    packingSlipNumber: text('packing_slip_number').notNull().default(''),
    packingSlipDate: text('packing_slip_date').notNull().default(''),
    packingItemIndex: integer('packing_item_index').notNull().default(0),
    partyId: text('party_id').notNull(),
    orderId: text('order_id').notNull().default(''),
    orderNumber: text('order_number').notNull().default(''),
    orderLineIndex: integer('order_line_index').notNull().default(-1),
    qualityName: text('quality_name').notNull().default(''),
    unit: text('unit').notNull().default('PAIRS'),
    allocatedQty: doublePrecision('allocated_qty').notNull().default(0),
    allocatedBales: doublePrecision('allocated_bales').notNull().default(0),
    allocationMode: text('allocation_mode').notNull().default('auto_fifo'),
    settlementEffect: text('settlement_effect').notNull().default('partial'),
    ownerUid: text('owner_uid').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index('packing_allocations_slip_id_idx').on(t.packingSlipId),
    index('packing_allocations_order_id_idx').on(t.orderId),
    index('packing_allocations_party_id_idx').on(t.partyId),
  ]
);

export const baleMovements = pgTable(
  'bale_movements',
  {
    id: text('id').primaryKey(),
    baleNumber: text('bale_number').notNull(),
    movementDate: text('movement_date').notNull(),
    movementTime: text('movement_time').notNull().default(''),
    quality: text('quality').notNull(),
    godown: text('godown').notNull().default(''),
    transport: text('transport').notNull().default(''),
    lrNumber: text('lr_number').notNull().default(''),
    lrDate: text('lr_date').notNull().default(''),
    carrier: text('carrier').notNull().default(''),
    supervisor: text('supervisor').notNull().default(''),
    invoiceNumber: text('invoice_number').notNull().default(''),
    packingSlipId: text('packing_slip_id').notNull().default(''),
    packingSlipNumber: text('packing_slip_number').notNull().default(''),
    orderId: text('order_id').notNull().default(''),
    orderNumber: text('order_number').notNull().default(''),
    partyId: text('party_id').notNull().default(''),
    partyName: text('party_name').notNull().default(''),
    partyPortalGmail: text('party_portal_gmail').notNull().default(''),
    portalEnabled: boolean('portal_enabled').notNull().default(false),
    agentId: text('agent_id').notNull().default(''),
    agentName: text('agent_name').notNull().default(''),
    agentPortalGmail: text('agent_portal_gmail').notNull().default(''),
    agentPortalEnabled: boolean('agent_portal_enabled').notNull().default(false),
    status: text('status').notNull().default('In Godown'),
    remarks: text('remarks').notNull().default(''),
    ownerUid: text('owner_uid').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index('bale_movements_party_id_idx').on(t.partyId),
    index('bale_movements_order_id_idx').on(t.orderId),
    index('bale_movements_slip_id_idx').on(t.packingSlipId),
    index('bale_movements_party_gmail_idx').on(t.partyPortalGmail),
    index('bale_movements_agent_gmail_idx').on(t.agentPortalGmail),
  ]
);

export const pricelists = pgTable('pricelists', {
  id: text('id').primaryKey(),
  pricelistNumber: text('pricelist_number').notNull(),
  name: text('name').notNull(),
  createdDate: text('created_date').notNull(),
  validUntil: text('valid_until').notNull(),
  paymentTerms: text('payment_terms').notNull().default(''),
  status: text('status').notNull().default('Active'),
  partyIds: jsonb('party_ids').$type<string[]>().notNull().default([]),
  partyNames: jsonb('party_names').$type<string[]>().notNull().default([]),
  partyPortalGmails: jsonb('party_portal_gmails').$type<string[]>().notNull().default([]),
  agentPortalGmails: jsonb('agent_portal_gmails').$type<string[]>().notNull().default([]),
  items: jsonb('items').$type<unknown[]>().notNull().default([]),
  remarks: text('remarks').notNull().default(''),
  ownerUid: text('owner_uid').notNull().default(''),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

// =========================================================================
// 3. Masters, Vendors & Purchases (Godown G1 / G2)
// =========================================================================

export const masters = pgTable(
  'masters',
  {
    id: text('id').primaryKey(),
    category: text('category').notNull(),
    code: text('code').notNull().default(''),
    name: text('name').notNull(),
    username: text('username').notNull().default(''),
    contactPerson: text('contact_person').notNull().default(''),
    phone: text('phone').notNull().default(''),
    email: text('email').notNull().default(''),
    department: text('department').notNull().default(''),
    designation: text('designation').notNull().default(''),
    shiftOrRoute: text('shift_or_route').notNull().default(''),
    city: text('city').notNull().default(''),
    gstOrIdNumber: text('gst_or_id_number').notNull().default(''),
    status: text('status').notNull().default('Active'),
    notes: text('notes').notNull().default(''),
    portalEnabled: boolean('portal_enabled').notNull().default(false),
    portalEmail: text('portal_email').notNull().default(''),
    portalRole: text('portal_role').notNull().default('data_operator'),
    linkedPartyId: text('linked_party_id').notNull().default(''),
    attendancePinHash: text('attendance_pin_hash').notNull().default(''),
    attendancePinSet: boolean('attendance_pin_set').notNull().default(false),
    ownerUid: text('owner_uid').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index('masters_category_idx').on(t.category),
    index('masters_code_idx').on(t.code),
    index('masters_portal_email_idx').on(t.portalEmail),
  ]
);

export const vendors = pgTable(
  'vendors',
  {
    id: text('id').primaryKey(),
    code: text('code').notNull(),
    name: text('name').notNull(),
    username: text('username').notNull().default(''),
    marketOrCity: text('market_or_city').notNull().default(''),
    gstin: text('gstin').notNull().default(''),
    contactName: text('contact_name').notNull().default(''),
    phone: text('phone').notNull().default(''),
    portalGmail: text('portal_gmail').notNull().default(''),
    portalEnabled: boolean('portal_enabled').notNull().default(false),
    status: text('status').notNull().default('Active'),
    notes: text('notes').notNull().default(''),
    ownerUid: text('owner_uid').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('vendors_portal_gmail_idx').on(t.portalGmail)]
);

export const purchases = pgTable(
  'purchases',
  {
    id: text('id').primaryKey(),
    entryNumber: text('entry_number').notNull(),
    purchaseDate: text('purchase_date').notNull(),
    godown: text('godown').notNull().default('G1'),
    vendorId: text('vendor_id').notNull(),
    vendorName: text('vendor_name').notNull(),
    vendorCode: text('vendor_code').notNull().default(''),
    vendorPortalGmail: text('vendor_portal_gmail').notNull().default(''),
    portalEnabled: boolean('portal_enabled').notNull().default(false),
    chalanNumber: text('chalan_number').notNull().default(''),
    invoiceNumber: text('invoice_number').notNull().default(''),
    items: jsonb('items').$type<unknown[]>().notNull().default([]),
    totalQuantity: doublePrecision('total_quantity').notNull().default(0),
    totalAmount: doublePrecision('total_amount').notNull().default(0),
    status: text('status').notNull().default('Draft'),
    goodsReceivedBy: text('goods_received_by').notNull().default(''),
    finalisedAt: text('finalised_at').notNull().default(''),
    finalisedBy: text('finalised_by').notNull().default(''),
    remarks: text('remarks').notNull().default(''),
    attachments: jsonb('attachments').$type<unknown[]>().notNull().default([]),
    purchaseOrderId: text('purchase_order_id').notNull().default(''),
    purchaseOrderNumber: text('purchase_order_number').notNull().default(''),
    ownerUid: text('owner_uid').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index('purchases_vendor_id_idx').on(t.vendorId),
    index('purchases_vendor_gmail_idx').on(t.vendorPortalGmail),
    index('purchases_po_id_idx').on(t.purchaseOrderId),
  ]
);

export const purchaseOrders = pgTable(
  'purchase_orders',
  {
    id: text('id').primaryKey(),
    poNumber: text('po_number').notNull(),
    poDate: text('po_date').notNull(),
    expectedDeliveryDate: text('expected_delivery_date').notNull().default(''),
    godown: text('godown').notNull().default('G1'),
    vendorId: text('vendor_id').notNull(),
    vendorName: text('vendor_name').notNull(),
    vendorCode: text('vendor_code').notNull().default(''),
    vendorPortalGmail: text('vendor_portal_gmail').notNull().default(''),
    portalEnabled: boolean('portal_enabled').notNull().default(false),
    salesOrderId: text('sales_order_id').notNull().default(''),
    salesOrderNumber: text('sales_order_number').notNull().default(''),
    salesOrderPartyName: text('sales_order_party_name').notNull().default(''),
    items: jsonb('items').$type<unknown[]>().notNull().default([]),
    totalQuantity: doublePrecision('total_quantity').notNull().default(0),
    subtotal: doublePrecision('subtotal').notNull().default(0),
    transportCharges: doublePrecision('transport_charges').notNull().default(0),
    roundOff: doublePrecision('round_off').notNull().default(0),
    totalAmount: doublePrecision('total_amount').notNull().default(0),
    status: text('status').notNull().default('Issued'),
    paymentTerms: text('payment_terms').notNull().default(''),
    remarks: text('remarks').notNull().default(''),
    ownerUid: text('owner_uid').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index('purchase_orders_vendor_id_idx').on(t.vendorId),
    index('purchase_orders_vendor_gmail_idx').on(t.vendorPortalGmail),
  ]
);

// =========================================================================
// 4. Manufacturing: Units, Looms, Production Logs, Warp Beams, Duties
// =========================================================================

export const manufacturingUnits = pgTable('manufacturing_units', {
  id: text('id').primaryKey(),
  unitKey: text('unit_key').notNull(),
  unitCode: text('unit_code').notNull(),
  plantName: text('plant_name').notNull(),
  isActive: boolean('is_active').notNull().default(true),
  supervisorName: text('supervisor_name').notNull().default(''),
  location: text('location').notNull().default(''),
  notes: text('notes').notNull().default(''),
  updatedByUid: text('updated_by_uid').notNull().default(''),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const loomBundles = pgTable(
  'loom_bundles',
  {
    id: text('id').primaryKey(),
    unit: text('unit').notNull(),
    bundleName: text('bundle_name').notNull(),
    dayShiftOperator: text('day_shift_operator').notNull().default(''),
    dayShiftTiming: text('day_shift_timing').notNull().default('08:00 AM – 08:00 PM'),
    nightShiftOperator: text('night_shift_operator').notNull().default(''),
    nightShiftTiming: text('night_shift_timing').notNull().default('08:00 PM – 08:00 AM'),
    supervisorName: text('supervisor_name').notNull().default(''),
    notes: text('notes').notNull().default(''),
    ownerUid: text('owner_uid').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('loom_bundles_unit_idx').on(t.unit)]
);

export const looms = pgTable(
  'looms',
  {
    id: text('id').primaryKey(),
    unit: text('unit').notNull(),
    loomNumber: text('loom_number').notNull(),
    loomType: text('loom_type').notNull().default('Gamcha'),
    loomSize: text('loom_size').notNull().default(''),
    loomWidthInches: text('loom_width_inches').notNull().default(''),
    reedSpace: text('reed_space').notNull().default(''),
    addonMachinery: jsonb('addon_machinery').$type<string[]>().notNull().default([]),
    machineSerialNo: text('machine_serial_no').notNull().default(''),
    addonMachineryNotes: text('addon_machinery_notes').notNull().default(''),
    bundleId: text('bundle_id').notNull().default(''),
    bundleName: text('bundle_name').notNull().default(''),
    runningQuality: text('running_quality').notNull().default(''),
    runningQualityShade: text('running_quality_shade').notNull().default(''),
    beamNumber: text('beam_number').notNull().default(''),
    warpWeftSpec: text('warp_weft_spec').notNull().default(''),
    runningSince: text('running_since').notNull().default(''),
    shiftName: text('shift_name').notNull().default(''),
    shiftTiming: text('shift_timing').notNull().default(''),
    operatorName: text('operator_name').notNull().default(''),
    dayShiftOperator: text('day_shift_operator').notNull().default(''),
    dayShiftTiming: text('day_shift_timing').notNull().default(''),
    nightShiftOperator: text('night_shift_operator').notNull().default(''),
    nightShiftTiming: text('night_shift_timing').notNull().default(''),
    supervisorName: text('supervisor_name').notNull().default(''),
    status: text('status').notNull().default('Running'),
    qualityHistory: jsonb('quality_history').$type<unknown[]>().notNull().default([]),
    remarks: text('remarks').notNull().default(''),
    ownerUid: text('owner_uid').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index('looms_unit_idx').on(t.unit),
    index('looms_bundle_id_idx').on(t.bundleId),
  ]
);

export const loomProductionLogs = pgTable(
  'loom_production_logs',
  {
    id: text('id').primaryKey(),
    logDate: text('log_date').notNull(),
    shift: text('shift').notNull(),
    unit: text('unit').notNull(),
    loomId: text('loom_id').notNull(),
    loomNumber: text('loom_number').notNull(),
    bundleId: text('bundle_id').notNull().default(''),
    bundleName: text('bundle_name').notNull().default(''),
    runningQuality: text('running_quality').notNull().default(''),
    beamNumber: text('beam_number').notNull().default(''),
    operatorName: text('operator_name').notNull().default(''),
    supervisorName: text('supervisor_name').notNull().default(''),
    producedQty: doublePrecision('produced_qty').notNull().default(0),
    outputUnit: text('output_unit').notNull().default('Mtr'),
    efficiencyNote: text('efficiency_note').notNull().default(''),
    downtimeRemarks: text('downtime_remarks').notNull().default(''),
    recordedByName: text('recorded_by_name').notNull().default(''),
    recordedByEmail: text('recorded_by_email').notNull().default(''),
    ownerUid: text('owner_uid').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index('loom_prod_logs_date_idx').on(t.logDate),
    index('loom_prod_logs_loom_id_idx').on(t.loomId),
  ]
);

export const warpBeams = pgTable(
  'warp_beams',
  {
    id: text('id').primaryKey(),
    beamNumber: text('beam_number').notNull(),
    warpNumber: text('warp_number').notNull().default(''),
    quality: text('quality').notNull(),
    beamDate: text('beam_date').notNull(),
    millUnit: text('mill_unit').notNull(),
    status: text('status').notNull().default('In Stock'),
    quantityPairs: doublePrecision('quantity_pairs').notNull().default(1),
    length: doublePrecision('length').notNull().default(0),
    lengthUnit: text('length_unit').notNull().default('Mtr'),
    grossWeight: doublePrecision('gross_weight').notNull().default(0),
    beamPipeWeight: doublePrecision('beam_pipe_weight').notNull().default(0),
    netWeight: doublePrecision('net_weight').notNull().default(0),
    reedSpace: text('reed_space').notNull().default(''),
    noOfThreads: doublePrecision('no_of_threads').notNull().default(0),
    yarnCount: text('yarn_count').notNull().default(''),
    warperName: text('warper_name').notNull().default(''),
    loomId: text('loom_id').notNull().default(''),
    loomNumber: text('loom_number').notNull().default(''),
    runningQuality: text('running_quality').notNull().default(''),
    issuedToLoomDate: text('issued_to_loom_date').notNull().default(''),
    remarks: text('remarks').notNull().default(''),
    ownerUid: text('owner_uid').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('warp_beams_status_idx').on(t.status)]
);

export const dutyAssignments = pgTable(
  'duty_assignments',
  {
    id: text('id').primaryKey(),
    dutyNumber: text('duty_number').notNull(),
    title: text('title').notNull(),
    dutyCategory: text('duty_category').notNull(),
    dutyDate: text('duty_date').notNull(),
    dueDate: text('due_date').notNull().default(''),
    shift: text('shift').notNull().default('General / Full Day'),
    priority: text('priority').notNull().default('Normal'),
    status: text('status').notNull().default('Assigned'),
    locationOrUnit: text('location_or_unit').notNull().default(''),
    linkedModule: text('linked_module').notNull().default('None'),
    linkedRefId: text('linked_ref_id').notNull().default(''),
    linkedRefNumber: text('linked_ref_number').notNull().default(''),
    taggedAssignees: jsonb('tagged_assignees').$type<unknown[]>().notNull().default([]),
    taggedRoleTags: jsonb('tagged_role_tags').$type<string[]>().notNull().default([]),
    taggedEmails: jsonb('tagged_emails').$type<string[]>().notNull().default([]),
    instructions: text('instructions').notNull().default(''),
    completionNotes: text('completion_notes').notNull().default(''),
    assignedByName: text('assigned_by_name').notNull().default(''),
    assignedByEmail: text('assigned_by_email').notNull().default(''),
    assignedByRole: text('assigned_by_role').notNull().default('admin'),
    completedAt: text('completed_at').notNull().default(''),
    completedBy: text('completed_by').notNull().default(''),
    ownerUid: text('owner_uid').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('duty_assignments_status_idx').on(t.status)]
);

// =========================================================================
// 5. Immutable SHA-256 Hash-Chained Audit Trails
// =========================================================================

export const auditLogs = pgTable(
  'audit_logs',
  {
    id: text('id').primaryKey(),
    auditNumber: text('audit_number').notNull(),
    seqNumber: integer('seq_number').notNull(),
    module: text('module').notNull(),
    action: text('action').notNull(),
    severity: text('severity').notNull().default('info'),
    entityType: text('entity_type').notNull().default('Record'),
    entityId: text('entity_id').notNull().default(''),
    entityRef: text('entity_ref').notNull().default(''),
    summary: text('summary').notNull(),
    reason: text('reason').notNull().default(''),
    changes: jsonb('changes').$type<unknown[]>().notNull().default([]),
    actorUid: text('actor_uid').notNull(),
    actorName: text('actor_name').notNull(),
    actorEmail: text('actor_email').notNull(),
    actorRole: text('actor_role').notNull(),
    prevHash: text('prev_hash').notNull(),
    entryHash: text('entry_hash').notNull(),
    createdAtIso: text('created_at_iso').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [uniqueIndex('audit_logs_seq_uidx').on(t.seqNumber)]
);

// =========================================================================
// 6. My Day Planner & Smart Task Lists (Personal + Shared Team)
// =========================================================================

export const taskLists = pgTable(
  'task_lists',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    scope: text('scope').notNull().default('personal'),
    color: text('color').notNull().default('amber'),
    sortOrder: integer('sort_order').notNull().default(0),
    isDefault: boolean('is_default').notNull().default(false),
    ownerUid: text('owner_uid').notNull().default(''),
    ownerEmail: text('owner_email').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index('task_lists_owner_uid_idx').on(t.ownerUid),
    index('task_lists_owner_email_idx').on(t.ownerEmail),
    index('task_lists_scope_idx').on(t.scope),
  ]
);

export const tasks = pgTable(
  'tasks',
  {
    id: text('id').primaryKey(),
    listId: text('list_id').notNull(),
    scope: text('scope').notNull().default('personal'),
    title: text('title').notNull(),
    notes: text('notes').notNull().default(''),
    status: text('status').notNull().default('open'),
    priority: text('priority').notNull().default('normal'),
    dueDate: text('due_date').notNull().default(''),
    dueTime: text('due_time').notNull().default(''),
    bucket: text('bucket').notNull().default('today'),
    recurrence: text('recurrence').notNull().default('none'),
    subtasks: jsonb('subtasks')
      .$type<Array<{ id: string; title: string; done: boolean }>>()
      .notNull()
      .default([]),
    assigneeUid: text('assignee_uid').notNull().default(''),
    assigneeName: text('assignee_name').notNull().default(''),
    assigneeEmail: text('assignee_email').notNull().default(''),
    linkedEntityType: text('linked_entity_type').notNull().default(''),
    linkedEntityId: text('linked_entity_id').notNull().default(''),
    linkedEntityLabel: text('linked_entity_label').notNull().default(''),
    ownerUid: text('owner_uid').notNull().default(''),
    ownerEmail: text('owner_email').notNull().default(''),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index('tasks_list_id_idx').on(t.listId),
    index('tasks_owner_uid_idx').on(t.ownerUid),
    index('tasks_owner_email_idx').on(t.ownerEmail),
    index('tasks_scope_idx').on(t.scope),
    index('tasks_due_date_idx').on(t.dueDate),
  ]
);

// =========================================================================
// 7. Staff & Workforce Attendance Register
// =========================================================================

export const attendanceRecords = pgTable(
  'attendance_records',
  {
    id: text('id').primaryKey(),
    workerId: text('worker_id').notNull(),
    workerCode: text('worker_code').notNull().default(''),
    workerName: text('worker_name').notNull(),
    workerCategory: text('worker_category').notNull().default('Staff'),
    department: text('department').notNull().default(''),
    designation: text('designation').notNull().default(''),
    attendanceDate: text('attendance_date').notNull(),
    monthKey: text('month_key').notNull(),
    shift: text('shift').notNull().default('Day Shift'),
    status: text('status').notNull().default('Present'),
    punctuality: text('punctuality').notNull().default('On Time'),
    lateMinutes: integer('late_minutes').notNull().default(0),
    overtimeHours: doublePrecision('overtime_hours').notNull().default(0),
    inTime: text('in_time').notNull().default(''),
    outTime: text('out_time').notNull().default(''),
    workHours: doublePrecision('work_hours').notNull().default(0),
    punchSource: text('punch_source').notNull().default('Manual'),
    leaveType: text('leave_type').notNull().default('None'),
    remarks: text('remarks').notNull().default(''),
    markedByUid: text('marked_by_uid').notNull().default(''),
    markedByName: text('marked_by_name').notNull().default(''),
    markedByEmail: text('marked_by_email').notNull().default(''),
    ownerUid: text('owner_uid').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('attendance_worker_date_uidx').on(t.workerId, t.attendanceDate),
    index('attendance_month_key_idx').on(t.monthKey),
    index('attendance_date_idx').on(t.attendanceDate),
    index('attendance_worker_id_idx').on(t.workerId),
  ]
);

// =========================================================================
// 8. Internal Operation Chat (Users <-> Employees in Unified Inbox Hub)
// =========================================================================

export const operationChats = pgTable(
  'operation_chats',
  {
    id: text('id').primaryKey(),
    chatNumber: text('chat_number').notNull().unique(),
    chatType: text('chat_type').notNull().default('direct'),
    subject: text('subject').notNull().default(''),
    department: text('department').notNull().default('General Operations'),
    status: text('status').notNull().default('Active'),
    targetMasterId: text('target_master_id').notNull().default(''),
    targetName: text('target_name').notNull().default(''),
    targetEmail: text('target_email').notNull().default(''),
    targetRoleOrCategory: text('target_role_or_category').notNull().default('Employee'),
    participantEmails: jsonb('participant_emails').$type<string[]>().notNull().default([]),
    participantNames: jsonb('participant_names').$type<string[]>().notNull().default([]),
    createdByUid: text('created_by_uid').notNull().default(''),
    createdByName: text('created_by_name').notNull().default(''),
    createdByEmail: text('created_by_email').notNull().default(''),
    messages: jsonb('messages')
      .$type<
        Array<{
          id: string;
          sender: string;
          senderUid?: string;
          senderEmail?: string;
          senderUsername?: string;
          role: string;
          text: string;
          mentions?: string[];
          time: string;
          sentAtIso?: string;
        }>
      >()
      .notNull()
      .default([]),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index('operation_chats_updated_at_idx').on(t.updatedAt),
    index('operation_chats_status_idx').on(t.status),
    index('operation_chats_target_master_idx').on(t.targetMasterId),
    index('operation_chats_target_email_idx').on(t.targetEmail),
  ]
);

export const inboxReadReceipts = pgTable(
  'inbox_read_receipts',
  {
    id: text('id').primaryKey(),
    threadKey: text('thread_key').notNull(),
    channel: text('channel').notNull(),
    entityId: text('entity_id').notNull(),
    readerUid: text('reader_uid').notNull(),
    readerName: text('reader_name').notNull().default(''),
    readerEmail: text('reader_email').notNull().default(''),
    readerRole: text('reader_role').notNull().default('data_operator'),
    lastReadAt: timestamp('last_read_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('inbox_read_receipts_thread_reader_uidx').on(t.threadKey, t.readerUid),
    index('inbox_read_receipts_thread_key_idx').on(t.threadKey),
    index('inbox_read_receipts_entity_idx').on(t.channel, t.entityId),
  ]
);

export const reportPresets = pgTable(
  'report_presets',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    reportId: text('report_id').notNull(),
    filterConfig: jsonb('filter_config').$type<Record<string, unknown>>().notNull().default({}),
    isShared: boolean('is_shared').notNull().default(false),
    ownerUid: text('owner_uid').notNull(),
    ownerEmail: text('owner_email').notNull().default(''),
    ownerName: text('owner_name').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index('report_presets_owner_idx').on(t.ownerUid),
    index('report_presets_report_idx').on(t.reportId),
  ]
);

export const userNotes = pgTable(
  'user_notes',
  {
    id: text('id').primaryKey(),
    ownerUid: text('owner_uid').notNull(),
    ownerEmail: text('owner_email').notNull().default(''),
    ownerRole: text('owner_role').notNull().default('client'),
    authorName: text('author_name').notNull().default(''),
    visibility: text('visibility').notNull().default('personal'), // 'personal' | 'team'
    mentions: jsonb('mentions').$type<string[]>().notNull().default([]),
    title: text('title').notNull().default(''),
    content: text('content').notNull().default(''),
    color: text('color').notNull().default('silk'),
    pinned: boolean('pinned').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index('user_notes_owner_uid_idx').on(t.ownerUid),
    index('user_notes_owner_updated_idx').on(t.ownerUid, t.updatedAt),
    index('user_notes_visibility_updated_idx').on(t.visibility, t.updatedAt),
  ]
);

// =========================================================================
// 9. Shareable Direct Party Sales Order Requirement Links
// =========================================================================

export const orderShareLinks = pgTable(
  'order_share_links',
  {
    id: text('id').primaryKey(),
    token: text('token').notNull(),
    partyId: text('party_id').notNull(),
    partyName: text('party_name').notNull(),
    partyCode: text('party_code').notNull().default(''),
    partyCity: text('party_city').notNull().default(''),
    noteForParty: text('note_for_party').notNull().default(''),
    hideRates: boolean('hide_rates').notNull().default(true),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    revoked: boolean('revoked').notNull().default(false),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    revokedByName: text('revoked_by_name').notNull().default(''),
    revokedByEmail: text('revoked_by_email').notNull().default(''),
    submissionCount: integer('submission_count').notNull().default(0),
    lastSubmittedAt: timestamp('last_submitted_at', { withTimezone: true }),
    lastOrderNumber: text('last_order_number').notNull().default(''),
    createdByUid: text('created_by_uid').notNull().default(''),
    createdByName: text('created_by_name').notNull().default(''),
    createdByEmail: text('created_by_email').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('order_share_links_token_uidx').on(t.token),
    index('order_share_links_party_id_idx').on(t.partyId),
    index('order_share_links_created_at_idx').on(t.createdAt),
  ]
);

// =========================================================================
// 10. BlackBerry Red Asterisk User Notifications & Preferences
// =========================================================================

export const userNotifications = pgTable(
  'user_notifications',
  {
    id: text('id').primaryKey(),
    recipientUid: text('recipient_uid').notNull().default(''),
    recipientEmail: text('recipient_email').notNull(),
    kind: text('kind').notNull().default('reply'), // 'mention' | 'reply' | 'assignment'
    priority: text('priority').notNull().default('normal'), // 'high' | 'normal'
    sourceType: text('source_type').notNull(), // 'order_chat' | 'order_remark' | 'ticket' | 'packing_slip' | 'direct_chat' | 'team_note' | 'task' | 'duty_assignment'
    sourceId: text('source_id').notNull(),
    sourceRef: text('source_ref').notNull().default(''),
    actorUid: text('actor_uid').notNull().default(''),
    actorName: text('actor_name').notNull().default(''),
    actorEmail: text('actor_email').notNull().default(''),
    actorRole: text('actor_role').notNull().default(''),
    title: text('title').notNull().default(''),
    excerpt: text('excerpt').notNull().default(''),
    mentionedHandle: text('mentioned_handle').notNull().default(''),
    isRead: boolean('is_read').notNull().default(false),
    readAt: timestamp('read_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index('user_notifications_recipient_email_idx').on(t.recipientEmail, t.createdAt),
    index('user_notifications_recipient_unread_idx').on(t.recipientEmail, t.isRead, t.createdAt),
    index('user_notifications_recipient_uid_idx').on(t.recipientUid, t.createdAt),
    index('user_notifications_source_idx').on(t.sourceType, t.sourceId),
  ]
);

export const userNotificationPreferences = pgTable(
  'user_notification_preferences',
  {
    id: text('id').primaryKey(),
    userUid: text('user_uid').notNull().default(''),
    userEmail: text('user_email').notNull().unique(),
    muted: boolean('muted').notNull().default(false),
    mentionsOnly: boolean('mentions_only').notNull().default(false),
    dndMode: text('dnd_mode').notNull().default('off'), // 'off' | 'until' | 'always'
    dndUntil: timestamp('dnd_until', { withTimezone: true }),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index('user_notification_prefs_uid_idx').on(t.userUid),
  ]
);

export const tawkIntegrationSettings = pgTable('tawk_integration_settings', {
  id: text('id').primaryKey(), // singleton 'default'
  enabled: boolean('enabled').notNull().default(false),
  propertyId: text('property_id').notNull().default(''),
  widgetId: text('widget_id').notNull().default(''),
  enableClientPortals: boolean('enable_client_portals').notNull().default(true),
  enablePublicOrderForm: boolean('enable_public_order_form').notNull().default(true),
  autoIdentify: boolean('auto_identify').notNull().default(true),
  defaultTags: jsonb('default_tags').$type<string[]>().notNull().default([]),
  updatedByName: text('updated_by_name').notNull().default(''),
  updatedByEmail: text('updated_by_email').notNull().default(''),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const encryptedIntegrationSecrets = pgTable('encrypted_integration_secrets', {
  keyId: text('key_id').primaryKey(),
  label: text('label').notNull().default(''),
  ciphertext: text('ciphertext').notNull(),
  maskedHint: text('masked_hint').notNull().default(''),
  keyMode: text('key_mode').notNull().default('master_env'),
  updatedByUid: text('updated_by_uid').notNull().default(''),
  updatedByEmail: text('updated_by_email').notNull().default(''),
  updatedByName: text('updated_by_name').notNull().default(''),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

// =========================================================================
// 11. Automated Dispatch & Delay Alerts Rules & Delivery Logs
// =========================================================================

export const dispatchAlertRules = pgTable('dispatch_alert_rules', {
  id: text('id').primaryKey(), // singleton 'default'
  enableDispatchPacking: boolean('enable_dispatch_packing').notNull().default(true),
  enableDelayOverdue: boolean('enable_delay_overdue').notNull().default(true),
  enableOrderMilestone: boolean('enable_order_milestone').notNull().default(true),
  enableDailyDigest: boolean('enable_daily_digest').notNull().default(true),
  gmailAutoSend: boolean('gmail_auto_send').notNull().default(true),
  notifyParty: boolean('notify_party').notNull().default(true),
  notifyAgent: boolean('notify_agent').notNull().default(true),
  notifyInternalStaff: boolean('notify_internal_staff').notNull().default(true),
  internalStaffEmails: jsonb('internal_staff_emails').$type<string[]>().notNull().default([]),
  overdueGraceDays: integer('overdue_grace_days').notNull().default(0),
  stalePendingDays: integer('stale_pending_days').notNull().default(5),
  dailyDigestHour: integer('daily_digest_hour').notNull().default(9),
  lastDigestDate: text('last_digest_date').notNull().default(''),
  whatsappDispatchTemplate: text('whatsapp_dispatch_template').notNull().default(''),
  whatsappDelayTemplate: text('whatsapp_delay_template').notNull().default(''),
  whatsappMilestoneTemplate: text('whatsapp_milestone_template').notNull().default(''),
  updatedByUid: text('updated_by_uid').notNull().default(''),
  updatedByName: text('updated_by_name').notNull().default(''),
  updatedByEmail: text('updated_by_email').notNull().default(''),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const dispatchAlertLogs = pgTable(
  'dispatch_alert_logs',
  {
    id: text('id').primaryKey(),
    dedupeKey: text('dedupe_key').notNull().default(''),
    triggerType: text('trigger_type').notNull(), // 'dispatch_packing' | 'delay_overdue' | 'order_milestone' | 'daily_digest'
    channel: text('channel').notNull(), // 'gmail' | 'whatsapp_copy'
    recipientType: text('recipient_type').notNull(), // 'party' | 'agent' | 'staff'
    recipientName: text('recipient_name').notNull().default(''),
    recipientTarget: text('recipient_target').notNull().default(''),
    entityType: text('entity_type').notNull().default(''), // 'order' | 'packing_slip' | 'bale_movement' | 'digest'
    entityId: text('entity_id').notNull().default(''),
    entityRef: text('entity_ref').notNull().default(''),
    partyName: text('party_name').notNull().default(''),
    subject: text('subject').notNull().default(''),
    messagePreview: text('message_preview').notNull().default(''),
    status: text('status').notNull().default('sent'), // 'sent' | 'copied' | 'failed'
    errorMessage: text('error_message').notNull().default(''),
    autoTriggered: boolean('auto_triggered').notNull().default(false),
    triggeredByUid: text('triggered_by_uid').notNull().default(''),
    triggeredByName: text('triggered_by_name').notNull().default(''),
    triggeredByEmail: text('triggered_by_email').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index('dispatch_alert_logs_created_at_idx').on(t.createdAt),
    index('dispatch_alert_logs_trigger_type_idx').on(t.triggerType),
    index('dispatch_alert_logs_dedupe_key_idx').on(t.dedupeKey),
    index('dispatch_alert_logs_entity_idx').on(t.entityType, t.entityId),
  ]
);

// =========================================================================
// 12. Order Bookmarks & Color-Coded Bookmark Tags
// =========================================================================

export const bookmarkTags = pgTable(
  'bookmark_tags',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    colorKey: text('color_key').notNull().default('indigo'),
    description: text('description').notNull().default(''),
    isSystem: boolean('is_system').notNull().default(false),
    ownerUid: text('owner_uid').notNull().default(''),
    ownerEmail: text('owner_email').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index('bookmark_tags_name_idx').on(t.name),
    index('bookmark_tags_owner_idx').on(t.ownerUid),
  ]
);

export const orderBookmarks = pgTable(
  'order_bookmarks',
  {
    id: text('id').primaryKey(),
    orderId: text('order_id').notNull(),
    tagId: text('tag_id').notNull(),
    note: text('note').notNull().default(''),
    visibility: text('visibility').notNull().default('team'), // 'personal' | 'team'
    ownerUid: text('owner_uid').notNull(),
    ownerName: text('owner_name').notNull().default(''),
    ownerEmail: text('owner_email').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('order_bookmarks_owner_order_uidx').on(t.ownerUid, t.orderId),
    index('order_bookmarks_order_id_idx').on(t.orderId),
    index('order_bookmarks_tag_id_idx').on(t.tagId),
    index('order_bookmarks_visibility_idx').on(t.visibility),
  ]
);

// =========================================================================
// 13. Item Design Catalogue Photos & Revocable Public Share Links
// =========================================================================

export const itemCataloguePhotos = pgTable(
  'item_catalogue_photos',
  {
    id: text('id').primaryKey(),
    itemId: text('item_id').notNull(),
    caption: text('caption').notNull().default(''),
    sortOrder: integer('sort_order').notNull().default(0),
    isCover: boolean('is_cover').notNull().default(false),
    mimeType: text('mime_type').notNull(),
    fileName: text('file_name').notNull().default(''),
    byteSize: integer('byte_size').notNull().default(0),
    imageBase64: text('image_base64').notNull(),
    uploadedByUid: text('uploaded_by_uid').notNull().default(''),
    uploadedByName: text('uploaded_by_name').notNull().default(''),
    uploadedByEmail: text('uploaded_by_email').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index('item_catalogue_photos_item_id_idx').on(t.itemId),
    index('item_catalogue_photos_item_sort_idx').on(t.itemId, t.sortOrder),
  ]
);

export const catalogueShareLinks = pgTable(
  'catalogue_share_links',
  {
    id: text('id').primaryKey(),
    token: text('token').notNull(),
    label: text('label').notNull().default('Design Catalogue'),
    noteForVisitors: text('note_for_visitors').notNull().default(''),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    revoked: boolean('revoked').notNull().default(false),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    revokedByName: text('revoked_by_name').notNull().default(''),
    revokedByEmail: text('revoked_by_email').notNull().default(''),
    viewCount: integer('view_count').notNull().default(0),
    lastViewedAt: timestamp('last_viewed_at', { withTimezone: true }),
    createdByUid: text('created_by_uid').notNull().default(''),
    createdByName: text('created_by_name').notNull().default(''),
    createdByEmail: text('created_by_email').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('catalogue_share_links_token_uidx').on(t.token),
    index('catalogue_share_links_created_at_idx').on(t.createdAt),
  ]
);

// =========================================================================
// Drizzle Relations
// =========================================================================

export const agentsRelations = relations(agents, ({ many }) => ({
  parties: many(parties),
}));

export const partiesRelations = relations(parties, ({ one }) => ({
  agent: one(agents, {
    fields: [parties.agentId],
    references: [agents.id],
  }),
}));

export const taskListsRelations = relations(taskLists, ({ many }) => ({
  tasks: many(tasks),
}));

export const tasksRelations = relations(tasks, ({ one }) => ({
  list: one(taskLists, {
    fields: [tasks.listId],
    references: [taskLists.id],
  }),
}));

