import { ComponentFixture, TestBed } from '@angular/core/testing';

import { SetupScreen } from './setup-screen';

describe('SetupScreen', () => {
  let component: SetupScreen;
  let fixture: ComponentFixture<SetupScreen>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [SetupScreen]
    })
    .compileComponents();

    fixture = TestBed.createComponent(SetupScreen);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
