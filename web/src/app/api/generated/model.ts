// Generated from the server's endpoint declarations by WebClientGen. Do not edit.

export type AccessTokenId = string & { readonly __brand: 'AccessTokenId' };

export type AccountId = string & { readonly __brand: 'AccountId' };

export type AssetId = string & { readonly __brand: 'AssetId' };

export type DashboardId = string & { readonly __brand: 'DashboardId' };

export type DeliveryId = string & { readonly __brand: 'DeliveryId' };

export type EntryId = string & { readonly __brand: 'EntryId' };

export type FolderId = string & { readonly __brand: 'FolderId' };

export type ItemId = string & { readonly __brand: 'ItemId' };

export type LookupId = string & { readonly __brand: 'LookupId' };

export type MapperId = string & { readonly __brand: 'MapperId' };

export type PriceId = string & { readonly __brand: 'PriceId' };

export type PriceRunId = string & { readonly __brand: 'PriceRunId' };

export type SourceId = string & { readonly __brand: 'SourceId' };

export type SubjectId = string & { readonly __brand: 'SubjectId' };

export type TargetId = string & { readonly __brand: 'TargetId' };

export type UserId = string & { readonly __brand: 'UserId' };

export type WalletId = string & { readonly __brand: 'WalletId' };

export interface AuthOptions {
  readonly registrationEnabled: boolean;
  readonly rememberMeDays: number;
}

export interface Register {
  readonly username: string;
  readonly displayName: string;
  readonly password: string;
}

export interface Session {
  readonly user: User;
  readonly walletId?: WalletId | null;
  readonly expiresAt: string;
}

export interface User {
  readonly id: UserId;
  readonly username: string;
  readonly displayName: string;
  readonly role: UserRole;
  readonly createdAt: string;
}

export type UserRole =
  | 'User'
  | 'Admin';

export interface ValidationFailed {
  readonly fields: readonly FieldViolation[];
}

export interface FieldViolation {
  readonly field: string;
  readonly rule: Rule;
}

export type Rule =
  | { readonly kind: 'required' }
  | ({ readonly kind: 'minLength' } & MinLength)
  | ({ readonly kind: 'maxLength' } & MaxLength)
  | ({ readonly kind: 'pattern' } & Pattern)
  | ({ readonly kind: 'min' } & Min)
  | ({ readonly kind: 'max' } & Max)
  | { readonly kind: 'unique' }
  | { readonly kind: 'positive' }
  | { readonly kind: 'negative' }
  | { readonly kind: 'nonZero' }
  | ({ readonly kind: 'oneOf' } & OneOf)
  | ({ readonly kind: 'matches' } & Matches)
  | ({ readonly kind: 'conflicts' } & Conflicts)
  | ({ readonly kind: 'notBefore' } & NotBefore);

export interface MinLength {
  readonly minLength: number;
}

export interface MaxLength {
  readonly maxLength: number;
}

export interface Pattern {
  readonly format: string;
}

export interface Min {
  readonly min: number;
}

export interface Max {
  readonly max: number;
}

export interface OneOf {
  readonly values: readonly string[];
}

export interface Matches {
  readonly field: string;
}

export interface Conflicts {
  readonly field: string;
}

export interface NotBefore {
  readonly field: string;
}

export type RegistrationClosed = Record<string, never>;

export interface UsernameTaken {
  readonly username: string;
}

export interface SignIn {
  readonly username: string;
  readonly password: string;
  readonly rememberMe: boolean;
}

export type InvalidCredentials = Record<string, never>;

export interface UpdateProfile {
  readonly username: string;
  readonly displayName: string;
}

export interface ChangePassword {
  readonly currentPassword: string;
  readonly newPassword: string;
}

export interface IconUploadBody {
  readonly contentType: string;
  readonly content: string;
  readonly purposes: readonly string[];
  readonly keywords: readonly string[];
}

export interface IconView {
  readonly id: string;
  readonly scope: IconScope;
  readonly contentType: string;
  readonly purposes: readonly IconPurpose[];
  readonly keywords: readonly string[];
  readonly createdAt: string;
}

export type IconScope =
  | 'Global'
  | 'Wallet';

export type IconPurpose =
  | 'Accounts'
  | 'Categories'
  | 'Assets'
  | 'Subjects';

export interface IconLimitReached {
  readonly limit: number;
}

export interface IconEditBody {
  readonly purposes: readonly string[];
  readonly keywords: readonly string[];
}

export interface IconNotFound {
  readonly id: string;
}

export interface WalletSummary {
  readonly id: WalletId;
  readonly name: string;
  readonly role: WalletRole;
}

export type WalletRole =
  | 'Owner'
  | 'Member';

export interface CreateWallet {
  readonly name: string;
  readonly zone: string;
}

export interface Wallet {
  readonly id: WalletId;
  readonly name: string;
  readonly zone: string;
  readonly displayAsset?: AssetId | null;
  readonly createdBy: UserId;
  readonly createdAt: string;
}

export interface WalletNotFound {
  readonly id: WalletId;
}

export interface UpdateWallet {
  readonly name: string;
  readonly zone: string;
  readonly displayAsset?: AssetId | null;
}

export interface DisplayAssetNotEnabled {
  readonly asset: AssetId;
}

export type NotWalletOwner = Record<string, never>;

export interface ZoneList {
  readonly zones: readonly string[];
  readonly links: Readonly<Record<string, string>>;
}

export interface InviteView {
  readonly code: string;
  readonly validTo: string;
}

export interface JoinWallet {
  readonly code: string;
}

export interface AlreadyWalletMember {
  readonly wallet: WalletId;
}

export type InviteExpired = Record<string, never>;

export type InviteNotFound = Record<string, never>;

export interface AccessTokenView {
  readonly id: AccessTokenId;
  readonly name: string;
  readonly target: AccessTargetView;
  readonly scope: AccessScope;
  readonly hint: string;
  readonly createdAt: string;
  readonly expiresAt?: string | null;
  readonly lastUsedAt?: string | null;
  readonly expired: boolean;
}

export type AccessTargetView =
  | ({ readonly kind: 'Wallet' } & WalletTargetView)
  | { readonly kind: 'Admin' };

export interface WalletTargetView {
  readonly walletId: WalletId;
  readonly walletName: string;
}

export type AccessScope =
  | 'Read'
  | 'ReadWrite';

export interface CreateAccessToken {
  readonly name: string;
  readonly target: AccessTarget;
  readonly scope: AccessScope;
  readonly expiresInDays?: number | null;
}

export type AccessTarget =
  | ({ readonly kind: 'Wallet' } & WalletTarget)
  | { readonly kind: 'Admin' };

export interface WalletTarget {
  readonly walletId: WalletId;
}

export interface CreatedAccessToken {
  readonly token: AccessTokenView;
  readonly secret: string;
}

export type AccessTokenAdminRequired = Record<string, never>;

export interface AccessTokenLimitReached {
  readonly limit: number;
}

export interface AccessTokenWalletNotFound {
  readonly id: WalletId;
}

export interface AccessTokenNotFound {
  readonly id: AccessTokenId;
}

export interface AssetPage {
  readonly items: readonly AssetView[];
  readonly next?: string | null;
  readonly prev?: string | null;
}

export interface AssetView {
  readonly id: AssetId;
  readonly scope: AssetScope;
  readonly type: AssetType;
  readonly ticker: string;
  readonly name: string;
  readonly symbol?: string | null;
  readonly scale?: number | null;
  readonly identifiers: Readonly<Record<string, string>>;
  readonly icon?: string | null;
  readonly isActive: boolean;
}

export type AssetScope =
  | 'Global'
  | 'Wallet';

export type AssetType =
  | 'Fiat'
  | 'Crypto'
  | 'Bond'
  | 'Stock'
  | 'Fund'
  | 'Commodity'
  | 'RealEstate'
  | 'Other';

export interface AssetNotFound {
  readonly id: AssetId;
}

