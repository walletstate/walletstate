// Generated from the server's endpoint declarations by WebClientGen. Do not edit.

import type { AccessTokenAdminRequired, AccessTokenLimitReached, AccessTokenNotFound, AccessTokenWalletNotFound, AccountFolderNotFound, AccountLimitReached, AccountNameTaken, AccountNotFound, AlreadyWalletMember, AssetIdentifierTaken, AssetNotFound, AssetTypeLocked, BondAssetInvalid, BondFaceAssetInvalid, BondTermsAmountsInvalid, BondTermsNotFound, DashboardCardNotStored, DashboardLimitReached, DashboardNotFound, DashboardVersionConflict, DeliveryNotFound, DepositAccountInvalid, DepositAccrualAmountsInvalid, DepositAccrualNotDue, DepositAccrualRecorded, DepositPeriodNotFound, DepositRateMissing, DepositRecordedPeriodsMoved, DepositReferenceInvalid, DepositTermsNotFound, DisplayAssetCannotBeDisabled, DisplayAssetNotEnabled, DistributionPaymentAssetInvalid, DistributionsAmountsInvalid, DistributionsAssetInvalid, DistributionsNotFound, EntryAccountNotFound, EntryAccountRetired, EntryAssetNotEnabled, EntryAssetNotSupported, EntryFormAccountMismatch, EntryNotFound, EntrySubjectNotFound, EntrySubjectRetired, EntryUnbalanced, EntryVersionConflict, FolderCycle, FolderLimitReached, FolderNameTaken, FolderNotEmpty, FolderNotFound, FolderTooDeep, GlobalAssetReadOnly, HoldingEntryLinked, HoldingLinkEntryInvalid, HoldingNotHeld, HoldingPartClosed, HoldingPartNotReopenable, HoldingPaymentAmountsInvalid, HoldingPaymentNotDue, HoldingPaymentNotFound, HoldingPayoutMissing, HoldingReferenceInvalid, HoldingReinvestInvalid, HoldingSettingsNotFound, HoldingSubjectInvalid, IconLimitReached, IconNotFound, InvalidCredentials, InviteExpired, InviteNotFound, ItemsNotFound, ItemsNotPending, LastAdmin, LookupAccountNotFound, LookupAssetNotEnabled, LookupInUse, LookupLimitReached, LookupNameTaken, LookupNotFound, MapperAccountNotFound, MapperAccountWrongType, MapperAssetNotEnabled, MapperFieldInUse, MapperInUse, MapperLimitReached, MapperLookupNotFound, MapperLookupWrongTarget, MapperNameTaken, MapperNotFound, MapperSampleUnreadable, NotWalletOwner, OwnPasswordReset, ParentFolderNotFound, PriceAssetNotEnabled, PriceAssetNotGlobal, PriceJobAssetInvalid, PriceJobAssetNotFound, PriceJobAssetTaken, PriceJobHasNoMapping, PriceJobNotFound, PriceJobRangeUnsupported, PriceJobRunning, PriceNotFound, PriceRunNotFound, PriceTaken, RegistrationClosed, SeriesTooLong, SourceDedupFieldInvalid, SourceHasEntries, SourceLimitReached, SourceMapperNotFound, SourceNameTaken, SourceNotFound, SubjectFolderNotFound, SubjectLimitReached, SubjectLinkLocked, SubjectLinkNotFound, SubjectNameTaken, SubjectNotFound, SupportedAssetNotFound, SystemAccountReadOnly, UnsortedMergeNotFound, UnsortedPairInvalid, UserNotFound, UsernameTaken, ValidationFailed, ValuationAssetRequired, WalletAssetFolderNotFound, WalletAssetLimitReached, WalletAssetNotFound, WalletNotFound } from './model';

/** 400: the request could not be decoded; `reason` names the decoding failure. */
export interface InvalidRequestError {
  readonly error: 'InvalidRequest';
  readonly message: string;
  readonly details: { readonly reason: string };
}

/** 401 or 403 from authentication and wallet access. */
export interface AuthError {
  readonly error: 'NoToken' | 'TokenExpired' | 'TokenRevoked' | 'InvalidToken' | 'WalletContextRequired' | 'NotWalletMember' | 'AdminRequired';
  readonly message: string;
  readonly details: Record<string, never>;
}

/** 404: no endpoint serves the path. */
export interface RouteNotFoundError {
  readonly error: 'RouteNotFound';
  readonly message: string;
  readonly details: { readonly method: string; readonly path: string };
}

/** 500: unexpected failure. */
export interface InternalError {
  readonly error: 'InternalError';
  readonly message: string;
  readonly requestId: string;
}

export type CommonError = InvalidRequestError | AuthError | RouteNotFoundError | InternalError;

/** 403 */
export interface AccessTokenAdminRequiredError {
  readonly error: 'AccessTokenAdminRequired';
  readonly message: string;
  readonly details: AccessTokenAdminRequired;
}

/** 409 */
export interface AccessTokenLimitReachedError {
  readonly error: 'AccessTokenLimitReached';
  readonly message: string;
  readonly details: AccessTokenLimitReached;
}

/** 404 */
export interface AccessTokenNotFoundError {
  readonly error: 'AccessTokenNotFound';
  readonly message: string;
  readonly details: AccessTokenNotFound;
}

/** 404 */
export interface AccessTokenWalletNotFoundError {
  readonly error: 'AccessTokenWalletNotFound';
  readonly message: string;
  readonly details: AccessTokenWalletNotFound;
}

/** 404 */
export interface AccountFolderNotFoundError {
  readonly error: 'AccountFolderNotFound';
  readonly message: string;
  readonly details: AccountFolderNotFound;
}

/** 409 */
export interface AccountLimitReachedError {
  readonly error: 'AccountLimitReached';
  readonly message: string;
  readonly details: AccountLimitReached;
}

/** 409 */
export interface AccountNameTakenError {
  readonly error: 'AccountNameTaken';
  readonly message: string;
  readonly details: AccountNameTaken;
}

/** 404 */
export interface AccountNotFoundError {
  readonly error: 'AccountNotFound';
  readonly message: string;
  readonly details: AccountNotFound;
}

/** 409 */
export interface AlreadyWalletMemberError {
  readonly error: 'AlreadyWalletMember';
  readonly message: string;
  readonly details: AlreadyWalletMember;
}

/** 409 */
export interface AssetIdentifierTakenError {
  readonly error: 'AssetIdentifierTaken';
  readonly message: string;
  readonly details: AssetIdentifierTaken;
}

/** 404 */
export interface AssetNotFoundError {
  readonly error: 'AssetNotFound';
  readonly message: string;
  readonly details: AssetNotFound;
}

/** 409 */
export interface AssetTypeLockedError {
  readonly error: 'AssetTypeLocked';
  readonly message: string;
  readonly details: AssetTypeLocked;
}

/** 409 */
export interface BondAssetInvalidError {
  readonly error: 'BondAssetInvalid';
  readonly message: string;
  readonly details: BondAssetInvalid;
}

/** 409 */
export interface BondFaceAssetInvalidError {
  readonly error: 'BondFaceAssetInvalid';
  readonly message: string;
  readonly details: BondFaceAssetInvalid;
}

