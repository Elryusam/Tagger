import { ComponentFixture, TestBed } from '@angular/core/testing';

import { TaggingWorkspace } from './tagging-workspace';

describe('TaggingWorkspace', () => {
  let component: TaggingWorkspace;
  let fixture: ComponentFixture<TaggingWorkspace>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [TaggingWorkspace]
    })
    .compileComponents();

    fixture = TestBed.createComponent(TaggingWorkspace);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