export interface AssetData {
  readonly type: string;
  readonly ticker: string;
  readonly name: string;
  readonly symbol?: string | null;
  readonly scale?: number | null;
  readonly identifiers: readonly AssetIdentifier[];
  readonly icon?: string | null;
}

export interface AssetIdentifier {
  readonly key: string;
  readonly value: string;
}

export interface WalletAssetLimitReached {
  readonly limit: number;
}

export interface AssetUpdate {
  readonly type: string;
  readonly ticker: string;
  readonly name: string;
  readonly symbol?: string | null;
  readonly scale?: number | null;
  readonly identifiers: readonly AssetIdentifier[];
  readonly icon?: string | null;
  readonly isActive: boolean;
}

export interface AssetTypeLocked {
  readonly id: AssetId;
}

export interface GlobalAssetReadOnly {
  readonly id: AssetId;
}

export interface WalletAssetView {
  readonly asset: AssetView;
  readonly folder?: FolderId | null;
  readonly idx: number;
  readonly displayName?: string | null;
  readonly icon?: string | null;
  readonly isActive: boolean;
}

export interface EnableAssetBody {
  readonly asset: AssetId;
}

export interface UpdateWalletAssetBody {
  readonly folder?: FolderId | null;
  readonly displayName?: string | null;
  readonly icon?: string | null;
}

export interface WalletAssetFolderNotFound {
  readonly folder: FolderId;
}

export interface WalletAssetNotFound {
  readonly asset: AssetId;
}

export interface MoveWalletAssetBody {
  readonly folder?: FolderId | null;
  readonly index: number;
}

export interface DisplayAssetCannotBeDisabled {
  readonly asset: AssetId;
}

export interface FolderView {
  readonly id: FolderId;
  readonly kind: FolderKind;
  readonly parent?: FolderId | null;
  readonly name: string;
  readonly idx: number;
}

export type FolderKind =
  | 'Accounts'
  | 'Assets'
  | 'Income'
  | 'Expense'
  | 'Subjects';

export interface CreateFolderBody {
  readonly kind: string;
  readonly parent?: FolderId | null;
  readonly name: string;
}

export interface FolderLimitReached {
  readonly limit: number;
}

export interface FolderNameTaken {
  readonly name: string;
}

export interface FolderTooDeep {
  readonly maxDepth: number;
}

export interface ParentFolderNotFound {
  readonly parent: FolderId;
}

export interface RenameFolderBody {
  readonly name: string;
}

export interface FolderNotFound {
  readonly id: FolderId;
}

export interface MoveFolderBody {
  readonly parent?: FolderId | null;
  readonly index: number;
}

export interface FolderCycle {
  readonly id: FolderId;
  readonly parent: FolderId;
}

export interface FolderNotEmpty {
  readonly id: FolderId;
}

export interface AccountView {
  readonly id: AccountId;
  readonly type: AccountType;
  readonly role?: AccountRole | null;
  readonly folder?: FolderId | null;
  readonly name: string;
  readonly supportedAssets: readonly AssetId[];
  readonly icon?: string | null;
  readonly tags: readonly Tag[];
  readonly idx: number;
  readonly isActive: boolean;
}

export type AccountType =
  | 'Asset'
  | 'Liability'
  | 'Equity'
  | 'Income'
  | 'Expense';

export type AccountRole =
  | 'Conversion'
  | 'Opening'
  | 'Unsorted';

export interface Tag {
  readonly key: string;
  readonly value: string;
}

export interface CreateAccountBody {
  readonly type: string;
  readonly folder?: FolderId | null;
  readonly name: string;
  readonly supportedAssets: readonly AssetId[];
  readonly icon?: string | null;
  readonly tags: readonly TagInput[];
}

export interface TagInput {
  readonly key: string;
  readonly value: string;
}

export interface AccountFolderNotFound {
  readonly folder: FolderId;
}

export interface AccountLimitReached {
  readonly limit: number;
}

export interface AccountNameTaken {
  readonly name: string;
}

export interface SupportedAssetNotFound {
  readonly asset: AssetId;
}

export interface UpdateAccountBody {
  readonly folder?: FolderId | null;
  readonly name: string;
  readonly supportedAssets: readonly AssetId[];
  readonly icon?: string | null;
  readonly tags: readonly TagInput[];
}

export interface AccountNotFound {
  readonly id: AccountId;
}

export interface SystemAccountReadOnly {
  readonly id: AccountId;
}

export interface MoveAccountBody {
  readonly folder?: FolderId | null;
  readonly index: number;
}

export interface SubjectView {
  readonly id: SubjectId;
  readonly folder?: FolderId | null;
  readonly name: string;
  readonly link?: SubjectLink | null;
  readonly icon?: string | null;
  readonly kind: SubjectKind;
  readonly tags: readonly Tag[];
  readonly idx: number;
  readonly isActive: boolean;
}

export type SubjectLink =
  | ({ readonly type: 'Asset' } & AssetLink)
  | ({ readonly type: 'Account' } & AccountLink);

export interface AssetLink {
  readonly asset: AssetId;
}

export interface AccountLink {
  readonly account: AccountId;
}

export type SubjectKind =
  | 'General'
  | 'Deposit'
  | 'Bond'
  | 'Fund'
  | 'Stock';

export interface CreateSubjectBody {
  readonly folder?: FolderId | null;
  readonly name: string;
  readonly link?: SubjectLink | null;
  readonly icon?: string | null;
  readonly tags: readonly TagInput[];
}

export interface SubjectFolderNotFound {
  readonly folder: FolderId;
}

export interface SubjectLimitReached {
  readonly limit: number;
}

export interface SubjectLinkNotFound {
  readonly field: string;
}

export interface SubjectNameTaken {
  readonly name: string;
}

export interface UpdateSubjectBody {
  readonly name: string;
  readonly link?: SubjectLink | null;
  readonly icon?: string | null;
  readonly tags: readonly TagInput[];
}

export interface SubjectLinkLocked {
  readonly id: SubjectId;
}

export interface SubjectNotFound {
  readonly id: SubjectId;
}

export interface MoveSubjectBody {
  readonly folder?: FolderId | null;
  readonly index: number;
}

export interface SubjectReport {
  readonly rows: readonly ReportRow[];
}

export interface ReportRow {
  readonly period: string;
  readonly account: AccountId;
  readonly asset: AssetId;
  readonly amount: string;
}

export interface EntryPage {
  readonly items: readonly EntryView[];
  readonly next?: string | null;
  readonly prev?: string | null;
}

export interface EntryView {
  readonly id: EntryId;
  readonly version: number;
  readonly datetime: string;
  readonly description?: string | null;
  readonly kind?: EntryKind | null;
  readonly tags: readonly Tag[];
  readonly updatedBy: UserId;
  readonly updatedAt: string;
  readonly postings: readonly PostingView[];
}

export type EntryKind =
  | 'Spending'
  | 'Income'
  | 'Transfer'
  | 'Exchange'
  | 'Opening'
  | 'Other';

export interface PostingView {
  readonly account: AccountId;
  readonly asset: AssetId;
  readonly amount: string;
  readonly subject?: SubjectId | null;
  readonly tags: readonly Tag[];
}

export interface EntryNotFound {
  readonly id: EntryId;
}

export interface EntryBody {
  readonly datetime: string;
  readonly description?: string | null;
  readonly kind?: string | null;
  readonly tags: readonly TagInput[];
  readonly postings: readonly PostingBody[];
}

export interface PostingBody {
  readonly account: AccountId;
  readonly asset: AssetId;
  readonly amount: string;
  readonly subject?: SubjectId | null;
  readonly tags: readonly TagInput[];
}

export interface EntryAccountNotFound {
  readonly account: AccountId;
}

export interface EntryAccountRetired {
  readonly account: AccountId;
}

export interface EntryAssetNotEnabled {
  readonly asset: AssetId;
}

export interface EntryAssetNotSupported {
  readonly account: AccountId;
  readonly asset: AssetId;
}

export interface EntrySubjectNotFound {
  readonly subject: SubjectId;
}

export interface EntrySubjectRetired {
  readonly subject: SubjectId;
}

