// Shared text-input/select styling for the app's plain HTML forms
// (SignupScreen's self-signup, SchoolScreen's admin registration forms) —
// factored out after both screens had grown byte-for-byte identical
// border/focus/error logic, differing only in padding size.
export type FormFieldSize = 'default' | 'compact';

const PADDING: Record<FormFieldSize, string> = {
  default: 'py-[13px] px-[15px]',
  compact: 'py-[11px] px-[13px]',
};

const ROUNDING: Record<FormFieldSize, string> = {
  default: 'rounded-[14px]',
  compact: 'rounded-[12px]',
};

const TEXT_SIZE: Record<FormFieldSize, string> = {
  default: 'text-[14.5px]',
  compact: 'text-[14px]',
};

export function inputClass(hasError = false, size: FormFieldSize = 'default') {
  return `w-full ${PADDING[size]} border-2 ${ROUNDING[size]} font-sans font-bold ${TEXT_SIZE[size]} text-text bg-[#F8FAFC] outline-none focus:bg-white ${
    hasError ? 'border-danger focus:border-danger' : 'border-border focus:border-primary'
  }`;
}

export function selectClass(hasError = false, size: FormFieldSize = 'default') {
  return `w-full ${PADDING[size]} border-2 ${ROUNDING[size]} font-sans font-bold ${TEXT_SIZE[size]} text-text bg-[#F8FAFC] outline-none appearance-none focus:bg-white disabled:opacity-50 disabled:cursor-not-allowed ${
    hasError ? 'border-danger focus:border-danger' : 'border-border focus:border-primary'
  }`;
}
