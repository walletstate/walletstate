import type { AccountRole, AccountType, FolderKind } from '../../../api/generated';
import type { IconName } from '../../../ui/icon/icons';

/** The type of an account as a word, e.g. in the edit dialog. */
export function typeName(type: AccountType): string {
  switch (type) {
    case 'Asset':
      return $localize`:@@account.type.Asset:Asset`;
    case 'Liability':
      return $localize`:@@account.type.Liability:Liability`;
    case 'Equity':
      return $localize`:@@account.type.Equity:Equity`;
    case 'Income':
      return $localize`:@@account.type.Income:Income`;
    case 'Expense':
      return $localize`:@@account.type.Expense:Expense`;
  }
}

/** The pill an account row carries: liabilities and equity only. */
export function typePill(type: AccountType): string | undefined {
  return type === 'Liability' || type === 'Equity' ? typeName(type) : undefined;
}

export function typeIcon(type: AccountType): IconName {
  switch (type) {
    case 'Asset':
    case 'Liability':
      return 'card';
    case 'Equity':
      return 'coin';
    case 'Income':
      return 'upload';
    case 'Expense':
      return 'cart';
  }
}

export function typeTone(type: AccountType): 'accent' | 'warn' | undefined {
  return type === 'Liability' ? 'warn' : type === 'Asset' ? 'accent' : undefined;
}

export interface SystemAccountText {
  readonly name: string;
  readonly about: string;
  readonly icon: IconName;
}

export function systemText(role: AccountRole): SystemAccountText {
  switch (role) {
    case 'Conversion':
      return {
        name: $localize`:@@account.role.Conversion:Conversion`,
        about: $localize`:@@account.role.ConversionAbout:Currency exchanges and asset purchases`,
        icon: 'swap',
      };
    case 'Opening':
      return {
        name: $localize`:@@account.role.Opening:Opening balances`,
        about: $localize`:@@account.role.OpeningAbout:Balances at the start of bookkeeping`,
        icon: 'flag',
      };
    case 'Unsorted':
      return {
        name: $localize`:@@account.role.Unsorted:Unsorted`,
        about: $localize`:@@account.role.UnsortedAbout:Imported movements that have no counterpart yet`,
        icon: 'inbox',
      };
  }
}

/** Words that differ between the accounts tab and the category tabs. */
export interface KindText {
  readonly newItem: string;
  readonly newHere: string;
  readonly emptyHeading: string;
  readonly emptyText: string;
  readonly treeLabel: string;
  readonly newHeading: string;
  readonly editHeading: string;
  readonly created: string;
}

export function kindText(kind: FolderKind): KindText {
  switch (kind) {
    case 'Income':
      return {
        newItem: $localize`:@@accounts.newIncome:New category`,
        newHere: $localize`:@@accounts.newIncomeHere:New category here`,
        emptyHeading: $localize`:@@accounts.emptyIncome:No income categories yet`,
        emptyText: $localize`:@@accounts.emptyIncomeText:Income categories show where money comes from: salary, interest, gifts. Group them into folders.`,
        treeLabel: $localize`:@@accounts.treeIncome:Income`,
        newHeading: $localize`:@@account.newCategory:New category`,
        editHeading: $localize`:@@account.editCategory:Edit category`,
        created: $localize`:@@account.createdCategory:Category created`,
      };
    case 'Expense':
      return {
        newItem: $localize`:@@accounts.newExpense:New category`,
        newHere: $localize`:@@accounts.newExpenseHere:New category here`,
        emptyHeading: $localize`:@@accounts.emptyExpense:No expense categories yet`,
        emptyText: $localize`:@@accounts.emptyExpenseText:Categories show where money goes: groceries, home, transport. Group them into folders.`,
        treeLabel: $localize`:@@accounts.treeExpense:Expenses`,
        newHeading: $localize`:@@account.newCategory:New category`,
        editHeading: $localize`:@@account.editCategory:Edit category`,
        created: $localize`:@@account.createdCategory:Category created`,
      };
    default:
      return {
        newItem: $localize`:@@accounts.newAccount:New account`,
        newHere: $localize`:@@accounts.newAccountHere:New account here`,
        emptyHeading: $localize`:@@accounts.emptyAccounts:No accounts yet`,
        emptyText: $localize`:@@accounts.emptyAccountsText:Accounts hold your money and debts: cards, cash, deposits, loans. Group them into folders.`,
        treeLabel: $localize`:@@accounts.treeAccounts:Accounts`,
        newHeading: $localize`:@@account.newAccount:New account`,
        editHeading: $localize`:@@account.editAccount:Edit account`,
        created: $localize`:@@account.createdAccount:Account created`,
      };
  }
}

export const retiredPill = (): string => $localize`:@@account.retired:Archived`;
