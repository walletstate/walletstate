import type { Rule } from '../../api/generated';

/** What a field must look like, for each named `pattern` format the server uses. */
const formats: Readonly<Record<string, string>> = {
  username: $localize`:@@rule.pattern.username:Lowercase Latin letters, digits, dot, _ or -.`,
  ticker: $localize`:@@rule.pattern.ticker:The ticker cannot contain spaces.`,
  identifierKey: $localize`:@@rule.pattern.identifierKey:Lowercase Latin letters, digits, dot, _ or -.`,
  jsonPath: $localize`:@@rule.pattern.jsonPath:A path from the row, such as amount or data.item[0].name; start with $. to count from the root.`,
  columnNumber: $localize`:@@rule.pattern.columnNumber:Without column names, use the column number: 1 or more.`,
  datePattern: $localize`:@@rule.pattern.datePattern:EpochSeconds, EpochMillis, Iso or a pattern such as dd.MM.yyyy HH:mm.`,
  inviteCode: $localize`:@@rule.pattern.inviteCode:An invitation code has 12 letters and digits, such as K7MP-Q2RT-X9AB.`,
  zone: $localize`:@@rule.pattern.zone:Pick a time zone from the list.`,
};

/** The message for a rule a field breaks, from the server's `ValidationFailed` or a matching client check. */
export function ruleText(rule: Rule): string {
  switch (rule.kind) {
    case 'required':
      return $localize`:@@rule.required:Fill in this field.`;
    case 'minLength':
      return $localize`:@@rule.minLength:Minimum characters: ${rule.minLength}:min:.`;
    case 'maxLength':
      return $localize`:@@rule.maxLength:Maximum characters: ${rule.maxLength}:max:.`;
    case 'pattern':
      return formats[rule.format] ?? $localize`:@@rule.pattern:The format is not valid.`;
    case 'min':
      return $localize`:@@rule.min:The value must be at least ${rule.min}:min:.`;
    case 'max':
      return $localize`:@@rule.max:The value must be at most ${rule.max}:max:.`;
    case 'unique':
      return $localize`:@@rule.unique:This key is already used.`;
    case 'positive':
      return $localize`:@@rule.positive:Must be greater than zero.`;
    case 'negative':
      return $localize`:@@rule.negative:Must be less than zero.`;
    case 'nonZero':
      return $localize`:@@rule.nonZero:Must not be zero.`;
    case 'matches':
      return $localize`:@@rule.matches:The values do not match.`;
    case 'conflicts':
      return $localize`:@@rule.conflicts:Cannot be used together with “${rule.field}:field:”.`;
    case 'notBefore':
      return $localize`:@@rule.notBefore:Must not be before “${rule.field}:field:”.`;
    case 'oneOf': {
      const values = rule.values.join(', ');
      return $localize`:@@rule.oneOf:Choose one of: ${values}:values:.`;
    }
  }
}