export interface EntryUnbalanced {
  readonly imbalances: readonly Imbalance[];
}

export interface Imbalance {
  readonly asset: AssetId;
  readonly sum: string;
}

export interface UpdateEntryBody {
  readonly version: number;
  readonly datetime: string;
  readonly description?: string | null;
  readonly kind?: string | null;
  readonly tags: readonly TagInput[];
  readonly postings: readonly PostingBody[];
}

export interface EntryVersionConflict {
  readonly id: EntryId;
  readonly current: number;
}

export interface SimpleEntryBody {
  readonly datetime: string;
  readonly description?: string | null;
  readonly tags: readonly TagInput[];
  readonly form: SimpleFormBody;
}

export type SimpleFormBody =
  | ({ readonly kind: 'Spending' } & SpendingForm)
  | ({ readonly kind: 'Income' } & IncomeForm)
  | ({ readonly kind: 'Transfer' } & TransferForm)
  | ({ readonly kind: 'Exchange' } & ExchangeForm);

export interface SpendingForm {
  readonly account: AccountId;
  readonly category: AccountId;
  readonly asset: AssetId;
  readonly amount: string;
  readonly subject?: SubjectId | null;
}

export interface IncomeForm {
  readonly account: AccountId;
  readonly category: AccountId;
  readonly asset: AssetId;
  readonly amount: string;
  readonly subject?: SubjectId | null;
}

export interface TransferForm {
  readonly from: AccountId;
  readonly to: AccountId;
  readonly asset: AssetId;
  readonly amount: string;
  readonly fee?: FeeBody | null;
  readonly subject?: SubjectId | null;
}

export interface FeeBody {
  readonly category: AccountId;
  readonly amount: string;
}

export interface ExchangeForm {
  readonly from: LegBody;
  readonly to: LegBody;
  readonly fee?: FeeBody | null;
  readonly subject?: SubjectId | null;
}

export interface LegBody {
  readonly account: AccountId;
  readonly asset: AssetId;
  readonly amount: string;
}

export interface EntryFormAccountMismatch {
  readonly field: string;
  readonly account: AccountId;
}

export interface UpdateSimpleEntryBody {
  readonly version: number;
  readonly datetime: string;
  readonly description?: string | null;
  readonly tags: readonly TagInput[];
  readonly form: SimpleFormBody;
}

export interface EntryVersionView {
  readonly version: number;
  readonly deleted: boolean;
  readonly entry?: EntryView | null;
  readonly updatedBy: UserId;
  readonly updatedAt: string;
}

export interface AccountBalance {
  readonly account: AccountId;
  readonly asset: AssetId;
  readonly amount: string;
}

export interface RegisterPage {
  readonly items: readonly RegisterRowView[];
  readonly next?: string | null;
  readonly prev?: string | null;
}

export interface RegisterRowView {
  readonly entry: EntryId;
  readonly version: number;
  readonly datetime: string;
  readonly description?: string | null;
  readonly kind?: EntryKind | null;
  readonly idx: number;
  readonly asset: AssetId;
  readonly amount: string;
  readonly subject?: SubjectId | null;
  readonly tags: readonly Tag[];
  readonly entryTags: readonly Tag[];
  readonly otherAccounts: readonly AccountId[];
  readonly balance: string;
}

export interface UnsortedSummary {
  readonly entries: number;
  readonly balances: readonly UnsortedBalance[];
}

export interface UnsortedBalance {
  readonly asset: AssetId;
  readonly amount: string;
}

export interface PairView {
  readonly outgoing: EntryView;
  readonly incoming: EntryView;
}

export interface MergeBody {
  readonly outgoing: EntryRevision;
  readonly incoming: EntryRevision;
}

export interface EntryRevision {
  readonly entry: EntryId;
  readonly version: number;
}

export interface UnsortedPairInvalid {
  readonly outgoing: EntryId;
  readonly incoming: EntryId;
}

export interface MergePage {
  readonly items: readonly MergeView[];
  readonly next?: string | null;
  readonly prev?: string | null;
}

export interface MergeView {
  readonly entry: EntryView;
  readonly absorbed: EntryId;
  readonly automatic: boolean;
  readonly mergedBy: UserId;
  readonly mergedAt: string;
}

export interface UndoBody {
  readonly version: number;
}

export interface UnsortedMergeNotFound {
  readonly entry: EntryId;
}

export interface DismissBody {
  readonly outgoing: EntryId;
  readonly incoming: EntryId;
}

export interface CategoryTotals {
  readonly period: DaySpan;
  readonly compared?: DaySpan | null;
  readonly rows: readonly CategoryRow[];
}

export interface DaySpan {
  readonly from?: string | null;
  readonly to?: string | null;
}

export interface CategoryRow {
  readonly category: AccountId;
  readonly asset: AssetId;
  readonly amount: string;
  readonly comparedAmount?: string | null;
}

export interface AccountTotals {
  readonly period: DaySpan;
  readonly compared?: DaySpan | null;
  readonly rows: readonly AccountRow[];
}

export interface AccountRow {
  readonly source: AccountSource;
  readonly account?: AccountId | null;
  readonly type: AccountType;
  readonly asset: AssetId;
  readonly amount: string;
  readonly comparedAmount?: string | null;
}

export type AccountSource =
  | 'Account'
  | 'Several'
  | 'None';

export interface SubjectTotals {
  readonly period: DaySpan;
  readonly compared?: DaySpan | null;
  readonly rows: readonly SubjectRow[];
}

export interface SubjectRow {
  readonly subject?: SubjectId | null;
  readonly type: AccountType;
  readonly asset: AssetId;
  readonly amount: string;
  readonly comparedAmount?: string | null;
}

export interface PlacementTotals {
  readonly period: DaySpan;
  readonly compared?: DaySpan | null;
  readonly rows: readonly PlacementRow[];
}

export interface PlacementRow {
  readonly kind: PlacementKind;
  readonly placed?: AssetId | null;
  readonly deposit?: AccountId | null;
  readonly asset: AssetId;
  readonly amount: string;
  readonly comparedAmount?: string | null;
}

export type PlacementKind =
  | 'Asset'
  | 'SeveralAssets'
  | 'Deposit';

export interface IncomeExpensesSeries {
  readonly asset: AssetId;
  readonly step: SeriesStep;
  readonly period?: SeriesPeriod | null;
  readonly points: readonly FlowPoint[];
}

export type SeriesStep =
  | 'day'
  | 'week'
  | 'month'
  | 'quarter'
  | 'year';

export interface SeriesPeriod {
  readonly from: string;
  readonly to: string;
}

export interface FlowPoint {
  readonly from: string;
  readonly to: string;
  readonly complete: boolean;
  readonly income: string;
  readonly expenses: string;
  readonly unconverted: readonly UnconvertedFlow[];
}

export interface UnconvertedFlow {
  readonly asset: AssetId;
  readonly income: string;
  readonly expenses: string;
}

export interface SeriesTooLong {
  readonly points: number;
  readonly limit: number;
}

export type ValuationAssetRequired = Record<string, never>;

export interface NetWorthSeries {
  readonly asset: AssetId;
  readonly step: SeriesStep;
  readonly period?: SeriesPeriod | null;
  readonly opening?: NetWorthValue | null;
  readonly points: readonly NetWorthPoint[];
}

export interface NetWorthValue {
  readonly total: string;
  readonly unconverted: readonly UnconvertedAmount[];
  readonly ownPriced: readonly AssetId[];
}

export interface UnconvertedAmount {
  readonly asset: AssetId;
  readonly amount: string;
}

export interface NetWorthPoint {
  readonly from: string;
  readonly to: string;
  readonly complete: boolean;
  readonly total: string;
  readonly unconverted: readonly UnconvertedAmount[];
  readonly ownPriced: readonly AssetId[];
}

export interface PricePage {
  readonly items: readonly PriceView[];
  readonly next?: string | null;
  readonly prev?: string | null;
}

