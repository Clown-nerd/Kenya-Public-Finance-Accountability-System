import { z } from 'zod';

export const ScrapedProcurementRowSchema = z.object({
  ppra_reference: z.string().min(1, 'PPRA reference is required'),
  ministry_id: z
    .number()
    .int()
    .positive('Ministry ID must be a positive integer'),
  supplier_name: z.string().min(1, 'Supplier name is required'),
  contract_value: z
    .number()
    .int()
    .positive('Contract value must be a positive integer'),
  award_date: z.date({
    required_error: 'Award date is required',
    invalid_type_error: 'Award date must be a valid Date object',
  }),
});

export type ScrapedProcurementRow = z.infer<typeof ScrapedProcurementRowSchema>;