/** 409 */
export interface BondTermsAmountsInvalidError {
  readonly error: 'BondTermsAmountsInvalid';
  readonly message: string;
  readonly details: BondTermsAmountsInvalid;
}

/** 404 */
export interface BondTermsNotFoundError {
  readonly error: 'BondTermsNotFound';
  readonly message: string;
  readonly details: BondTermsNotFound;
}

/** 400 */
export interface DashboardCardNotStoredError {
  readonly error: 'DashboardCardNotStored';
  readonly message: string;
  readonly details: DashboardCardNotStored;
}

/** 409 */
export interface DashboardLimitReachedError {
  readonly error: 'DashboardLimitReached';
  readonly message: string;
  readonly details: DashboardLimitReached;
}

/** 404 */
export interface DashboardNotFoundError {
  readonly error: 'DashboardNotFound';
  readonly message: string;
  readonly details: DashboardNotFound;
}

/** 409 */
export interface DashboardVersionConflictError {
  readonly error: 'DashboardVersionConflict';
  readonly message: string;
  readonly details: DashboardVersionConflict;
}

/** 404 */
export interface DeliveryNotFoundError {
  readonly error: 'DeliveryNotFound';
  readonly message: string;
  readonly details: DeliveryNotFound;
}

/** 409 */
export interface DepositAccountInvalidError {
  readonly error: 'DepositAccountInvalid';
  readonly message: string;
  readonly details: DepositAccountInvalid;
}

/** 409 */
export interface DepositAccrualAmountsInvalidError {
  readonly error: 'DepositAccrualAmountsInvalid';
  readonly message: string;
  readonly details: DepositAccrualAmountsInvalid;
}

/** 409 */
export interface DepositAccrualNotDueError {
  readonly error: 'DepositAccrualNotDue';
  readonly message: string;
  readonly details: DepositAccrualNotDue;
}

/** 409 */
export interface DepositAccrualRecordedError {
  readonly error: 'DepositAccrualRecorded';
  readonly message: string;
  readonly details: DepositAccrualRecorded;
}

/** 404 */
export interface DepositPeriodNotFoundError {
  readonly error: 'DepositPeriodNotFound';
  readonly message: string;
  readonly details: DepositPeriodNotFound;
}

/** 409 */
export interface DepositRateMissingError {
  readonly error: 'DepositRateMissing';
  readonly message: string;
  readonly details: DepositRateMissing;
}

/** 409 */
export interface DepositRecordedPeriodsMovedError {
  readonly error: 'DepositRecordedPeriodsMoved';
  readonly message: string;
  readonly details: DepositRecordedPeriodsMoved;
}

/** 409 */
export interface DepositReferenceInvalidError {
  readonly error: 'DepositReferenceInvalid';
  readonly message: string;
  readonly details: DepositReferenceInvalid;
}

/** 404 */
export interface DepositTermsNotFoundError {
  readonly error: 'DepositTermsNotFound';
  readonly message: string;
  readonly details: DepositTermsNotFound;
}

/** 409 */
export interface DisplayAssetCannotBeDisabledError {
  readonly error: 'DisplayAssetCannotBeDisabled';
  readonly message: string;
  readonly details: DisplayAssetCannotBeDisabled;
}

/** 409 */
export interface DisplayAssetNotEnabledError {
  readonly error: 'DisplayAssetNotEnabled';
  readonly message: string;
  readonly details: DisplayAssetNotEnabled;
}

/** 409 */
export interface DistributionPaymentAssetInvalidError {
  readonly error: 'DistributionPaymentAssetInvalid';
  readonly message: string;
  readonly details: DistributionPaymentAssetInvalid;
}

/** 409 */
export interface DistributionsAmountsInvalidError {
  readonly error: 'DistributionsAmountsInvalid';
  readonly message: string;
  readonly details: DistributionsAmountsInvalid;
}

/** 409 */
export interface DistributionsAssetInvalidError {
  readonly error: 'DistributionsAssetInvalid';
  readonly message: string;
  readonly details: DistributionsAssetInvalid;
}

/** 404 */
export interface DistributionsNotFoundError {
  readonly error: 'DistributionsNotFound';
  readonly message: string;
  readonly details: DistributionsNotFound;
}

/** 404 */
export interface EntryAccountNotFoundError {
  readonly error: 'EntryAccountNotFound';
  readonly message: string;
  readonly details: EntryAccountNotFound;
}

/** 409 */
export interface EntryAccountRetiredError {
  readonly error: 'EntryAccountRetired';
  readonly message: string;
  readonly details: EntryAccountRetired;
}

/** 409 */
export interface EntryAssetNotEnabledError {
  readonly error: 'EntryAssetNotEnabled';
  readonly message: string;
  readonly details: EntryAssetNotEnabled;
}

/** 409 */
export interface EntryAssetNotSupportedError {
  readonly error: 'EntryAssetNotSupported';
  readonly message: string;
  readonly details: EntryAssetNotSupported;
}

/** 400 */
export interface EntryFormAccountMismatchError {
  readonly error: 'EntryFormAccountMismatch';
  readonly message: string;
  readonly details: EntryFormAccountMismatch;
}

/** 404 */
export interface EntryNotFoundError {
  readonly error: 'EntryNotFound';
  readonly message: string;
  readonly details: EntryNotFound;
}

/** 404 */
export interface EntrySubjectNotFoundError {
  readonly error: 'EntrySubjectNotFound';
  readonly message: string;
  readonly details: EntrySubjectNotFound;
}

/** 409 */
export interface EntrySubjectRetiredError {
  readonly error: 'EntrySubjectRetired';
  readonly message: string;
  readonly details: EntrySubjectRetired;
}

/** 400 */
export interface EntryUnbalancedError {
  readonly error: 'EntryUnbalanced';
  readonly message: string;
  readonly details: EntryUnbalanced;
}

/** 409 */
export interface EntryVersionConflictError {
  readonly error: 'EntryVersionConflict';
  readonly message: string;
  readonly details: EntryVersionConflict;
}

/** 409 */
export interface FolderCycleError {
  readonly error: 'FolderCycle';
  readonly message: string;
  readonly details: FolderCycle;
}

/** 409 */
export interface FolderLimitReachedError {
  readonly error: 'FolderLimitReached';
  readonly message: string;
  readonly details: FolderLimitReached;
}

/** 409 */
export interface FolderNameTakenError {
  readonly error: 'FolderNameTaken';
  readonly message: string;
  readonly details: FolderNameTaken;
}

/** 409 */
export interface FolderNotEmptyError {
  readonly error: 'FolderNotEmpty';
  readonly message: string;
  readonly details: FolderNotEmpty;
}

/** 404 */
export interface FolderNotFoundError {
  readonly error: 'FolderNotFound';
  readonly message: string;
  readonly details: FolderNotFound;
}

/** 409 */
export interface FolderTooDeepError {
  readonly error: 'FolderTooDeep';
  readonly message: string;
  readonly details: FolderTooDeep;
}

/** 403 */
export interface GlobalAssetReadOnlyError {
  readonly error: 'GlobalAssetReadOnly';
  readonly message: string;
  readonly details: GlobalAssetReadOnly;
}