export interface PriceView {
  readonly id?: PriceId | null;
  readonly base: AssetId;
  readonly quote: AssetId;
  readonly at: string;
  readonly value: string;
  readonly source: PriceSource;
  readonly entry?: EntryId | null;
}

export type PriceSource =
  | 'Market'
  | 'Manual'
  | 'Derived';

export interface PriceSeriesView {
  readonly asset: AssetId;
  readonly counter?: AssetId | null;
  readonly counters: readonly AssetId[];
  readonly sources: readonly PriceSource[];
  readonly step: SeriesStep;
  readonly period?: SeriesPeriod | null;
  readonly opening?: PriceOpening | null;
  readonly points: readonly PricePoint[];
}

export interface PriceOpening {
  readonly at: string;
  readonly value: string;
  readonly source: PriceSource;
  readonly entry?: EntryId | null;
}

export interface PricePoint {
  readonly from: string;
  readonly to: string;
  readonly at: string;
  readonly value: string;
  readonly source: PriceSource;
  readonly entry?: EntryId | null;
}

export interface PriceBody {
  readonly base: AssetId;
  readonly quote: AssetId;
  readonly at: string;
  readonly value: string;
}

export interface PriceAssetNotEnabled {
  readonly asset: AssetId;
}

export interface PriceTaken {
  readonly base: AssetId;
  readonly quote: AssetId;
  readonly at: string;
}

export interface PriceNotFound {
  readonly id: PriceId;
}

export interface Valuation {
  readonly asset: AssetId;
  readonly at: string;
  readonly total: string;
  readonly unconverted: readonly UnconvertedAmount[];
  readonly ownPriced: readonly AssetId[];
  readonly accounts: readonly AccountValuation[];
}

export interface AccountValuation {
  readonly account: AccountId;
  readonly total: string;
  readonly unconverted: readonly UnconvertedAmount[];
  readonly ownPriced: readonly AssetId[];
  readonly assets: readonly ValuedAmount[];
}

export interface ValuedAmount {
  readonly asset: AssetId;
  readonly amount: string;
  readonly value?: string | null;
}

export interface DepositTerms {
  readonly subject: SubjectId;
  readonly account: AccountId;
  readonly asset: AssetId;
  readonly openedOn: string;
  readonly term?: Term | null;
  readonly autoRenew: boolean;
  readonly rates: readonly RateStep[];
  readonly dayCount: DayCount;
  readonly interestPeriod: InterestPeriod;
  readonly interestTo: InterestTo;
  readonly payoutAccount?: AccountId | null;
  readonly incomeAccount: AccountId;
  readonly taxes: readonly WithheldTax[];
  readonly updatedAt: string;
}

export interface Term {
  readonly count: number;
  readonly unit: TermUnit;
}

export type TermUnit =
  | 'Day'
  | 'Month';

export interface RateStep {
  readonly from: string;
  readonly rate: string;
}

export type DayCount =
  | 'Actual365'
  | 'ActualActual';

export type InterestPeriod =
  | 'Monthly'
  | 'Quarterly'
  | 'AtMaturity';

export type InterestTo =
  | 'Capitalize'
  | 'Payout';

export interface WithheldTax {
  readonly name: string;
  readonly rate: string;
  readonly account: AccountId;
}

export interface DepositTermsNotFound {
  readonly subject: SubjectId;
}

export interface DepositTermsBody {
  readonly asset: AssetId;
  readonly openedOn: string;
  readonly term?: TermBody | null;
  readonly autoRenew: boolean;
  readonly rates: readonly RateBody[];
  readonly dayCount: string;
  readonly interestPeriod: string;
  readonly interestTo: string;
  readonly payoutAccount?: AccountId | null;
  readonly incomeAccount: AccountId;
  readonly taxes: readonly TaxBody[];
}

export interface TermBody {
  readonly count: number;
  readonly unit: string;
}

export interface RateBody {
  readonly from: string;
  readonly rate: string;
}

export interface TaxBody {
  readonly name: string;
  readonly rate: string;
  readonly account: AccountId;
}

export interface DepositAccountInvalid {
  readonly subject: SubjectId;
}

export interface DepositRecordedPeriodsMoved {
  readonly dates: readonly string[];
}

export interface DepositReferenceInvalid {
  readonly field: string;
}

export interface SchedulePeriod {
  readonly from: string;
  readonly to: string;
  readonly termStart: string;
  readonly status: PeriodStatus;
  readonly gross?: string | null;
  readonly taxes?: readonly string[] | null;
  readonly net?: string | null;
  readonly entry?: EntryId | null;
}

export type PeriodStatus =
  | 'Recorded'
  | 'Due'
  | 'Upcoming';

export interface AccrualBody {
  readonly to: string;
  readonly gross?: string | null;
  readonly taxes?: readonly string[] | null;
  readonly description?: string | null;
}

export interface DepositAccrualAmountsInvalid {
  readonly field: string;
}

export interface DepositAccrualNotDue {
  readonly to: string;
}

export interface DepositAccrualRecorded {
  readonly to: string;
  readonly entry: EntryId;
}

export interface DepositPeriodNotFound {
  readonly subject: SubjectId;
  readonly to: string;
}

export interface DepositRateMissing {
  readonly to: string;
}

export interface DepositOverview {
  readonly subject: SubjectView;
  readonly terms: DepositTerms;
  readonly currentRate?: string | null;
  readonly termStart: string;
  readonly nextMaturity?: string | null;
  readonly matured: boolean;
  readonly nextAccrual?: NextAccrual | null;
  readonly due: readonly SchedulePeriod[];
}

export interface NextAccrual {
  readonly to: string;
  readonly net?: string | null;
}

export interface BondTerms {
  readonly asset: AssetId;
  readonly faceValue: string;
  readonly faceAsset: AssetId;
  readonly issuedOn: string;
  readonly maturesOn: string;
  readonly coupons: readonly Coupon[];
}

export interface Coupon {
  readonly date: string;
  readonly amount: string;
}

export interface BondTermsNotFound {
  readonly asset: AssetId;
}

export interface BondTermsBody {
  readonly faceValue: string;
  readonly faceAsset: AssetId;
  readonly issuedOn: string;
  readonly maturesOn: string;
  readonly coupons: readonly CouponBody[];
}

export interface CouponBody {
  readonly date: string;
  readonly amount: string;
}

export interface BondAssetInvalid {
  readonly asset: AssetId;
}

export interface BondFaceAssetInvalid {
  readonly asset: AssetId;
}

export interface BondTermsAmountsInvalid {
  readonly field: string;
}

export interface Distributions {
  readonly asset: AssetId;
  readonly frequency: Frequency;
  readonly payments: readonly DistributionPayment[];
}

export type Frequency =
  | 'Monthly'
  | 'Quarterly'
  | 'SemiAnnual'
  | 'Annual'
  | 'Irregular';

export interface DistributionPayment {
  readonly recordDate?: string | null;
  readonly payDate: string;
  readonly amount: string;
  readonly asset: AssetId;
}

export interface DistributionsNotFound {
  readonly asset: AssetId;
}

export interface DistributionsBody {
  readonly frequency: string;
  readonly payments: readonly DistributionPaymentBody[];
}

export interface DistributionPaymentBody {
  readonly recordDate?: string | null;
  readonly payDate: string;
  readonly amount: string;
  readonly asset: AssetId;
}

export interface DistributionPaymentAssetInvalid {
  readonly field: string;
}

export interface DistributionsAmountsInvalid {
  readonly field: string;
}

export interface DistributionsAssetInvalid {
  readonly asset: AssetId;
}

export interface HoldingSettings {
  readonly subject: SubjectId;
  readonly asset: AssetId;
  readonly payouts: readonly PayoutRule[];
  readonly incomeAccount: AccountId;
  readonly taxes: readonly WithheldTax[];
  readonly updatedAt: string;
}

export interface PayoutRule {
  readonly account: AccountId;
  readonly payoutAccount: AccountId;
}

export interface HoldingSettingsNotFound {
  readonly subject: SubjectId;
}

