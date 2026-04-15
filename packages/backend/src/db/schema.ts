import {
  pgTable,
  uuid,
  varchar,
  text,
  timestamp,
  jsonb,
  pgEnum,
  integer,
  real,
} from 'drizzle-orm/pg-core';
import { relations } from 'drizzle-orm';

// ─── Enums ───────────────────────────────────────────────

export const workflowStatusEnum = pgEnum('workflow_status', [
  'created',
  'planning',
  'in_progress',
  'waiting_approval',
  'completed',
  'failed',
  'escalated',
]);

export const taskStatusEnum = pgEnum('task_status', [
  'pending',
  'assigned',
  'in_progress',
  'waiting_approval',
  'completed',
  'failed',
  'skipped',
]);

export const approvalStatusEnum = pgEnum('approval_status', [
  'pending',
  'approved',
  'rejected',
]);

export const appointmentStatusEnum = pgEnum('appointment_status', [
  'booked',
  'provisional',
  'confirmed',
  'rescheduled',
  'cancelled',
  'completed',
  'no_show',
]);

// ─── Patients ────────────────────────────────────────────

export const patients = pgTable('patients', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: varchar('name', { length: 255 }).notNull(),
  dob: varchar('dob', { length: 10 }).notNull(), // YYYY-MM-DD
  phone: varchar('phone', { length: 20 }).notNull(),
  mrn: varchar('mrn', { length: 100 }),
  clinicalInfo: jsonb('clinical_info').$type<Record<string, unknown>>().default({}),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// ─── Imaging Orders ───────────────────────────────────────

export const imagingOrders = pgTable('imaging_orders', {
  id: uuid('id').defaultRandom().primaryKey(),
  patientId: uuid('patient_id')
    .notNull()
    .references(() => patients.id),
  orderingPhysician: varchar('ordering_physician', { length: 255 }).notNull(),
  modality: varchar('modality', { length: 100 }).notNull(),
  bodyPart: varchar('body_part', { length: 100 }).notNull(),
  clinicalIndication: text('clinical_indication').notNull(),
  contrastRequired: varchar('contrast_required', { length: 50 }).default('no').notNull(),
  priority: varchar('priority', { length: 50 }).default('routine').notNull(), // routine, urgent, stat
  status: varchar('status', { length: 50 }).default('pending').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// ─── Scanners ─────────────────────────────────────────────

export const scanners = pgTable('scanners', {
  id: varchar('id', { length: 50 }).primaryKey(),
  name: varchar('name', { length: 255 }).notNull(),
  modality: varchar('modality', { length: 100 }).notNull(),
  location: varchar('location', { length: 255 }).notNull(),
  status: varchar('status', { length: 50 }).default('online').notNull(), // online, offline, maintenance, busy
  capabilities: jsonb('capabilities').$type<Record<string, unknown>>().default({}),
  lastHeartbeat: timestamp('last_heartbeat'),
});

// ─── Scan Slots ───────────────────────────────────────────

export const scanSlots = pgTable('scan_slots', {
  id: uuid('id').defaultRandom().primaryKey(),
  orderId: uuid('order_id').references(() => imagingOrders.id),
  scannerId: varchar('scanner_id', { length: 50 }).references(() => scanners.id),
  technologistId: varchar('technologist_id', { length: 100 }),
  scheduledTime: timestamp('scheduled_time').notNull(),
  durationMinutes: integer('duration_minutes').notNull(),
  status: appointmentStatusEnum('status').default('booked').notNull(),
});

// ─── Radiologists ─────────────────────────────────────────

export const radiologists = pgTable('radiologists', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: varchar('name', { length: 255 }).notNull(),
  subspecialty: varchar('subspecialty', { length: 100 }),
  shiftSchedule: jsonb('shift_schedule').$type<Record<string, unknown>>().default({}),
  currentLoad: integer('current_load').default(0).notNull(),
});

// ─── AI Triage Results ────────────────────────────────────

export const aiTriageResults = pgTable('ai_triage_results', {
  id: uuid('id').defaultRandom().primaryKey(),
  orderId: uuid('order_id')
    .notNull()
    .references(() => imagingOrders.id),
  modelName: varchar('model_name', { length: 100 }).notNull(),
  finding: varchar('finding', { length: 255 }).notNull(),
  confidence: real('confidence').notNull(),
  urgencyLevel: varchar('urgency_level', { length: 50 }).notNull(), // normal, abnormal, critical
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// ─── Workflows ───────────────────────────────────────────

export const workflows = pgTable('workflows', {
  id: uuid('id').defaultRandom().primaryKey(),
  orderId: uuid('order_id').references(() => imagingOrders.id),
  type: varchar('type', { length: 100 }).notNull(),
  status: workflowStatusEnum('status').default('created').notNull(),
  context: jsonb('context').$type<Record<string, unknown>>().default({}),
  result: jsonb('result').$type<Record<string, unknown>>(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
  completedAt: timestamp('completed_at'),
});

// ─── Workflow Tasks ──────────────────────────────────────

export const workflowTasks = pgTable('workflow_tasks', {
  id: uuid('id').defaultRandom().primaryKey(),
  workflowId: uuid('workflow_id')
    .notNull()
    .references(() => workflows.id),
  agent: varchar('agent', { length: 100 }).notNull(),
  type: varchar('type', { length: 100 }).notNull(),
  status: taskStatusEnum('status').default('pending').notNull(),
  input: jsonb('input').$type<Record<string, unknown>>().default({}),
  output: jsonb('output').$type<Record<string, unknown>>(),
  dependsOn: jsonb('depends_on').$type<string[]>().default([]), // task IDs
  priority: integer('priority').default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
  completedAt: timestamp('completed_at'),
});

// ─── Audit Logs ──────────────────────────────────────────

export const auditLogs = pgTable('audit_logs', {
  id: uuid('id').defaultRandom().primaryKey(),
  workflowId: uuid('workflow_id').references(() => workflows.id),
  taskId: uuid('task_id').references(() => workflowTasks.id),
  agent: varchar('agent', { length: 100 }).notNull(),
  action: varchar('action', { length: 255 }).notNull(),
  details: jsonb('details').$type<Record<string, unknown>>().default({}),
  timestamp: timestamp('timestamp').defaultNow().notNull(),
});

// ─── Approval Requests ───────────────────────────────────

export const approvalRequests = pgTable('approval_requests', {
  id: uuid('id').defaultRandom().primaryKey(),
  workflowId: uuid('workflow_id')
    .notNull()
    .references(() => workflows.id),
  taskId: uuid('task_id').references(() => workflowTasks.id),
  action: varchar('action', { length: 255 }).notNull(),
  reason: text('reason').notNull(),
  details: jsonb('details').$type<Record<string, unknown>>().default({}),
  status: approvalStatusEnum('status').default('pending').notNull(),
  decidedBy: varchar('decided_by', { length: 255 }),
  decidedAt: timestamp('decided_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// ─── Relations ───────────────────────────────────────────

export const imagingOrdersRelations = relations(imagingOrders, ({ one, many }) => ({
  patient: one(patients, {
    fields: [imagingOrders.patientId],
    references: [patients.id],
  }),
  scanSlots: many(scanSlots),
  aiTriageResults: many(aiTriageResults),
  workflows: many(workflows),
}));

export const scanSlotsRelations = relations(scanSlots, ({ one }) => ({
  order: one(imagingOrders, {
    fields: [scanSlots.orderId],
    references: [imagingOrders.id],
  }),
  scanner: one(scanners, {
    fields: [scanSlots.scannerId],
    references: [scanners.id],
  }),
}));

export const aiTriageResultsRelations = relations(aiTriageResults, ({ one }) => ({
  order: one(imagingOrders, {
    fields: [aiTriageResults.orderId],
    references: [imagingOrders.id],
  }),
}));

export const workflowsRelations = relations(workflows, ({ one, many }) => ({
  order: one(imagingOrders, {
    fields: [workflows.orderId],
    references: [imagingOrders.id],
  }),
  tasks: many(workflowTasks),
  auditLogs: many(auditLogs),
  approvalRequests: many(approvalRequests),
}));

export const workflowTasksRelations = relations(workflowTasks, ({ one }) => ({
  workflow: one(workflows, {
    fields: [workflowTasks.workflowId],
    references: [workflows.id],
  }),
}));

export const auditLogsRelations = relations(auditLogs, ({ one }) => ({
  workflow: one(workflows, {
    fields: [auditLogs.workflowId],
    references: [workflows.id],
  }),
}));

export const approvalRequestsRelations = relations(approvalRequests, ({ one }) => ({
  workflow: one(workflows, {
    fields: [approvalRequests.workflowId],
    references: [workflows.id],
  }),
}));