/** 409 */
export interface HoldingEntryLinkedError {
  readonly error: 'HoldingEntryLinked';
  readonly message: string;
  readonly details: HoldingEntryLinked;
}

/** 409 */
export interface HoldingLinkEntryInvalidError {
  readonly error: 'HoldingLinkEntryInvalid';
  readonly message: string;
  readonly details: HoldingLinkEntryInvalid;
}

/** 409 */
export interface HoldingNotHeldError {
  readonly error: 'HoldingNotHeld';
  readonly message: string;
  readonly details: HoldingNotHeld;
}

/** 409 */
export interface HoldingPartClosedError {
  readonly error: 'HoldingPartClosed';
  readonly message: string;
  readonly details: HoldingPartClosed;
}

/** 409 */
export interface HoldingPartNotReopenableError {
  readonly error: 'HoldingPartNotReopenable';
  readonly message: string;
  readonly details: HoldingPartNotReopenable;
}

/** 409 */
export interface HoldingPaymentAmountsInvalidError {
  readonly error: 'HoldingPaymentAmountsInvalid';
  readonly message: string;
  readonly details: HoldingPaymentAmountsInvalid;
}

/** 409 */
export interface HoldingPaymentNotDueError {
  readonly error: 'HoldingPaymentNotDue';
  readonly message: string;
  readonly details: HoldingPaymentNotDue;
}

/** 404 */
export interface HoldingPaymentNotFoundError {
  readonly error: 'HoldingPaymentNotFound';
  readonly message: string;
  readonly details: HoldingPaymentNotFound;
}

/** 409 */
export interface HoldingPayoutMissingError {
  readonly error: 'HoldingPayoutMissing';
  readonly message: string;
  readonly details: HoldingPayoutMissing;
}

/** 409 */
export interface HoldingReferenceInvalidError {
  readonly error: 'HoldingReferenceInvalid';
  readonly message: string;
  readonly details: HoldingReferenceInvalid;
}

/** 409 */
export interface HoldingReinvestInvalidError {
  readonly error: 'HoldingReinvestInvalid';
  readonly message: string;
  readonly details: HoldingReinvestInvalid;
}

/** 404 */
export interface HoldingSettingsNotFoundError {
  readonly error: 'HoldingSettingsNotFound';
  readonly message: string;
  readonly details: HoldingSettingsNotFound;
}

/** 409 */
export interface HoldingSubjectInvalidError {
  readonly error: 'HoldingSubjectInvalid';
  readonly message: string;
  readonly details: HoldingSubjectInvalid;
}

/** 409 */
export interface IconLimitReachedError {
  readonly error: 'IconLimitReached';
  readonly message: string;
  readonly details: IconLimitReached;
}

/** 404 */
export interface IconNotFoundError {
  readonly error: 'IconNotFound';
  readonly message: string;
  readonly details: IconNotFound;
}

/** 403 */
export interface InvalidCredentialsError {
  readonly error: 'InvalidCredentials';
  readonly message: string;
  readonly details: InvalidCredentials;
}

/** 403 */
export interface InviteExpiredError {
  readonly error: 'InviteExpired';
  readonly message: string;
  readonly details: InviteExpired;
}

/** 404 */
export interface InviteNotFoundError {
  readonly error: 'InviteNotFound';
  readonly message: string;
  readonly details: InviteNotFound;
}

/** 404 */
export interface ItemsNotFoundError {
  readonly error: 'ItemsNotFound';
  readonly message: string;
  readonly details: ItemsNotFound;
}

/** 409 */
export interface ItemsNotPendingError {
  readonly error: 'ItemsNotPending';
  readonly message: string;
  readonly details: ItemsNotPending;
}

/** 409 */
export interface LastAdminError {
  readonly error: 'LastAdmin';
  readonly message: string;
  readonly details: LastAdmin;
}

/** 404 */
export interface LookupAccountNotFoundError {
  readonly error: 'LookupAccountNotFound';
  readonly message: string;
  readonly details: LookupAccountNotFound;
}

/** 409 */
export interface LookupAssetNotEnabledError {
  readonly error: 'LookupAssetNotEnabled';
  readonly message: string;
  readonly details: LookupAssetNotEnabled;
}

/** 409 */
export interface LookupInUseError {
  readonly error: 'LookupInUse';
  readonly message: string;
  readonly details: LookupInUse;
}

/** 409 */
export interface LookupLimitReachedError {
  readonly error: 'LookupLimitReached';
  readonly message: string;
  readonly details: LookupLimitReached;
}

/** 409 */
export interface LookupNameTakenError {
  readonly error: 'LookupNameTaken';
  readonly message: string;
  readonly details: LookupNameTaken;
}

/** 404 */
export interface LookupNotFoundError {
  readonly error: 'LookupNotFound';
  readonly message: string;
  readonly details: LookupNotFound;
}

/** 404 */
export interface MapperAccountNotFoundError {
  readonly error: 'MapperAccountNotFound';
  readonly message: string;
  readonly details: MapperAccountNotFound;
}

/** 400 */
export interface MapperAccountWrongTypeError {
  readonly error: 'MapperAccountWrongType';
  readonly message: string;
  readonly details: MapperAccountWrongType;
}

/** 409 */
export interface MapperAssetNotEnabledError {
  readonly error: 'MapperAssetNotEnabled';
  readonly message: string;
  readonly details: MapperAssetNotEnabled;
}

/** 409 */
export interface MapperFieldInUseError {
  readonly error: 'MapperFieldInUse';
  readonly message: string;
  readonly details: MapperFieldInUse;
}

/** 409 */
export interface MapperInUseError {
  readonly error: 'MapperInUse';
  readonly message: string;
  readonly details: MapperInUse;
}

/** 409 */
export interface MapperLimitReachedError {
  readonly error: 'MapperLimitReached';
  readonly message: string;
  readonly details: MapperLimitReached;
}

/** 404 */
export interface MapperLookupNotFoundError {
  readonly error: 'MapperLookupNotFound';
  readonly message: string;
  readonly details: MapperLookupNotFound;
}

/** 400 */
export interface MapperLookupWrongTargetError {
  readonly error: 'MapperLookupWrongTarget';
  readonly message: string;
  readonly details: MapperLookupWrongTarget;
}

/** 409 */
export interface MapperNameTakenError {
  readonly error: 'MapperNameTaken';
  readonly message: string;
  readonly details: MapperNameTaken;
}

/** 404 */
export interface MapperNotFoundError {
  readonly error: 'MapperNotFound';
  readonly message: string;
  readonly details: MapperNotFound;
}

/** 400 */
export interface MapperSampleUnreadableError {
  readonly error: 'MapperSampleUnreadable';
  readonly message: string;
  readonly details: MapperSampleUnreadable;
}

/** 403 */
export interface NotWalletOwnerError {
  readonly error: 'NotWalletOwner';
  readonly message: string;
  readonly details: NotWalletOwner;
}

/** 409 */
export interface OwnPasswordResetError {
  readonly error: 'OwnPasswordReset';
  readonly message: string;
  readonly details: OwnPasswordReset;
}

/** 404 */
export interface ParentFolderNotFoundError {
  readonly error: 'ParentFolderNotFound';
  readonly message: string;
  readonly details: ParentFolderNotFound;
}