export interface HoldingSettingsBody {
  readonly payouts: readonly PayoutRuleBody[];
  readonly incomeAccount: AccountId;
  readonly taxes: readonly TaxBody[];
}

export interface PayoutRuleBody {
  readonly account: AccountId;
  readonly payoutAccount: AccountId;
}

export interface HoldingReferenceInvalid {
  readonly field: string;
}

export interface HoldingSubjectInvalid {
  readonly subject: SubjectId;
}

export interface HoldingScheduleView {
  readonly units: string;
  readonly payments: readonly HoldingPayment[];
}

export interface HoldingPayment {
  readonly date: string;
  readonly recordDate?: string | null;
  readonly type: PaymentType;
  readonly asset: AssetId;
  readonly perUnit?: string | null;
  readonly parts: readonly PaymentPart[];
  readonly units: string;
  readonly gross: string;
  readonly taxes: readonly string[];
  readonly net: string;
  readonly status: PaymentStatus;
  readonly forecast: boolean;
}

export type PaymentType =
  | 'Coupon'
  | 'Redemption'
  | 'Distribution'
  | 'Dividend';

export interface PaymentPart {
  readonly account: AccountId;
  readonly units: string;
  readonly gross: string;
  readonly taxes: readonly string[];
  readonly net: string;
  readonly payoutAccount?: AccountId | null;
  readonly status: PartStatus;
  readonly entry?: EntryId | null;
  readonly reinvested?: string | null;
}

export type PartStatus =
  | 'Recorded'
  | 'Linked'
  | 'Skipped'
  | 'Due'
  | 'Upcoming';

export type PaymentStatus =
  | 'Closed'
  | 'Due'
  | 'Upcoming';

export interface PaymentBody {
  readonly date: string;
  readonly type: string;
  readonly account: AccountId;
  readonly gross?: string | null;
  readonly taxes?: readonly string[] | null;
  readonly reinvest?: ReinvestBody | null;
  readonly description?: string | null;
}

export interface ReinvestBody {
  readonly units: string;
  readonly cost?: string | null;
  readonly account: AccountId;
}

export interface HoldingNotHeld {
  readonly date: string;
  readonly account: AccountId;
}

export interface HoldingPartClosed {
  readonly date: string;
  readonly type: PaymentType;
  readonly account: AccountId;
  readonly status: PartStatus;
}

export interface HoldingPaymentAmountsInvalid {
  readonly field: string;
}

export interface HoldingPaymentNotDue {
  readonly date: string;
}

export interface HoldingPaymentNotFound {
  readonly subject: SubjectId;
  readonly date: string;
  readonly type: PaymentType;
}

export interface HoldingPayoutMissing {
  readonly account: AccountId;
}

export interface HoldingReinvestInvalid {
  readonly field: string;
}

export interface LinkBody {
  readonly date: string;
  readonly type: string;
  readonly account: AccountId;
  readonly entry: EntryId;
  readonly version: number;
  readonly gross?: string | null;
  readonly taxes?: readonly string[] | null;
  readonly description?: string | null;
}

export interface HoldingEntryLinked {
  readonly entry: EntryId;
}

export interface HoldingLinkEntryInvalid {
  readonly entry: EntryId;
}

export interface PartKeyBody {
  readonly date: string;
  readonly type: string;
  readonly account: AccountId;
}

export interface HoldingPartNotReopenable {
  readonly status: PartStatus;
}

export interface LinkCandidate {
  readonly entry: EntryId;
  readonly version: number;
  readonly datetime: string;
  readonly description?: string | null;
  readonly inflow: string;
  readonly accounts: readonly AccountId[];
}

export interface HoldingOverview {
  readonly subject: SubjectView;
  readonly kind: SubjectKind;
  readonly settings: HoldingSettings;
  readonly units: string;
  readonly bond?: BondSummary | null;
  readonly distributions?: DistributionsSummary | null;
  readonly nextPayment?: NextPayment | null;
  readonly due: readonly HoldingPayment[];
}

export interface BondSummary {
  readonly faceValue: string;
  readonly faceAsset: AssetId;
  readonly maturesOn: string;
}

export interface DistributionsSummary {
  readonly frequency: Frequency;
  readonly date: string;
  readonly perUnit: string;
  readonly asset: AssetId;
}

export interface NextPayment {
  readonly date: string;
  readonly type: PaymentType;
  readonly net: string;
  readonly forecast: boolean;
}

export interface TagSummary {
  readonly key: string;
  readonly values: readonly TagValueCount[];
}

export interface TagValueCount {
  readonly value: string;
  readonly count: number;
}

export interface LookupView {
  readonly id: LookupId;
  readonly name: string;
  readonly target: LookupTarget;
  readonly entries: readonly LookupEntry[];
  readonly default?: TargetId | null;
}

export type LookupTarget =
  | 'Account'
  | 'Asset';

export interface LookupEntry {
  readonly match: Matcher;
  readonly target: TargetId;
}

export type Matcher =
  | ({ readonly kind: 'Exact' } & ExactMatch)
  | ({ readonly kind: 'Keyword' } & KeywordMatch)
  | ({ readonly kind: 'Range' } & RangeMatch);

export interface ExactMatch {
  readonly text: string;
}

export interface KeywordMatch {
  readonly text: string;
}

export interface RangeMatch {
  readonly from: string;
  readonly to: string;
}

export interface LookupBody {
  readonly name: string;
  readonly target: string;
  readonly entries: readonly LookupEntryBody[];
  readonly default?: TargetId | null;
}

export interface LookupEntryBody {
  readonly match: MatcherBody;
  readonly target: TargetId;
}

export type MatcherBody =
  | ({ readonly kind: 'Exact' } & ExactMatcherBody)
  | ({ readonly kind: 'Keyword' } & KeywordMatcherBody)
  | ({ readonly kind: 'Range' } & RangeMatcherBody);

export interface ExactMatcherBody {
  readonly text: string;
}

export interface KeywordMatcherBody {
  readonly text: string;
}

export interface RangeMatcherBody {
  readonly from: string;
  readonly to: string;
}

export interface LookupAccountNotFound {
  readonly account: AccountId;
}

export interface LookupAssetNotEnabled {
  readonly asset: AssetId;
}

export interface LookupLimitReached {
  readonly limit: number;
}

export interface LookupNameTaken {
  readonly name: string;
}

export interface LookupNotFound {
  readonly lookup: LookupId;
}

export interface LookupUpdateBody {
  readonly name: string;
  readonly entries: readonly LookupEntryBody[];
  readonly default?: TargetId | null;
}

export interface LookupInUse {
  readonly lookup: LookupId;
  readonly mappers: readonly MapperId[];
}

export interface MapperView {
  readonly id: MapperId;
  readonly name: string;
  readonly format: MapperFormat;
  readonly extract: ExtractConfig;
  readonly bindings: Bindings;
}

export type MapperFormat =
  | 'Json'
  | 'Csv';

export interface ExtractConfig {
  readonly itemsPath?: string | null;
  readonly delimiter?: Delimiter | null;
  readonly header?: boolean | null;
  readonly skipRows?: number | null;
  readonly fields: readonly Field[];
}

export type Delimiter =
  | 'Comma'
  | 'Semicolon'
  | 'Tab';

export interface Field {
  readonly name: string;
  readonly source: string;
  readonly type: FieldType;
  readonly transform: Transform;
}

export type FieldType =
  | 'Text'
  | 'Number'
  | 'DateTime';

export interface Transform {
  readonly decimalComma: boolean;
  readonly scale: number;
  readonly negate: boolean;
  readonly format?: string | null;
}

export interface Bindings {
  readonly account: AccountBinding;
  readonly amount: string;
  readonly asset?: AssetBinding | null;
  readonly datetime: string;
  readonly description?: string | null;
  readonly counterpart?: CounterpartBinding | null;
  readonly fees: readonly FeeBinding[];
  readonly tags: readonly TagBinding[];
}

export interface AccountBinding {
  readonly lookup?: LookupId | null;
  readonly field?: string | null;
  readonly fixed?: AccountId | null;
}

