import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ContextReview } from './context-review';

describe('ContextReview', () => {
  let component: ContextReview;
  let fixture: ComponentFixture<ContextReview>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ContextReview]
    })
    .compileComponents();

    fixture = TestBed.createComponent(ContextReview);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
