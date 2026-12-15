package online.walletstate.imports.domain

import online.walletstate.common.errors.*
import online.walletstate.wallets.api.{AccountId, AccountType, AssetId}

sealed trait ImportError extends AppError

final case class LookupNotFound(lookup: LookupId) extends ImportError, NotFound {
  def message: String = s"Lookup ${lookup.toLong} not found"
}

final case class LookupNameTaken(name: LookupName) extends ImportError, Conflict {
  def message: String = s"A lookup named ${name.value} already exists"
}

final case class LookupLimitReached(limit: Int) extends ImportError, Conflict {
  def message: String = s"A wallet has at most $limit lookups"
}

final case class LookupAccountNotFound(account: AccountId) extends ImportError, NotFound {
  def message: String = s"Account ${account.toLong} not found, retired or a system account"
}

final case class LookupAssetNotEnabled(asset: AssetId) extends ImportError, Conflict {
  def message: String = s"Asset ${asset.toLong} is not enabled in this wallet"
}

final case class LookupInUse(lookup: LookupId, mappers: List[MapperId]) extends ImportError, Conflict {
  def message: String = s"Lookup ${lookup.toLong} is used by ${mappers.size} mapper(s)"
}

final case class MapperNotFound(mapper: MapperId) extends ImportError, NotFound {
  def message: String = s"Mapper ${mapper.toLong} not found"
}

final case class MapperNameTaken(name: MapperName) extends ImportError, Conflict {
  def message: String = s"A mapper named ${name.value} already exists"
}

final case class MapperLimitReached(limit: Int) extends ImportError, Conflict {
  def message: String = s"A wallet has at most $limit mappers"
}

final case class MapperLookupNotFound(lookup: LookupId) extends ImportError, NotFound {
  def message: String = s"Lookup ${lookup.toLong} not found"
}

final case class MapperLookupWrongTarget(lookup: LookupId, expected: LookupTarget) extends ImportError, Invalid {
  def message: String = s"Lookup ${lookup.toLong} must have the target $expected"
}

final case class MapperAccountNotFound(account: AccountId) extends ImportError, NotFound {
  def message: String = s"Account ${account.toLong} not found, retired or a system account"
}

final case class MapperAccountWrongType(account: AccountId, expected: AccountType) extends ImportError, Invalid {
  def message: String = s"Account ${account.toLong} must be of the type $expected"
}

final case class MapperAssetNotEnabled(asset: AssetId) extends ImportError, Conflict {
  def message: String = s"Asset ${asset.toLong} is not enabled in this wallet"
}

final case class MapperSampleUnreadable(reason: String) extends ImportError, Invalid {
  def message: String = s"The sample cannot be read: $reason"
}

final case class SourceNotFound(source: SourceId) extends ImportError, NotFound {
  def message: String = s"Source ${source.toLong} not found"
}

final case class SourceNameTaken(name: SourceName) extends ImportError, Conflict {
  def message: String = s"A source named ${name.value} already exists"
}

final case class SourceLimitReached(limit: Int) extends ImportError, Conflict {
  def message: String = s"A wallet has at most $limit sources"
}

final case class SourceMapperNotFound(mapper: MapperId) extends ImportError, NotFound {
  def message: String = s"Mapper ${mapper.toLong} not found"
}

final case class SourceHasEntries(source: SourceId) extends ImportError, Conflict {
  def message: String = s"Source ${source.toLong} has committing or committed items; deactivate it instead"
}

final case class SourceDedupFieldInvalid(field: FieldName) extends ImportError, Invalid {
  def message: String = s"The mapper has no usable field ${field.value} for a dedup key"
}

final case class DeliveryNotFound(delivery: DeliveryId) extends ImportError, NotFound {
  def message: String = s"Delivery ${delivery.toLong} not found"
}

final case class ItemsNotFound(items: List[ItemId]) extends ImportError, NotFound {
  def message: String = s"${items.size} item(s) not found in this source"
}

final case class ItemsNotPending(items: List[ItemId]) extends ImportError, Conflict {
  def message: String = s"${items.size} item(s) are not pending"
}

final case class MapperInUse(mapper: MapperId, sources: List[SourceId]) extends ImportError, Conflict {
  def message: String = s"Mapper ${mapper.toLong} is used by ${sources.size} source(s)"
}

final case class MapperFieldInUse(field: FieldName, sources: List[SourceId]) extends ImportError, Conflict {
  def message: String = s"Field ${field.value} builds the dedup key of ${sources.size} source(s)"
}