export interface AssetBinding {
  readonly lookup?: LookupId | null;
  readonly field?: string | null;
  readonly fixed?: AssetId | null;
}

export interface CounterpartBinding {
  readonly lookup: LookupId;
  readonly fields: readonly string[];
}

export interface FeeBinding {
  readonly field: string;
  readonly category: AccountId;
}

export interface TagBinding {
  readonly key: string;
  readonly field: string;
}

export interface MapperBody {
  readonly name: string;
  readonly format: string;
  readonly extract: ExtractBody;
  readonly bindings: BindingsBody;
}

export interface ExtractBody {
  readonly itemsPath?: string | null;
  readonly delimiter?: string | null;
  readonly header?: boolean | null;
  readonly skipRows?: number | null;
  readonly fields: readonly FieldBody[];
}

export interface FieldBody {
  readonly name: string;
  readonly source: string;
  readonly type: string;
  readonly transform: TransformBody;
}

export interface TransformBody {
  readonly decimalComma: boolean;
  readonly scale: number;
  readonly negate: boolean;
  readonly format?: string | null;
}

export interface BindingsBody {
  readonly account: AccountBindingBody;
  readonly amount: string;
  readonly asset?: AssetBindingBody | null;
  readonly datetime: string;
  readonly description?: string | null;
  readonly counterpart?: CounterpartBindingBody | null;
  readonly fees: readonly FeeBindingBody[];
  readonly tags: readonly TagBindingBody[];
}

export interface AccountBindingBody {
  readonly lookup?: LookupId | null;
  readonly field?: string | null;
  readonly fixed?: AccountId | null;
}

export interface AssetBindingBody {
  readonly lookup?: LookupId | null;
  readonly field?: string | null;
  readonly fixed?: AssetId | null;
}

export interface CounterpartBindingBody {
  readonly lookup: LookupId;
  readonly fields: readonly string[];
}

export interface FeeBindingBody {
  readonly field: string;
  readonly category: AccountId;
}

export interface TagBindingBody {
  readonly key: string;
  readonly field: string;
}

export interface MapperAccountNotFound {
  readonly account: AccountId;
}

export interface MapperAccountWrongType {
  readonly account: AccountId;
  readonly expected: AccountType;
}

export interface MapperAssetNotEnabled {
  readonly asset: AssetId;
}

export interface MapperLimitReached {
  readonly limit: number;
}

export interface MapperLookupNotFound {
  readonly lookup: LookupId;
}

export interface MapperLookupWrongTarget {
  readonly lookup: LookupId;
  readonly expected: LookupTarget;
}

export interface MapperNameTaken {
  readonly name: string;
}

export interface MapperNotFound {
  readonly mapper: MapperId;
}

export interface MapperFieldInUse {
  readonly field: string;
  readonly sources: readonly SourceId[];
}

export interface MapperInUse {
  readonly mapper: MapperId;
  readonly sources: readonly SourceId[];
}

export interface PreviewBody {
  readonly mapper: MapperBody;
  readonly sample: string;
}

export interface MapperPreview {
  readonly total: number;
  readonly rows: readonly PreviewRow[];
}

export interface PreviewRow {
  readonly index: number;
  readonly fields: readonly PreviewField[];
  readonly problems: readonly ExtractProblem[];
  readonly outcome: PreviewOutcome;
}

export interface PreviewField {
  readonly name: string;
  readonly value?: string | null;
}

export interface ExtractProblem {
  readonly field: string;
  readonly reason: ProblemReason;
}

export type ProblemReason =
  | 'NotText'
  | 'NotNumber'
  | 'NotDateTime'
  | 'TooPrecise';

export type PreviewOutcome =
  | ({ readonly kind: 'Drafted' } & Drafted)
  | ({ readonly kind: 'Skipped' } & Skipped);

export interface Drafted {
  readonly draft: DraftView;
  readonly problems: readonly DraftProblem[];
}

export interface DraftView {
  readonly datetime: string;
  readonly description?: string | null;
  readonly kind: EntryKind;
  readonly tags: readonly Tag[];
  readonly postings: readonly PostingDraft[];
}

export interface PostingDraft {
  readonly account: AccountId;
  readonly asset: AssetId;
  readonly amount: string;
}

export type DraftProblem =
  | ({ readonly kind: 'AccountMissing' } & AccountMissing)
  | ({ readonly kind: 'AccountRetired' } & AccountRetired)
  | ({ readonly kind: 'AssetNotEnabled' } & AssetNotEnabled)
  | ({ readonly kind: 'AssetNotSupported' } & AssetNotSupported)
  | ({ readonly kind: 'Unbalanced' } & Unbalanced);

export interface AccountMissing {
  readonly account: AccountId;
}

export interface AccountRetired {
  readonly account: AccountId;
}

export interface AssetNotEnabled {
  readonly asset: AssetId;
}

export interface AssetNotSupported {
  readonly account: AccountId;
  readonly asset: AssetId;
}

export interface Unbalanced {
  readonly imbalances: readonly Imbalance[];
}

export interface Skipped {
  readonly reason: SkipReason;
}

export type SkipReason =
  | ({ readonly kind: 'FieldProblem' } & FieldProblem)
  | ({ readonly kind: 'MissingValue' } & MissingValue)
  | ({ readonly kind: 'AccountUnresolved' } & AccountUnresolved)
  | { readonly kind: 'ZeroAmount' }
  | { readonly kind: 'AssetUnresolved' };

export interface FieldProblem {
  readonly field: string;
}

export interface MissingValue {
  readonly binding: string;
}

export interface AccountUnresolved {
  readonly value?: string | null;
}

export interface MapperSampleUnreadable {
  readonly reason: string;
}

export interface SourceView {
  readonly id: SourceId;
  readonly kind: SourceKind;
  readonly name: string;
  readonly mapper: MapperId;
  readonly dedup: DedupKey;
  readonly commitMode: CommitMode;
  readonly isActive: boolean;
  readonly updatedBy: UserId;
  readonly updatedAt: string;
  readonly pending: number;
  readonly counts: readonly StatusCount[];
  readonly lastDeliveryAt?: string | null;
  readonly webhook?: WebhookView | null;
}

export type SourceKind =
  | 'Webhook';

export type DedupKey =
  | ({ readonly kind: 'Field' } & FieldKey)
  | ({ readonly kind: 'Fields' } & FieldsKey)
  | { readonly kind: 'RowHash' }
  | { readonly kind: 'PayloadHash' };

export interface FieldKey {
  readonly field: string;
}

export interface FieldsKey {
  readonly fields: readonly string[];
}

export type CommitMode =
  | 'Auto'
  | 'Review';

export interface StatusCount {
  readonly status: ItemStatus;
  readonly count: number;
}

export type ItemStatus =
  | 'Pending'
  | 'Committing'
  | 'Committed'
  | 'Discarded'
  | 'Duplicate'
  | 'Skipped'
  | 'Failed';

export interface WebhookView {
  readonly secret: string;
}

export interface NewSourceBody {
  readonly kind: string;
  readonly name: string;
  readonly mapper: MapperId;
  readonly dedup: DedupBody;
  readonly commitMode: string;
  readonly isActive: boolean;
}

export type DedupBody =
  | ({ readonly kind: 'Field' } & FieldDedupBody)
  | ({ readonly kind: 'Fields' } & FieldsDedupBody)
  | { readonly kind: 'RowHash' }
  | { readonly kind: 'PayloadHash' };

export interface FieldDedupBody {
  readonly field: string;
}

export interface FieldsDedupBody {
  readonly fields: readonly string[];
}

export interface SourceDedupFieldInvalid {
  readonly field: string;
}

export interface SourceLimitReached {
  readonly limit: number;
}

export interface SourceMapperNotFound {
  readonly mapper: MapperId;
}

export interface SourceNameTaken {
  readonly name: string;
}

export interface SourceNotFound {
  readonly source: SourceId;
}

export interface SourceBody {
  readonly name: string;
  readonly mapper: MapperId;
  readonly dedup: DedupBody;
  readonly commitMode: string;
  readonly isActive: boolean;
}

