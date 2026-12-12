import { Transform } from 'class-transformer';
import { Matches, ValidationOptions } from 'class-validator';

// Shared input formats. The frontend mirrors these in src/utils/validation.ts.

// A person's name: letters (any language), spaces, dots, apostrophes and hyphens. No digits.
export const PERSON_NAME_PATTERN = /^\p{L}[\p{L}\p{M} .'-]*$/u;

// Phone after normalisation: optional leading +, then 10 to 15 digits.
export const PHONE_PATTERN = /^\+?\d{10,15}$/;

// Machine code: letters, digits and hyphens (for example 30089).
export const MACHINE_CODE_PATTERN = /^[A-Za-z0-9-]+$/;

// POS ID: letters, digits, hyphens and underscores, 1 to 64 characters.
export const POS_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

// One line of text with no control characters (tabs, newlines and the like).
export const SINGLE_LINE_PATTERN = /^[^\p{Cc}]*$/u;

// Trims, then removes spaces, hyphens, dots and brackets so "+91 98200-12345" becomes "+919820012345".
export const NormalizePhone = (): PropertyDecorator =>
  Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().replace(/[\s\-.()]/g, '') : value,
  );

export const IsPersonName = (options?: ValidationOptions): PropertyDecorator =>
  Matches(PERSON_NAME_PATTERN, {
    message: '$property may contain only letters, spaces, dots, apostrophes and hyphens',
    ...options,
  });

export const IsPhone = (options?: ValidationOptions): PropertyDecorator =>
  Matches(PHONE_PATTERN, {
    message: '$property must be 10 to 15 digits, optionally starting with +',
    ...options,
  });

export const IsMachineCode = (options?: ValidationOptions): PropertyDecorator =>
  Matches(MACHINE_CODE_PATTERN, {
    message: '$property may contain only letters, digits and hyphens',
    ...options,
  });

export const IsPosId = (options?: ValidationOptions): PropertyDecorator =>
  Matches(POS_ID_PATTERN, {
    message: 'each POS ID must be 1 to 64 letters, digits, hyphens or underscores',
    ...options,
  });

export const IsSingleLine = (options?: ValidationOptions): PropertyDecorator =>
  Matches(SINGLE_LINE_PATTERN, { message: '$property must be a single line of text', ...options });
