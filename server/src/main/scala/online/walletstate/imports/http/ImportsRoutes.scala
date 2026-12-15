package online.walletstate.imports.http

import online.walletstate.common.context.WalletContext
import online.walletstate.common.http.WalletStateRoutes
import online.walletstate.imports.domain.*
import online.walletstate.imports.service.{IngestService, LookupsService, MappersService, SourcesService}
import zio.*
import zio.http.*

final case class ImportsRoutes(lookups: LookupsService, mappers: MappersService, sources: SourcesService, ingest: IngestService)
    extends WalletStateRoutes,
      ImportsEndpoints {

  // A bank is told nothing but 200: not whether the secret exists, and not what became of the payload.
  override val publicRoutes: Routes[Any, Response] = Routes(
    receiveHook.implement((secret, body) => ingest.receive(secret, body)),
    checkHook.implement(_ => ZIO.unit)
  )

  override val walletRoutes: Routes[WalletContext, Response] = Routes(
    listLookups.implement(_ => lookups.list.map(_.map(LookupView.of))),
    createLookup.implement { body =>
      for {
        data   <- ImportsValidation.createLookup.validate(body)
        lookup <- lookups.create(data)
      } yield LookupView.of(lookup)
    },
    getLookup.implement(id => lookups.get(id).map(LookupView.of)),
    updateLookup.implement { (id, body) =>
      for {
        edit   <- ImportsValidation.updateLookup.validate(body)
        lookup <- lookups.update(id, edit)
      } yield LookupView.of(lookup)
    },
    deleteLookup.implement(id => lookups.delete(id)),
    listMappers.implement(_ => mappers.list.map(_.map(MapperView.of))),
    createMapper.implement { body =>
      for {
        data   <- ImportsValidation.mapper.validate(body)
        mapper <- mappers.create(data)
      } yield MapperView.of(mapper)
    },
    getMapper.implement(id => mappers.get(id).map(MapperView.of)),
    updateMapper.implement { (id, body) =>
      for {
        data   <- ImportsValidation.mapper.validate(body)
        mapper <- mappers.update(id, data)
      } yield MapperView.of(mapper)
    },
    deleteMapper.implement(id => mappers.delete(id)),
    previewMapper.implement { body =>
      for {
        request <- ImportsValidation.preview.validate(body)
        result  <- mappers.preview(request.mapper, request.sample)
      } yield result
    },
    listSources.implement(_ => sources.list.map(_.map(SourceView.of))),
    createSource.implement { body =>
      for {
        data   <- IngestValidation.newSource.validate(body)
        source <- sources.create(data)
      } yield SourceView.of(source)
    },
    getSource.implement(id => sources.get(id).map(SourceView.of)),
    updateSource.implement { (id, body) =>
      for {
        data   <- IngestValidation.source.validate(body)
        source <- sources.update(id, data)
      } yield SourceView.of(source)
    },
    deleteSource.implement(id => sources.delete(id)),
    rotateSourceSecret.implement(id => sources.rotateSecret(id).map(SourceView.of)),
    listSourceItems.implement { (id, query) =>
      for {
        filter <- IngestValidation.items.validate(query)
        page   <- ingest.items(id, filter.statuses, filter.page)
      } yield page.map(ItemView.of)
    },
    listSourceDeliveries.implement { (id, query) =>
      for {
        filter <- IngestValidation.deliveries.validate(query)
        page   <- ingest.deliveries(id, filter.page)
      } yield page
    },
    commitItems.implement { (id, body) =>
      for {
        named <- IngestValidation.named.validate(body)
        items <- ingest.commit(id, named)
      } yield items.map(ItemView.of)
    },
    discardItems.implement { (id, body) =>
      for {
        named <- IngestValidation.named.validate(body)
        items <- ingest.discard(id, named)
      } yield items.map(ItemView.of)
    },
    remapSource.implement(id => ingest.remap(id).map(RemapView(_))),
    getDeliveryPayload.implement(id => ingest.payload(id).map(PayloadView(_)))
  )
}