/** 409 */
export interface PriceAssetNotEnabledError {
  readonly error: 'PriceAssetNotEnabled';
  readonly message: string;
  readonly details: PriceAssetNotEnabled;
}

/** 409 */
export interface PriceAssetNotGlobalError {
  readonly error: 'PriceAssetNotGlobal';
  readonly message: string;
  readonly details: PriceAssetNotGlobal;
}

/** 409 */
export interface PriceJobAssetInvalidError {
  readonly error: 'PriceJobAssetInvalid';
  readonly message: string;
  readonly details: PriceJobAssetInvalid;
}

/** 404 */
export interface PriceJobAssetNotFoundError {
  readonly error: 'PriceJobAssetNotFound';
  readonly message: string;
  readonly details: PriceJobAssetNotFound;
}

/** 409 */
export interface PriceJobAssetTakenError {
  readonly error: 'PriceJobAssetTaken';
  readonly message: string;
  readonly details: PriceJobAssetTaken;
}

/** 409 */
export interface PriceJobHasNoMappingError {
  readonly error: 'PriceJobHasNoMapping';
  readonly message: string;
  readonly details: PriceJobHasNoMapping;
}

/** 404 */
export interface PriceJobNotFoundError {
  readonly error: 'PriceJobNotFound';
  readonly message: string;
  readonly details: PriceJobNotFound;
}

/** 409 */
export interface PriceJobRangeUnsupportedError {
  readonly error: 'PriceJobRangeUnsupported';
  readonly message: string;
  readonly details: PriceJobRangeUnsupported;
}

/** 409 */
export interface PriceJobRunningError {
  readonly error: 'PriceJobRunning';
  readonly message: string;
  readonly details: PriceJobRunning;
}

/** 404 */
export interface PriceNotFoundError {
  readonly error: 'PriceNotFound';
  readonly message: string;
  readonly details: PriceNotFound;
}

/** 404 */
export interface PriceRunNotFoundError {
  readonly error: 'PriceRunNotFound';
  readonly message: string;
  readonly details: PriceRunNotFound;
}

/** 409 */
export interface PriceTakenError {
  readonly error: 'PriceTaken';
  readonly message: string;
  readonly details: PriceTaken;
}

/** 403 */
export interface RegistrationClosedError {
  readonly error: 'RegistrationClosed';
  readonly message: string;
  readonly details: RegistrationClosed;
}

/** 400 */
export interface SeriesTooLongError {
  readonly error: 'SeriesTooLong';
  readonly message: string;
  readonly details: SeriesTooLong;
}

/** 400 */
export interface SourceDedupFieldInvalidError {
  readonly error: 'SourceDedupFieldInvalid';
  readonly message: string;
  readonly details: SourceDedupFieldInvalid;
}

/** 409 */
export interface SourceHasEntriesError {
  readonly error: 'SourceHasEntries';
  readonly message: string;
  readonly details: SourceHasEntries;
}

/** 409 */
export interface SourceLimitReachedError {
  readonly error: 'SourceLimitReached';
  readonly message: string;
  readonly details: SourceLimitReached;
}

/** 404 */
export interface SourceMapperNotFoundError {
  readonly error: 'SourceMapperNotFound';
  readonly message: string;
  readonly details: SourceMapperNotFound;
}

/** 409 */
export interface SourceNameTakenError {
  readonly error: 'SourceNameTaken';
  readonly message: string;
  readonly details: SourceNameTaken;
}

/** 404 */
export interface SourceNotFoundError {
  readonly error: 'SourceNotFound';
  readonly message: string;
  readonly details: SourceNotFound;
}

/** 404 */
export interface SubjectFolderNotFoundError {
  readonly error: 'SubjectFolderNotFound';
  readonly message: string;
  readonly details: SubjectFolderNotFound;
}

/** 409 */
export interface SubjectLimitReachedError {
  readonly error: 'SubjectLimitReached';
  readonly message: string;
  readonly details: SubjectLimitReached;
}

/** 409 */
export interface SubjectLinkLockedError {
  readonly error: 'SubjectLinkLocked';
  readonly message: string;
  readonly details: SubjectLinkLocked;
}

/** 404 */
export interface SubjectLinkNotFoundError {
  readonly error: 'SubjectLinkNotFound';
  readonly message: string;
  readonly details: SubjectLinkNotFound;
}

/** 409 */
export interface SubjectNameTakenError {
  readonly error: 'SubjectNameTaken';
  readonly message: string;
  readonly details: SubjectNameTaken;
}

/** 404 */
export interface SubjectNotFoundError {
  readonly error: 'SubjectNotFound';
  readonly message: string;
  readonly details: SubjectNotFound;
}

/** 404 */
export interface SupportedAssetNotFoundError {
  readonly error: 'SupportedAssetNotFound';
  readonly message: string;
  readonly details: SupportedAssetNotFound;
}

/** 409 */
export interface SystemAccountReadOnlyError {
  readonly error: 'SystemAccountReadOnly';
  readonly message: string;
  readonly details: SystemAccountReadOnly;
}

/** 404 */
export interface UnsortedMergeNotFoundError {
  readonly error: 'UnsortedMergeNotFound';
  readonly message: string;
  readonly details: UnsortedMergeNotFound;
}

/** 409 */
export interface UnsortedPairInvalidError {
  readonly error: 'UnsortedPairInvalid';
  readonly message: string;
  readonly details: UnsortedPairInvalid;
}

/** 404 */
export interface UserNotFoundError {
  readonly error: 'UserNotFound';
  readonly message: string;
  readonly details: UserNotFound;
}

/** 409 */
export interface UsernameTakenError {
  readonly error: 'UsernameTaken';
  readonly message: string;
  readonly details: UsernameTaken;
}

/** 400 */
export interface ValidationFailedError {
  readonly error: 'ValidationFailed';
  readonly message: string;
  readonly details: ValidationFailed;
}

/** 409 */
export interface ValuationAssetRequiredError {
  readonly error: 'ValuationAssetRequired';
  readonly message: string;
  readonly details: ValuationAssetRequired;
}

/** 404 */
export interface WalletAssetFolderNotFoundError {
  readonly error: 'WalletAssetFolderNotFound';
  readonly message: string;
  readonly details: WalletAssetFolderNotFound;
}

/** 409 */
export interface WalletAssetLimitReachedError {
  readonly error: 'WalletAssetLimitReached';
  readonly message: string;
  readonly details: WalletAssetLimitReached;
}

/** 404 */
export interface WalletAssetNotFoundError {
  readonly error: 'WalletAssetNotFound';
  readonly message: string;
  readonly details: WalletAssetNotFound;
}

/** 404 */
export interface WalletNotFoundError {
  readonly error: 'WalletNotFound';
  readonly message: string;
  readonly details: WalletNotFound;
}

