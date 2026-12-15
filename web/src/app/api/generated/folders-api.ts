// Generated from the server's endpoint declarations by WebClientGen. Do not edit.
import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';

import { queryParams, type ApiCall } from './client';
import type { CreateFolderError, DeleteFolderError, ListFoldersError, MoveFolderError, RenameFolderError } from './errors';
import type { CreateFolderBody, FolderId, FolderView, MoveFolderBody, RenameFolderBody } from './model';

@Injectable({ providedIn: 'root' })
export class FoldersApi {
  private readonly http = inject(HttpClient);

  createFolder(body: CreateFolderBody): ApiCall<FolderView, CreateFolderError> {
    return this.http.request<FolderView>('POST', `/api/folders`, { body });
  }

  deleteFolder(folderId: FolderId): ApiCall<void, DeleteFolderError> {
    return this.http.request<void>('DELETE', `/api/folders/${encodeURIComponent(folderId)}`);
  }

  listFolders(query: { readonly kind?: string } = {}): ApiCall<readonly FolderView[], ListFoldersError> {
    return this.http.request<readonly FolderView[]>('GET', `/api/folders`, { params: queryParams(query) });
  }

  moveFolder(folderId: FolderId, body: MoveFolderBody): ApiCall<FolderView, MoveFolderError> {
    return this.http.request<FolderView>('POST', `/api/folders/${encodeURIComponent(folderId)}/move`, { body });
  }

  renameFolder(folderId: FolderId, body: RenameFolderBody): ApiCall<FolderView, RenameFolderError> {
    return this.http.request<FolderView>('PUT', `/api/folders/${encodeURIComponent(folderId)}`, { body });
  }
}
