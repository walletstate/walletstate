import { Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';

import { ToastOutlet } from './ui/toast/toast';

@Component({
  selector: 'ws-root',
  imports: [RouterOutlet, ToastOutlet],
  template: '<router-outlet /><ws-toasts />',
  host: { style: 'display: contents' },
})
export class App {}
