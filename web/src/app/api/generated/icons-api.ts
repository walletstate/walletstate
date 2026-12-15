// Generated from the server's endpoint declarations by WebClientGen. Do not edit.
import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';

import type { ApiCall } from './client';
import type { EditIconError, ListIconsError, UploadIconError } from './errors';
import type { IconEditBody, IconUploadBody, IconView } from './model';

@Injectable({ providedIn: 'root' })
export class IconsApi {
  private readonly http = inject(HttpClient);

  editIcon(iconId: string, body: IconEditBody): ApiCall<IconView, EditIconError> {
    return this.http.request<IconView>('PUT', `/api/icons/${encodeURIComponent(iconId)}`, { body });
  }

  /** The URL of getIconContent's response body. */
  iconContentUrl(iconId: string): string {
    return `/api/icons/${encodeURIComponent(iconId)}`;
  }

  listIcons(): ApiCall<readonly IconView[], ListIconsError> {
    return this.http.request<readonly IconView[]>('GET', `/api/icons`);
  }

  uploadIcon(body: IconUploadBody): ApiCall<IconView, UploadIconError> {
    return this.http.request<IconView>('POST', `/api/icons`, { body });
  }
}