/** Every error any endpoint may return. */
export type ApiError = AccessTokenAdminRequiredError | AccessTokenLimitReachedError | AccessTokenNotFoundError | AccessTokenWalletNotFoundError | AccountFolderNotFoundError | AccountLimitReachedError | AccountNameTakenError | AccountNotFoundError | AlreadyWalletMemberError | AssetIdentifierTakenError | AssetNotFoundError | AssetTypeLockedError | BondAssetInvalidError | BondFaceAssetInvalidError | BondTermsAmountsInvalidError | BondTermsNotFoundError | DashboardCardNotStoredError | DashboardLimitReachedError | DashboardNotFoundError | DashboardVersionConflictError | DeliveryNotFoundError | DepositAccountInvalidError | DepositAccrualAmountsInvalidError | DepositAccrualNotDueError | DepositAccrualRecordedError | DepositPeriodNotFoundError | DepositRateMissingError | DepositRecordedPeriodsMovedError | DepositReferenceInvalidError | DepositTermsNotFoundError | DisplayAssetCannotBeDisabledError | DisplayAssetNotEnabledError | DistributionPaymentAssetInvalidError | DistributionsAmountsInvalidError | DistributionsAssetInvalidError | DistributionsNotFoundError | EntryAccountNotFoundError | EntryAccountRetiredError | EntryAssetNotEnabledError | EntryAssetNotSupportedError | EntryFormAccountMismatchError | EntryNotFoundError | EntrySubjectNotFoundError | EntrySubjectRetiredError | EntryUnbalancedError | EntryVersionConflictError | FolderCycleError | FolderLimitReachedError | FolderNameTakenError | FolderNotEmptyError | FolderNotFoundError | FolderTooDeepError | GlobalAssetReadOnlyError | HoldingEntryLinkedError | HoldingLinkEntryInvalidError | HoldingNotHeldError | HoldingPartClosedError | HoldingPartNotReopenableError | HoldingPaymentAmountsInvalidError | HoldingPaymentNotDueError | HoldingPaymentNotFoundError | HoldingPayoutMissingError | HoldingReferenceInvalidError | HoldingReinvestInvalidError | HoldingSettingsNotFoundError | HoldingSubjectInvalidError | IconLimitReachedError | IconNotFoundError | InvalidCredentialsError | InviteExpiredError | InviteNotFoundError | ItemsNotFoundError | ItemsNotPendingError | LastAdminError | LookupAccountNotFoundError | LookupAssetNotEnabledError | LookupInUseError | LookupLimitReachedError | LookupNameTakenError | LookupNotFoundError | MapperAccountNotFoundError | MapperAccountWrongTypeError | MapperAssetNotEnabledError | MapperFieldInUseError | MapperInUseError | MapperLimitReachedError | MapperLookupNotFoundError | MapperLookupWrongTargetError | MapperNameTakenError | MapperNotFoundError | MapperSampleUnreadableError | NotWalletOwnerError | OwnPasswordResetError | ParentFolderNotFoundError | PriceAssetNotEnabledError | PriceAssetNotGlobalError | PriceJobAssetInvalidError | PriceJobAssetNotFoundError | PriceJobAssetTakenError | PriceJobHasNoMappingError | PriceJobNotFoundError | PriceJobRangeUnsupportedError | PriceJobRunningError | PriceNotFoundError | PriceRunNotFoundError | PriceTakenError | RegistrationClosedError | SeriesTooLongError | SourceDedupFieldInvalidError | SourceHasEntriesError | SourceLimitReachedError | SourceMapperNotFoundError | SourceNameTakenError | SourceNotFoundError | SubjectFolderNotFoundError | SubjectLimitReachedError | SubjectLinkLockedError | SubjectLinkNotFoundError | SubjectNameTakenError | SubjectNotFoundError | SupportedAssetNotFoundError | SystemAccountReadOnlyError | UnsortedMergeNotFoundError | UnsortedPairInvalidError | UserNotFoundError | UsernameTakenError | ValidationFailedError | ValuationAssetRequiredError | WalletAssetFolderNotFoundError | WalletAssetLimitReachedError | WalletAssetNotFoundError | WalletNotFoundError | CommonError;

