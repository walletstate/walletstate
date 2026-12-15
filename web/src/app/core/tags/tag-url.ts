import { Injectable } from '@angular/core';
import { DefaultUrlSerializer, type UrlTree } from '@angular/router';

/** Writes `?tag=key=value` as it reads (the default writes `key%3Dvalue`), every repeated `tag`; both forms are read the same. */
@Injectable()
export class TagUrlSerializer extends DefaultUrlSerializer {
  override serialize(tree: UrlTree): string {
    return super
      .serialize(tree)
      .replace(/([?&]tag=)([^&#]*)/g, (_, head: string, value: string) => {
        return head + value.replace(/%3D/gi, '=');
      });
  }
}
