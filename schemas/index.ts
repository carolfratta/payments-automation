import Ajv, { JSONSchemaType } from 'ajv';
import { expect } from '@playwright/test';

const ajv = new Ajv({ allErrors: true });

const date = { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$' } as const;
const cents = { type: 'integer', minimum: 0 } as const;

export const paymentSchema = {
  type: 'object',
  required: ['id', 'amount', 'method', 'status', 'refunded_amount', 'created_at'],
  properties: {
    id: { type: 'string', minLength: 1 },
    amount: { type: 'integer', minimum: 1 },
    method: { enum: ['pix', 'credit_card', 'boleto'] },
    status: { enum: ['pending', 'approved', 'declined', 'in_review', 'partially_refunded', 'refunded'] },
    refunded_amount: cents,
    created_at: { type: 'string' },
    installments: { type: 'integer', minimum: 1, maximum: 12 },
    decline_reason: { type: 'string' },
    pix: { type: 'object', required: ['qr_code', 'expires_in'] },
    boleto: { type: 'object', required: ['barcode', 'due_days'] },
    antifraud: { type: 'object', required: ['score', 'decision'] },
    split: {
      type: 'array',
      items: { type: 'object', required: ['recipient_id', 'percentage'], properties: { recipient_id: { type: 'string' }, percentage: { type: 'number' } } },
    },
  },
  additionalProperties: false,
} as const;

const chargeSchema = {
  type: 'object',
  required: ['cycle', 'amount', 'date', 'status', 'split'],
  properties: {
    cycle: { type: 'integer', minimum: 1 },
    amount: cents,
    date,
    status: { enum: ['approved'] },
    split: {
      type: 'object',
      required: ['affiliate', 'producer'],
      properties: { affiliate: cents, producer: cents },
      additionalProperties: false,
    },
  },
  additionalProperties: false,
} as const;

export const subscriptionSchema = {
  type: 'object',
  required: ['id', 'status', 'plan', 'commission_pct', 'start_date', 'charges', 'cycle', 'next_charge'],
  properties: {
    id: { type: 'string', minLength: 1 },
    status: { enum: ['active', 'canceled'] },
    plan: {
      type: 'object',
      required: ['interval', 'amount', 'first_amount'],
      properties: { interval: { enum: ['monthly', 'semiannual', 'annual'] }, amount: cents, first_amount: cents },
    },
    commission_pct: { type: 'number', minimum: 0, maximum: 100 },
    start_date: date,
    charges: { type: 'array', items: chargeSchema },
    cycle: { type: 'integer', minimum: 1 },
    next_charge: {
      type: ['object', 'null'],
      required: ['cycle', 'amount', 'due_date'],
      properties: { cycle: { type: 'integer' }, amount: cents, due_date: date },
    },
  },
  additionalProperties: false,
} as const;

export const errorSchema = {
  type: 'object',
  required: ['error'],
  properties: {
    error: { type: 'string', minLength: 1 },
    details: { type: 'array', items: { type: 'string' }, minItems: 1 },
    decline_reason: { type: 'string' },
  },
  additionalProperties: false,
} as const;

/** Valida o corpo da resposta contra um JSON Schema, exibindo todos os erros encontrados. */
export function expectSchema(body: unknown, schema: object) {
  const validate = ajv.compile(schema as JSONSchemaType<unknown>);
  const valid = validate(body);
  expect(valid, `Resposta fora do contrato: ${ajv.errorsText(validate.errors)}`).toBe(true);
}

export const balanceSchema = {
  type: 'object',
  required: ['recipient_id', 'available', 'withdrawn', 'payables'],
  properties: {
    recipient_id: { type: 'string' },
    available: { type: 'integer' },
    withdrawn: { type: 'integer', minimum: 0 },
    payables: {
      type: 'array',
      items: {
        type: 'object',
        required: ['payment_id', 'type', 'amount'],
        properties: { payment_id: { type: 'string' }, type: { enum: ['credit', 'refund'] }, amount: { type: 'integer' } },
        additionalProperties: false,
      },
    },
  },
  additionalProperties: false,
} as const;