export type AddPriceJobAssetError = ValidationFailedError | PriceJobAssetInvalidError | PriceJobAssetTakenError | PriceJobHasNoMappingError | PriceJobNotFoundError | CommonError;
export type ChangePasswordError = ValidationFailedError | InvalidCredentialsError | CommonError;
export type ChangePriceJobAssetError = ValidationFailedError | PriceJobAssetNotFoundError | PriceJobAssetTakenError | PriceJobHasNoMappingError | PriceJobNotFoundError | CommonError;
export type CheckHookError = CommonError;
export type CommitItemsError = ValidationFailedError | ItemsNotFoundError | ItemsNotPendingError | SourceNotFoundError | CommonError;
export type CreateAccessTokenError = ValidationFailedError | AccessTokenAdminRequiredError | AccessTokenLimitReachedError | AccessTokenWalletNotFoundError | CommonError;
export type CreateAccountError = ValidationFailedError | IconNotFoundError | AccountFolderNotFoundError | AccountLimitReachedError | AccountNameTakenError | SupportedAssetNotFoundError | CommonError;
export type CreateAssetError = ValidationFailedError | IconNotFoundError | WalletAssetLimitReachedError | CommonError;
export type CreateDashboardError = ValidationFailedError | DashboardLimitReachedError | CommonError;
export type CreateEntryError = ValidationFailedError | EntryAccountNotFoundError | EntryAccountRetiredError | EntryAssetNotEnabledError | EntryAssetNotSupportedError | EntrySubjectNotFoundError | EntrySubjectRetiredError | EntryUnbalancedError | CommonError;
export type CreateFolderError = ValidationFailedError | FolderLimitReachedError | FolderNameTakenError | FolderTooDeepError | ParentFolderNotFoundError | CommonError;
export type CreateGlobalAssetError = ValidationFailedError | IconNotFoundError | AssetIdentifierTakenError | CommonError;
export type CreateInviteError = CommonError;
export type CreateLookupError = ValidationFailedError | LookupAccountNotFoundError | LookupAssetNotEnabledError | LookupLimitReachedError | LookupNameTakenError | CommonError;
export type CreateMapperError = ValidationFailedError | MapperAccountNotFoundError | MapperAccountWrongTypeError | MapperAssetNotEnabledError | MapperLimitReachedError | MapperLookupNotFoundError | MapperLookupWrongTargetError | MapperNameTakenError | CommonError;
export type CreateMarketPriceError = ValidationFailedError | PriceAssetNotGlobalError | PriceTakenError | CommonError;
export type CreatePriceError = ValidationFailedError | PriceAssetNotEnabledError | PriceTakenError | CommonError;
export type CreateSimpleEntryError = ValidationFailedError | EntryAccountNotFoundError | EntryAccountRetiredError | EntryAssetNotEnabledError | EntryAssetNotSupportedError | EntryFormAccountMismatchError | EntrySubjectNotFoundError | EntrySubjectRetiredError | EntryUnbalancedError | CommonError;
export type CreateSourceError = ValidationFailedError | SourceDedupFieldInvalidError | SourceLimitReachedError | SourceMapperNotFoundError | SourceNameTakenError | CommonError;
export type CreateSubjectError = ValidationFailedError | IconNotFoundError | SubjectFolderNotFoundError | SubjectLimitReachedError | SubjectLinkNotFoundError | SubjectNameTakenError | CommonError;
export type CreateUnsortedMergeError = ValidationFailedError | EntryNotFoundError | EntryVersionConflictError | UnsortedPairInvalidError | CommonError;
export type CreateWalletError = ValidationFailedError | CommonError;
export type DeleteDashboardError = DashboardNotFoundError | CommonError;
export type DeleteEntryError = EntryNotFoundError | EntryVersionConflictError | CommonError;
export type DeleteFolderError = FolderNotEmptyError | FolderNotFoundError | CommonError;
export type DeleteLookupError = LookupInUseError | LookupNotFoundError | CommonError;
export type DeleteMapperError = MapperInUseError | MapperNotFoundError | CommonError;
export type DeleteMarketPriceError = PriceNotFoundError | CommonError;
export type DeletePriceError = PriceNotFoundError | CommonError;
export type DeleteSourceError = SourceHasEntriesError | SourceNotFoundError | CommonError;
export type DisableAssetError = DisplayAssetCannotBeDisabledError | WalletAssetNotFoundError | CommonError;
export type DiscardItemsError = ValidationFailedError | ItemsNotFoundError | ItemsNotPendingError | SourceNotFoundError | CommonError;
export type DismissUnsortedPairError = EntryNotFoundError | UnsortedPairInvalidError | CommonError;
export type EditGlobalIconError = ValidationFailedError | IconNotFoundError | CommonError;
export type EditIconError = ValidationFailedError | IconNotFoundError | CommonError;
export type EnableAssetError = AssetNotFoundError | WalletAssetLimitReachedError | CommonError;
export type EnterWalletError = WalletNotFoundError | CommonError;
export type GetAccountTotalsError = ValidationFailedError | AssetNotFoundError | CommonError;
export type GetAssetError = AssetNotFoundError | CommonError;
export type GetAuthOptionsError = CommonError;
export type GetBondTermsError = AssetNotFoundError | BondTermsNotFoundError | CommonError;
export type GetCategoryTotalsError = ValidationFailedError | AssetNotFoundError | CommonError;
export type GetCurrentWalletError = CommonError;
export type GetDeliveryPayloadError = DeliveryNotFoundError | CommonError;
export type GetDepositScheduleError = ValidationFailedError | DepositTermsNotFoundError | SubjectNotFoundError | CommonError;
export type GetDepositTermsError = DepositTermsNotFoundError | SubjectNotFoundError | CommonError;
export type GetDistributionsError = AssetNotFoundError | DistributionsNotFoundError | CommonError;
export type GetEntryError = EntryNotFoundError | CommonError;
export type GetGlobalBondTermsError = AssetNotFoundError | BondTermsNotFoundError | CommonError;
export type GetGlobalDistributionsError = AssetNotFoundError | DistributionsNotFoundError | CommonError;
export type GetGlobalIconContentError = IconNotFoundError | CommonError;
export type GetHoldingLinkCandidatesError = ValidationFailedError | HoldingPaymentNotFoundError | HoldingPayoutMissingError | HoldingSettingsNotFoundError | SubjectNotFoundError | CommonError;
export type GetHoldingScheduleError = HoldingSettingsNotFoundError | SubjectNotFoundError | CommonError;
export type GetHoldingSettingsError = HoldingSettingsNotFoundError | SubjectNotFoundError | CommonError;
export type GetIconContentError = IconNotFoundError | CommonError;
export type GetIncomeExpensesError = ValidationFailedError | SeriesTooLongError | AssetNotFoundError | ValuationAssetRequiredError | CommonError;
export type GetLookupError = LookupNotFoundError | CommonError;
export type GetMapperError = MapperNotFoundError | CommonError;
export type GetNetWorthError = ValidationFailedError | SeriesTooLongError | AssetNotFoundError | ValuationAssetRequiredError | CommonError;
export type GetPlacementTotalsError = ValidationFailedError | AssetNotFoundError | CommonError;
export type GetPriceRunError = PriceRunNotFoundError | CommonError;
export type GetPriceSeriesError = ValidationFailedError | AssetNotFoundError | CommonError;
export type GetSessionError = CommonError;
export type GetSourceError = SourceNotFoundError | CommonError;
export type GetSubjectReportError = ValidationFailedError | SubjectNotFoundError | CommonError;
export type GetSubjectTotalsError = ValidationFailedError | AssetNotFoundError | CommonError;
export type GetUnsortedSummaryError = CommonError;
export type GetValuationError = ValidationFailedError | AssetNotFoundError | ValuationAssetRequiredError | CommonError;
export type JoinWalletError = ValidationFailedError | AlreadyWalletMemberError | InviteExpiredError | InviteNotFoundError | CommonError;
export type LinkHoldingPaymentError = ValidationFailedError | EntryAccountRetiredError | EntryAssetNotEnabledError | EntryAssetNotSupportedError | EntryNotFoundError | EntrySubjectRetiredError | EntryVersionConflictError | HoldingEntryLinkedError | HoldingLinkEntryInvalidError | HoldingNotHeldError | HoldingPartClosedError | HoldingPaymentAmountsInvalidError | HoldingPaymentNotDueError | HoldingPaymentNotFoundError | HoldingPayoutMissingError | HoldingSettingsNotFoundError | SubjectNotFoundError | CommonError;
export type ListAccessTokensError = CommonError;
export type ListAccountPostingsError = ValidationFailedError | AccountNotFoundError | CommonError;
export type ListAccountsError = CommonError;
export type ListAssetsError = ValidationFailedError | CommonError;
export type ListBalancesError = ValidationFailedError | AccountNotFoundError | CommonError;
export type ListDashboardsError = CommonError;
export type ListDepositsError = CommonError;
export type ListEntriesError = ValidationFailedError | CommonError;
export type ListEntryVersionsError = EntryNotFoundError | CommonError;
export type ListFoldersError = ValidationFailedError | CommonError;
export type ListGlobalAssetsError = ValidationFailedError | CommonError;
export type ListGlobalIconsError = CommonError;
export type ListHoldingsError = CommonError;
export type ListIconsError = CommonError;
export type ListLookupsError = CommonError;
export type ListMappersError = CommonError;
export type ListMarketPricesError = ValidationFailedError | AssetNotFoundError | CommonError;
export type ListPriceJobAssetsError = PriceJobHasNoMappingError | PriceJobNotFoundError | CommonError;
export type ListPriceJobsError = CommonError;
export type ListPriceRunsError = ValidationFailedError | PriceJobNotFoundError | CommonError;
export type ListPricesError = ValidationFailedError | AssetNotFoundError | CommonError;
export type ListSourceDeliveriesError = ValidationFailedError | SourceNotFoundError | CommonError;
export type ListSourceItemsError = ValidationFailedError | SourceNotFoundError | CommonError;
export type ListSourcesError = CommonError;
export type ListSubjectsError = CommonError;
export type ListTagsError = ValidationFailedError | CommonError;
export type ListUnsortedError = ValidationFailedError | CommonError;
export type ListUnsortedMergesError = ValidationFailedError | CommonError;
export type ListUnsortedPairsError = CommonError;
export type ListUsersError = CommonError;
export type ListWalletAssetsError = CommonError;
export type ListWalletsError = CommonError;
export type ListZonesError = CommonError;
export type MoveAccountError = ValidationFailedError | AccountFolderNotFoundError | AccountNotFoundError | SystemAccountReadOnlyError | CommonError;
export type MoveDashboardError = ValidationFailedError | DashboardNotFoundError | CommonError;
export type MoveFolderError = ValidationFailedError | FolderCycleError | FolderNameTakenError | FolderNotFoundError | FolderTooDeepError | ParentFolderNotFoundError | CommonError;
export type MoveSubjectError = ValidationFailedError | SubjectFolderNotFoundError | SubjectNotFoundError | CommonError;
export type MoveWalletAssetError = ValidationFailedError | WalletAssetFolderNotFoundError | WalletAssetNotFoundError | CommonError;
export type PreviewMapperError = ValidationFailedError | MapperAccountNotFoundError | MapperAccountWrongTypeError | MapperAssetNotEnabledError | MapperLookupNotFoundError | MapperLookupWrongTargetError | MapperSampleUnreadableError | CommonError;
export type ReactivateAccountError = AccountNotFoundError | CommonError;
export type ReactivateSubjectError = SubjectNotFoundError | CommonError;
export type ReceiveHookError = CommonError;
export type RecordDepositAccrualError = ValidationFailedError | DepositAccrualAmountsInvalidError | DepositAccrualNotDueError | DepositAccrualRecordedError | DepositPeriodNotFoundError | DepositRateMissingError | DepositTermsNotFoundError | EntryAccountRetiredError | EntryAssetNotEnabledError | EntryAssetNotSupportedError | EntrySubjectRetiredError | SubjectNotFoundError | CommonError;
export type RecordHoldingPaymentError = ValidationFailedError | EntryAccountRetiredError | EntryAssetNotEnabledError | EntryAssetNotSupportedError | EntrySubjectRetiredError | HoldingNotHeldError | HoldingPartClosedError | HoldingPaymentAmountsInvalidError | HoldingPaymentNotDueError | HoldingPaymentNotFoundError | HoldingPayoutMissingError | HoldingReinvestInvalidError | HoldingSettingsNotFoundError | SubjectNotFoundError | CommonError;
export type RegisterError = ValidationFailedError | RegistrationClosedError | UsernameTakenError | CommonError;
export type RemapSourceError = SourceNotFoundError | CommonError;
export type RemoveBondTermsError = AssetNotFoundError | BondTermsNotFoundError | CommonError;
export type RemoveDepositTermsError = DepositTermsNotFoundError | SubjectNotFoundError | CommonError;
export type RemoveDistributionsError = AssetNotFoundError | DistributionsNotFoundError | CommonError;
export type RemoveGlobalBondTermsError = AssetNotFoundError | BondTermsNotFoundError | CommonError;
export type RemoveGlobalDistributionsError = AssetNotFoundError | DistributionsNotFoundError | CommonError;
export type RemoveHoldingSettingsError = HoldingSettingsNotFoundError | SubjectNotFoundError | CommonError;
export type RemovePriceJobAssetError = PriceJobAssetNotFoundError | PriceJobHasNoMappingError | PriceJobNotFoundError | CommonError;
export type RenameFolderError = ValidationFailedError | FolderNameTakenError | FolderNotFoundError | CommonError;
export type ReopenHoldingPaymentError = ValidationFailedError | EntryAccountRetiredError | EntryAssetNotEnabledError | EntryAssetNotSupportedError | EntrySubjectRetiredError | HoldingPartNotReopenableError | HoldingSettingsNotFoundError | SubjectNotFoundError | CommonError;
export type RetireAccountError = AccountNotFoundError | SystemAccountReadOnlyError | CommonError;
export type RetireSubjectError = SubjectNotFoundError | CommonError;
export type RevokeAccessTokenError = AccessTokenNotFoundError | CommonError;
export type RotateSourceSecretError = SourceNotFoundError | CommonError;
export type SetBondTermsError = ValidationFailedError | AssetNotFoundError | BondAssetInvalidError | BondFaceAssetInvalidError | BondTermsAmountsInvalidError | CommonError;
export type SetDepositTermsError = ValidationFailedError | DepositAccountInvalidError | DepositRecordedPeriodsMovedError | DepositReferenceInvalidError | SubjectNotFoundError | CommonError;
export type SetDistributionsError = ValidationFailedError | AssetNotFoundError | DistributionPaymentAssetInvalidError | DistributionsAmountsInvalidError | DistributionsAssetInvalidError | CommonError;
export type SetGlobalBondTermsError = ValidationFailedError | AssetNotFoundError | BondAssetInvalidError | BondFaceAssetInvalidError | BondTermsAmountsInvalidError | CommonError;
export type SetGlobalDistributionsError = ValidationFailedError | AssetNotFoundError | DistributionPaymentAssetInvalidError | DistributionsAmountsInvalidError | DistributionsAssetInvalidError | CommonError;
export type SetHoldingSettingsError = ValidationFailedError | HoldingReferenceInvalidError | HoldingSubjectInvalidError | SubjectNotFoundError | CommonError;
export type SetUserPasswordError = ValidationFailedError | OwnPasswordResetError | UserNotFoundError | CommonError;
export type SetUserRoleError = LastAdminError | UserNotFoundError | CommonError;
export type SignInError = InvalidCredentialsError | CommonError;
export type SignOutError = CommonError;
export type SkipHoldingPaymentError = ValidationFailedError | HoldingNotHeldError | HoldingPartClosedError | HoldingPaymentNotDueError | HoldingPaymentNotFoundError | HoldingSettingsNotFoundError | SubjectNotFoundError | CommonError;
export type StartPriceRunError = ValidationFailedError | PriceJobNotFoundError | PriceJobRangeUnsupportedError | PriceJobRunningError | CommonError;
export type UndoUnsortedMergeError = ValidationFailedError | EntryVersionConflictError | UnsortedMergeNotFoundError | CommonError;
export type UpdateAccountError = ValidationFailedError | IconNotFoundError | AccountFolderNotFoundError | AccountNameTakenError | AccountNotFoundError | SupportedAssetNotFoundError | SystemAccountReadOnlyError | CommonError;
export type UpdateAssetError = ValidationFailedError | IconNotFoundError | AssetNotFoundError | AssetTypeLockedError | GlobalAssetReadOnlyError | CommonError;
export type UpdateDashboardError = ValidationFailedError | DashboardCardNotStoredError | DashboardNotFoundError | DashboardVersionConflictError | CommonError;
export type UpdateEntryError = ValidationFailedError | EntryAccountNotFoundError | EntryAccountRetiredError | EntryAssetNotEnabledError | EntryAssetNotSupportedError | EntryNotFoundError | EntrySubjectNotFoundError | EntrySubjectRetiredError | EntryUnbalancedError | EntryVersionConflictError | CommonError;
export type UpdateGlobalAssetError = ValidationFailedError | IconNotFoundError | AssetIdentifierTakenError | AssetNotFoundError | AssetTypeLockedError | CommonError;
export type UpdateLookupError = ValidationFailedError | LookupAccountNotFoundError | LookupAssetNotEnabledError | LookupNameTakenError | LookupNotFoundError | CommonError;
export type UpdateMapperError = ValidationFailedError | MapperAccountNotFoundError | MapperAccountWrongTypeError | MapperAssetNotEnabledError | MapperFieldInUseError | MapperLookupNotFoundError | MapperLookupWrongTargetError | MapperNameTakenError | MapperNotFoundError | CommonError;
export type UpdateMarketPriceError = ValidationFailedError | PriceAssetNotGlobalError | PriceNotFoundError | PriceTakenError | CommonError;
export type UpdatePriceError = ValidationFailedError | PriceAssetNotEnabledError | PriceNotFoundError | PriceTakenError | CommonError;
export type UpdateProfileError = ValidationFailedError | UsernameTakenError | CommonError;
export type UpdateSimpleEntryError = ValidationFailedError | EntryAccountNotFoundError | EntryAccountRetiredError | EntryAssetNotEnabledError | EntryAssetNotSupportedError | EntryFormAccountMismatchError | EntryNotFoundError | EntrySubjectNotFoundError | EntrySubjectRetiredError | EntryUnbalancedError | EntryVersionConflictError | CommonError;
export type UpdateSourceError = ValidationFailedError | SourceDedupFieldInvalidError | SourceMapperNotFoundError | SourceNameTakenError | SourceNotFoundError | CommonError;
export type UpdateSubjectError = ValidationFailedError | IconNotFoundError | SubjectLinkLockedError | SubjectLinkNotFoundError | SubjectNameTakenError | SubjectNotFoundError | CommonError;
export type UpdateWalletError = ValidationFailedError | DisplayAssetNotEnabledError | NotWalletOwnerError | CommonError;
export type UpdateWalletAssetError = ValidationFailedError | IconNotFoundError | WalletAssetFolderNotFoundError | WalletAssetNotFoundError | CommonError;
export type UploadGlobalIconError = ValidationFailedError | IconLimitReachedError | CommonError;
export type UploadIconError = ValidationFailedError | IconLimitReachedError | CommonError;