export interface SourceHasEntries {
  readonly source: SourceId;
}

export interface ItemPage {
  readonly items: readonly ItemView[];
  readonly next?: string | null;
  readonly prev?: string | null;
}

export interface ItemView {
  readonly id: ItemId;
  readonly delivery: DeliveryId;
  readonly index: number;
  readonly receivedAt: string;
  readonly dedupKey?: string | null;
  readonly status: ItemStatus;
  readonly fields: readonly PreviewField[];
  readonly problems: readonly ExtractProblem[];
  readonly outcome: PreviewOutcome;
  readonly entry?: EntryId | null;
}

export interface DeliveryPage {
  readonly items: readonly DeliveryView[];
  readonly next?: string | null;
  readonly prev?: string | null;
}

export interface DeliveryView {
  readonly id: DeliveryId;
  readonly receivedAt: string;
  readonly problem?: DeliveryProblem | null;
  readonly counts: readonly StatusCount[];
}

export type DeliveryProblem =
  | { readonly kind: 'TooLarge' }
  | ({ readonly kind: 'Unreadable' } & Unreadable);

export interface Unreadable {
  readonly reason: string;
}

export interface ItemsBody {
  readonly items?: readonly ItemId[] | null;
}

export interface ItemsNotFound {
  readonly items: readonly ItemId[];
}

export interface ItemsNotPending {
  readonly items: readonly ItemId[];
}

export interface RemapView {
  readonly counts: readonly StatusCount[];
}

export interface PayloadView {
  readonly payload?: string | null;
}

export interface DeliveryNotFound {
  readonly delivery: DeliveryId;
}

export interface DashboardView {
  readonly id: DashboardId;
  readonly name: string;
  readonly idx: number;
  readonly version: number;
  readonly cards: readonly Card[];
}

export interface Card {
  readonly title?: string | null;
  readonly width: number;
  readonly height: number;
  readonly content: CardContent;
}

export type CardContent =
  | ({ readonly type: 'NetWorth' } & NetWorth)
  | ({ readonly type: 'Balances' } & Balances)
  | ({ readonly type: 'IncomeExpenses' } & IncomeExpenses)
  | ({ readonly type: 'TopCategories' } & TopCategories)
  | ({ readonly type: 'Entries' } & Entries)
  | { readonly type: 'Unsorted' }
  | ({ readonly type: 'UpcomingPayments' } & UpcomingPayments)
  | ({ readonly type: 'NetWorthTrend' } & NetWorthTrend)
  | ({ readonly type: 'IncomeExpensesTrend' } & IncomeExpensesTrend)
  | ({ readonly type: 'Allocation' } & Allocation)
  | ({ readonly type: 'MoneyFlow' } & MoneyFlow)
  | ({ readonly type: 'Ratio' } & Ratio)
  | ({ readonly type: 'Unsupported' } & Unsupported);

export interface NetWorth {
  readonly accounts: readonly AccountId[];
  readonly folders: readonly FolderId[];
  readonly currencies: readonly AssetId[];
  readonly prices?: PriceScope | null;
}

export type PriceScope =
  | 'All'
  | 'Market';

export interface Balances {
  readonly accounts: readonly AccountId[];
  readonly folders: readonly FolderId[];
  readonly currency?: AssetId | null;
}

export interface IncomeExpenses {
  readonly filter: LedgerFilterQuery;
  readonly compare: Comparison;
  readonly currency?: AssetId | null;
  readonly ownPeriod?: boolean | null;
}

export interface LedgerFilterQuery {
  readonly q?: string | null;
  readonly period?: string | null;
  readonly from?: string | null;
  readonly to?: string | null;
  readonly kind: readonly string[];
  readonly account: readonly string[];
  readonly category: readonly string[];
  readonly asset: readonly string[];
  readonly subject: readonly string[];
  readonly folder: readonly string[];
  readonly tag: readonly string[];
  readonly amountMin?: string | null;
  readonly amountMax?: string | null;
}

export type Comparison =
  | 'Previous'
  | 'None';

export interface TopCategories {
  readonly filter: LedgerFilterQuery;
  readonly side: CardSide;
  readonly groupBy: CardGrouping;
  readonly limit: number;
  readonly currency?: AssetId | null;
  readonly view?: TopView | null;
  readonly ownPeriod?: boolean | null;
}

export type CardSide =
  | 'Expenses'
  | 'Income';

export type CardGrouping =
  | 'Categories'
  | 'Folders'
  | 'FoldersAndCategories';

export type TopView =
  | 'Bars'
  | 'Pie';

export interface Entries {
  readonly filter: LedgerFilterQuery;
  readonly limit: number;
  readonly ownPeriod?: boolean | null;
}

export interface UpcomingPayments {
  readonly subjects: readonly SubjectId[];
  readonly folders: readonly FolderId[];
  readonly days: number;
  readonly limit: number;
}

export interface NetWorthTrend {
  readonly accounts: readonly AccountId[];
  readonly folders: readonly FolderId[];
  readonly period?: string | null;
  readonly from?: string | null;
  readonly to?: string | null;
  readonly step?: SeriesStep | null;
  readonly currency?: AssetId | null;
  readonly prices?: PriceScope | null;
  readonly ownPeriod?: boolean | null;
}

export interface IncomeExpensesTrend {
  readonly filter: LedgerFilterQuery;
  readonly show: TrendShow;
  readonly step?: SeriesStep | null;
  readonly currency?: AssetId | null;
  readonly ownPeriod?: boolean | null;
}

export type TrendShow =
  | 'Both'
  | 'Expenses'
  | 'Income'
  | 'Result';

export interface Allocation {
  readonly accounts: readonly AccountId[];
  readonly folders: readonly FolderId[];
  readonly groupBy: AllocationGrouping;
  readonly currency?: AssetId | null;
  readonly prices?: PriceScope | null;
}

export type AllocationGrouping =
  | 'Types'
  | 'Accounts'
  | 'Folders'
  | 'Assets';

export interface MoneyFlow {
  readonly filter: LedgerFilterQuery;
  readonly groupBy: CardGrouping;
  readonly limit: number;
  readonly currency?: AssetId | null;
  readonly ownPeriod?: boolean | null;
}

export interface Ratio {
  readonly part: RatioPart;
  readonly whole: RatioWhole;
  readonly withoutPartSubjects?: boolean | null;
  readonly goal?: RatioGoal | null;
  readonly period?: string | null;
  readonly from?: string | null;
  readonly to?: string | null;
  readonly currency?: AssetId | null;
  readonly ownPeriod?: boolean | null;
}

export interface RatioPart {
  readonly show: RatioShow;
  readonly filter: LedgerFilterQuery;
  readonly name?: string | null;
}

export type RatioShow =
  | 'Income'
  | 'Expenses'
  | 'Result';

export interface RatioWhole {
  readonly show: CardSide;
  readonly filter: LedgerFilterQuery;
  readonly name?: string | null;
}

export interface RatioGoal {
  readonly kind: GoalKind;
  readonly percent: number;
}

export type GoalKind =
  | 'AtMost'
  | 'AtLeast';

export interface Unsupported {
  readonly place: number;
  readonly storedType?: string | null;
}

export interface CreateDashboardBody {
  readonly name: string;
  readonly cards: readonly CardBody[];
}

export interface CardBody {
  readonly title?: string | null;
  readonly width: number;
  readonly height: number;
  readonly content: CardContentBody;
}

export type CardContentBody =
  | ({ readonly type: 'NetWorth' } & NetWorthBody)
  | ({ readonly type: 'Balances' } & BalancesBody)
  | ({ readonly type: 'IncomeExpenses' } & IncomeExpensesBody)
  | ({ readonly type: 'TopCategories' } & TopCategoriesBody)
  | ({ readonly type: 'Entries' } & EntriesBody)
  | { readonly type: 'Unsorted' }
  | ({ readonly type: 'UpcomingPayments' } & UpcomingPaymentsBody)
  | ({ readonly type: 'NetWorthTrend' } & NetWorthTrendBody)
  | ({ readonly type: 'IncomeExpensesTrend' } & IncomeExpensesTrendBody)
  | ({ readonly type: 'Allocation' } & AllocationBody)
  | ({ readonly type: 'MoneyFlow' } & MoneyFlowBody)
  | ({ readonly type: 'Ratio' } & RatioBody)
  | ({ readonly type: 'Unsupported' } & UnsupportedBody);

