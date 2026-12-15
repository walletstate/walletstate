import { Component } from '@angular/core';

/** The mark is `design/brand/mark.svg`, inline so that it takes its colour from the theme. */
@Component({
  selector: 'ws-brand',
  template: `
    <span class="brand-mark">
      <svg width="18" height="18" viewBox="0 0 18 18" fill="currentColor" aria-hidden="true">
        <path
          opacity=".55"
          d="M1 5.6Q1 4.6 1.8 5.48L4.2 8.12Q5 9 5.8 8.12L8.2 5.48Q9 4.6 9.8 5.48L12.2 8.12Q13 9 13.8 7.48L16.2 2.92Q17 1.4 17 2.4L17 7.6Q17 8.6 16.2 10.12L13.8 14.68Q13 16.2 12.2 15.32L9.8 12.68Q9 11.8 8.2 12.68L5.8 15.32Q5 16.2 4.2 15.32L1.8 12.68Q1 11.8 1 10.8Z"
        />
        <path
          d="M1 5.6Q1 4.6 1.8 5.48L4.2 8.12Q4.6 8.56 5 8.56L5 15.76Q4.6 15.76 4.2 15.32L1.8 12.68Q1 11.8 1 10.8ZM9 5.04Q9.4 5.04 9.8 5.48L12.2 8.12Q12.6 8.56 13 8.4L13 15.6Q12.6 15.76 12.2 15.32L9.8 12.68Q9.4 12.24 9 12.24Z"
        />
      </svg>
    </span>
    <span class="brand-name"
      >{{ name[0] }}<b>{{ name[1] }}</b></span
    >
  `,
  host: { class: 'brand' },
})
export class Brand {
  protected readonly name = ['Wallet', 'State'] as const;
}