/** Every error code the server can return. */
export type ErrorCode =
  | 'AccessTokenAdminRequired'
  | 'AccessTokenLimitReached'
  | 'AccessTokenNotFound'
  | 'AccessTokenWalletNotFound'
  | 'AccountFolderNotFound'
  | 'AccountLimitReached'
  | 'AccountNameTaken'
  | 'AccountNotFound'
  | 'AdminRequired'
  | 'AlreadyWalletMember'
  | 'AssetIdentifierTaken'
  | 'AssetNotFound'
  | 'AssetTypeLocked'
  | 'BondAssetInvalid'
  | 'BondFaceAssetInvalid'
  | 'BondTermsAmountsInvalid'
  | 'BondTermsNotFound'
  | 'DashboardCardNotStored'
  | 'DashboardLimitReached'
  | 'DashboardNotFound'
  | 'DashboardVersionConflict'
  | 'DeliveryNotFound'
  | 'DepositAccountInvalid'
  | 'DepositAccrualAmountsInvalid'
  | 'DepositAccrualNotDue'
  | 'DepositAccrualRecorded'
  | 'DepositPeriodNotFound'
  | 'DepositRateMissing'
  | 'DepositRecordedPeriodsMoved'
  | 'DepositReferenceInvalid'
  | 'DepositTermsNotFound'
  | 'DisplayAssetCannotBeDisabled'
  | 'DisplayAssetNotEnabled'
  | 'DistributionPaymentAssetInvalid'
  | 'DistributionsAmountsInvalid'
  | 'DistributionsAssetInvalid'
  | 'DistributionsNotFound'
  | 'EntryAccountNotFound'
  | 'EntryAccountRetired'
  | 'EntryAssetNotEnabled'
  | 'EntryAssetNotSupported'
  | 'EntryFormAccountMismatch'
  | 'EntryNotFound'
  | 'EntrySubjectNotFound'
  | 'EntrySubjectRetired'
  | 'EntryUnbalanced'
  | 'EntryVersionConflict'
  | 'FolderCycle'
  | 'FolderLimitReached'
  | 'FolderNameTaken'
  | 'FolderNotEmpty'
  | 'FolderNotFound'
  | 'FolderTooDeep'
  | 'GlobalAssetReadOnly'
  | 'HoldingEntryLinked'
  | 'HoldingLinkEntryInvalid'
  | 'HoldingNotHeld'
  | 'HoldingPartClosed'
  | 'HoldingPartNotReopenable'
  | 'HoldingPaymentAmountsInvalid'
  | 'HoldingPaymentNotDue'
  | 'HoldingPaymentNotFound'
  | 'HoldingPayoutMissing'
  | 'HoldingReferenceInvalid'
  | 'HoldingReinvestInvalid'
  | 'HoldingSettingsNotFound'
  | 'HoldingSubjectInvalid'
  | 'IconLimitReached'
  | 'IconNotFound'
  | 'InvalidCredentials'
  | 'InvalidRequest'
  | 'InvalidToken'
  | 'InviteExpired'
  | 'InviteNotFound'
  | 'ItemsNotFound'
  | 'ItemsNotPending'
  | 'LastAdmin'
  | 'LookupAccountNotFound'
  | 'LookupAssetNotEnabled'
  | 'LookupInUse'
  | 'LookupLimitReached'
  | 'LookupNameTaken'
  | 'LookupNotFound'
  | 'MapperAccountNotFound'
  | 'MapperAccountWrongType'
  | 'MapperAssetNotEnabled'
  | 'MapperFieldInUse'
  | 'MapperInUse'
  | 'MapperLimitReached'
  | 'MapperLookupNotFound'
  | 'MapperLookupWrongTarget'
  | 'MapperNameTaken'
  | 'MapperNotFound'
  | 'MapperSampleUnreadable'
  | 'NoToken'
  | 'NotWalletMember'
  | 'NotWalletOwner'
  | 'OwnPasswordReset'
  | 'ParentFolderNotFound'
  | 'PriceAssetNotEnabled'
  | 'PriceAssetNotGlobal'
  | 'PriceJobAssetInvalid'
  | 'PriceJobAssetNotFound'
  | 'PriceJobAssetTaken'
  | 'PriceJobHasNoMapping'
  | 'PriceJobNotFound'
  | 'PriceJobRangeUnsupported'
  | 'PriceJobRunning'
  | 'PriceNotFound'
  | 'PriceRunNotFound'
  | 'PriceTaken'
  | 'RegistrationClosed'
  | 'RouteNotFound'
  | 'SeriesTooLong'
  | 'SourceDedupFieldInvalid'
  | 'SourceHasEntries'
  | 'SourceLimitReached'
  | 'SourceMapperNotFound'
  | 'SourceNameTaken'
  | 'SourceNotFound'
  | 'SubjectFolderNotFound'
  | 'SubjectLimitReached'
  | 'SubjectLinkLocked'
  | 'SubjectLinkNotFound'
  | 'SubjectNameTaken'
  | 'SubjectNotFound'
  | 'SupportedAssetNotFound'
  | 'SystemAccountReadOnly'
  | 'TokenExpired'
  | 'TokenRevoked'
  | 'UnsortedMergeNotFound'
  | 'UnsortedPairInvalid'
  | 'UserNotFound'
  | 'UsernameTaken'
  | 'ValidationFailed'
  | 'ValuationAssetRequired'
  | 'WalletAssetFolderNotFound'
  | 'WalletAssetLimitReached'
  | 'WalletAssetNotFound'
  | 'WalletContextRequired'
  | 'WalletNotFound'
  | 'InternalError';