export interface NetWorthBody {
  readonly accounts: readonly AccountId[];
  readonly folders: readonly FolderId[];
  readonly currencies: readonly AssetId[];
  readonly prices?: string | null;
}

export interface BalancesBody {
  readonly accounts: readonly AccountId[];
  readonly folders: readonly FolderId[];
  readonly currency?: AssetId | null;
}

export interface IncomeExpensesBody {
  readonly filter: LedgerFilterBody;
  readonly compare: Comparison;
  readonly currency?: AssetId | null;
  readonly ownPeriod?: boolean | null;
}

export interface LedgerFilterBody {
  readonly q?: string | null;
  readonly period?: string | null;
  readonly from?: string | null;
  readonly to?: string | null;
  readonly kind: readonly string[];
  readonly account: readonly string[];
  readonly category: readonly string[];
  readonly asset: readonly string[];
  readonly subject: readonly string[];
  readonly folder: readonly string[];
  readonly tag: readonly string[];
  readonly amountMin?: string | null;
  readonly amountMax?: string | null;
}

export interface TopCategoriesBody {
  readonly filter: LedgerFilterBody;
  readonly side: CardSide;
  readonly groupBy: CardGrouping;
  readonly limit: number;
  readonly currency?: AssetId | null;
  readonly view?: TopView | null;
  readonly ownPeriod?: boolean | null;
}

export interface EntriesBody {
  readonly filter: LedgerFilterBody;
  readonly limit: number;
  readonly ownPeriod?: boolean | null;
}

export interface UpcomingPaymentsBody {
  readonly subjects: readonly SubjectId[];
  readonly folders: readonly FolderId[];
  readonly days: number;
  readonly limit: number;
}

export interface NetWorthTrendBody {
  readonly accounts: readonly AccountId[];
  readonly folders: readonly FolderId[];
  readonly period?: string | null;
  readonly from?: string | null;
  readonly to?: string | null;
  readonly step?: string | null;
  readonly currency?: AssetId | null;
  readonly prices?: string | null;
  readonly ownPeriod?: boolean | null;
}

export interface IncomeExpensesTrendBody {
  readonly filter: LedgerFilterBody;
  readonly show: TrendShow;
  readonly step?: string | null;
  readonly currency?: AssetId | null;
  readonly ownPeriod?: boolean | null;
}

export interface AllocationBody {
  readonly accounts: readonly AccountId[];
  readonly folders: readonly FolderId[];
  readonly groupBy: AllocationGrouping;
  readonly currency?: AssetId | null;
  readonly prices?: string | null;
}

export interface MoneyFlowBody {
  readonly filter: LedgerFilterBody;
  readonly groupBy: CardGrouping;
  readonly limit: number;
  readonly currency?: AssetId | null;
  readonly ownPeriod?: boolean | null;
}

export interface RatioBody {
  readonly part: RatioPartBody;
  readonly whole: RatioWholeBody;
  readonly withoutPartSubjects?: boolean | null;
  readonly goal?: RatioGoal | null;
  readonly period?: string | null;
  readonly from?: string | null;
  readonly to?: string | null;
  readonly currency?: AssetId | null;
  readonly ownPeriod?: boolean | null;
}

export interface RatioPartBody {
  readonly show: RatioShow;
  readonly filter: LedgerFilterBody;
  readonly name?: string | null;
}

export interface RatioWholeBody {
  readonly show: CardSide;
  readonly filter: LedgerFilterBody;
  readonly name?: string | null;
}

export interface UnsupportedBody {
  readonly place: number;
  readonly storedType?: string | null;
}

export interface DashboardLimitReached {
  readonly limit: number;
}

export interface UpdateDashboardBody {
  readonly version: number;
  readonly name: string;
  readonly cards: readonly CardBody[];
}

export interface DashboardCardNotStored {
  readonly id: DashboardId;
  readonly place: number;
}

export interface DashboardNotFound {
  readonly id: DashboardId;
}

export interface DashboardVersionConflict {
  readonly id: DashboardId;
  readonly current: number;
}

export interface MoveDashboardBody {
  readonly index: number;
}

export interface AssetIdentifierTaken {
  readonly key: string;
  readonly value: string;
}

export interface PriceAssetNotGlobal {
  readonly asset: AssetId;
}

export interface SetRole {
  readonly role: UserRole;
}

export type LastAdmin = Record<string, never>;

export interface UserNotFound {
  readonly id: UserId;
}

export interface SetPassword {
  readonly newPassword: string;
}

export type OwnPasswordReset = Record<string, never>;

export interface PriceJobList {
  readonly today: string;
  readonly jobs: readonly PriceJobView[];
}

export interface PriceJobView {
  readonly key: PriceJobKey;
  readonly hasMapping: boolean;
  readonly hasKey: boolean;
  readonly assetTypes: readonly AssetType[];
  readonly takesRange: boolean;
  readonly historyDays?: number | null;
  readonly nextRunAt?: string | null;
  readonly lastRun?: PriceRunSummary | null;
}

export type PriceJobKey =
  | 'NbuRates'
  | 'CoinGecko'
  | 'Inzhur'
  | 'BondAccrual';

export interface PriceRunSummary {
  readonly id: PriceRunId;
  readonly job: PriceJobKey;
  readonly trigger: RunTrigger;
  readonly requestedBy?: UserId | null;
  readonly from: string;
  readonly to: string;
  readonly startedAt: string;
  readonly finishedAt?: string | null;
  readonly status: RunStatus;
  readonly pricesWritten: number;
  readonly problemCount: number;
}

export type RunTrigger =
  | 'Schedule'
  | 'Manual';

export type RunStatus =
  | 'Running'
  | 'Succeeded'
  | 'PartlyFailed'
  | 'Failed';

export interface PriceRunPage {
  readonly items: readonly PriceRunSummary[];
  readonly next?: string | null;
  readonly prev?: string | null;
}

export interface PriceJobNotFound {
  readonly job: string;
}

export interface PriceRunView {
  readonly id: PriceRunId;
  readonly job: PriceJobKey;
  readonly trigger: RunTrigger;
  readonly requestedBy?: UserId | null;
  readonly from: string;
  readonly to: string;
  readonly startedAt: string;
  readonly finishedAt?: string | null;
  readonly status: RunStatus;
  readonly pricesWritten: number;
  readonly problemCount: number;
  readonly problems: readonly RunProblem[];
}

export interface RunProblem {
  readonly asset?: AssetId | null;
  readonly date?: string | null;
  readonly message: string;
}

export interface PriceRunNotFound {
  readonly id: PriceRunId;
}

export interface RunBody {
  readonly from?: string | null;
  readonly to?: string | null;
}

export interface PriceJobRangeUnsupported {
  readonly job: PriceJobKey;
}

export interface PriceJobRunning {
  readonly job: PriceJobKey;
}

export interface MappingView {
  readonly asset: AssetId;
  readonly ticker: string;
  readonly name: string;
  readonly type: AssetType;
  readonly isActive: boolean;
  readonly key?: string | null;
}

export interface PriceJobHasNoMapping {
  readonly job: PriceJobKey;
}

export interface MappingBody {
  readonly asset: string;
  readonly key?: string | null;
}

export interface PriceJobAssetInvalid {
  readonly job: PriceJobKey;
  readonly asset: AssetId;
}

export interface PriceJobAssetTaken {
  readonly job: PriceJobKey;
  readonly field: string;
}

export interface MappingKeyBody {
  readonly key?: string | null;
}

export interface PriceJobAssetNotFound {
  readonly job: PriceJobKey;
  readonly asset: AssetId;
}
