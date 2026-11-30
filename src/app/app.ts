import {
  Component,
  OnInit,
  Inject,
  OnDestroy,
  computed,
  ChangeDetectionStrategy,
  inject,
  signal,
} from '@angular/core';
import { Thesaurus, ThesaurusEntry } from '@myrmidon/cadmus-core';
import { Router, RouterModule } from '@angular/router';
import { take } from 'rxjs/operators';
import { Subscription } from 'rxjs';

// material
import { MatButtonModule } from '@angular/material/button';
import { MatDivider } from '@angular/material/divider';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatToolbarModule } from '@angular/material/toolbar';
import { MatTooltipModule } from '@angular/material/tooltip';

// myrmidon
import { EnvService, RamStorageService } from '@myrmidon/ngx-tools';
import { AuthJwtService, GravatarPipe, User } from '@myrmidon/auth-jwt-login';
import { ThemeToggleComponent } from '@myrmidon/ngx-mat-tools';

// bricks
import {
  CIT_SCHEME_SERVICE_SETTINGS_KEY,
  CitSchemeSettings,
} from '@myrmidon/cadmus-refs-citation';
import {
  LOOKUP_CONFIGS_KEY,
  RefLookupConfig,
} from '@myrmidon/cadmus-refs-lookup';
import { ViafRefLookupService } from '@myrmidon/cadmus-refs-viaf-lookup';
import { ZoteroRefLookupService } from '@myrmidon/cadmus-refs-zotero-lookup';
import { MolRefLookupService } from '@myrmidon/cadmus-refs-mol-lookup';
import {
  BiblissimaCandidate,
  BiblissimaRefLookupService,
} from '@myrmidon/cadmus-refs-biblissima-lookup';
import {
  LOOKUP_TAXOSTORE_CONFIGS_KEY,
  TaxoStoreLookupConfig,
} from '@myrmidon/cadmus-refs-asserted-ids';
import {
  ICONCLASS_BUILDER_DIALOG_CONFIG,
  IconclassBuilderDialogComponent,
  IconclassNotation,
  IconclassRefLookupService,
} from '@myrmidon/cadmus-refs-iconclass-lookup';
import {
  PLEIADES_LOOKUP_OPTIONS_DIALOG_CONFIG,
  PLEIADES_QUERY_DIALOG_CONFIG,
  PleiadesLookupOptionsComponent,
  PleiadesQueryDialogComponent,
  PleiadesRefLookupService,
  PleiadesSearchResult,
} from '@myrmidon/cadmus-refs-pleiades-lookup';

// cadmus
import { AppRepository } from '@myrmidon/cadmus-state';

import { DC_SCHEME } from './cit-schemes';

@Component({
  selector: 'app-root',
  imports: [
    RouterModule,
    MatButtonModule,
    MatDivider,
    MatIconModule,
    MatMenuModule,
    MatToolbarModule,
    MatTooltipModule,
    GravatarPipe,
    ThemeToggleComponent,
  ],
  templateUrl: './app.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './app.scss',
})
export class App implements OnInit, OnDestroy {
  private readonly _subs: Subscription[] = [];

  // signals, so that changes made while the view is being checked (e.g. on
  // login) schedule a new check rather than raising NG0100 (zoneless app)
  public readonly user = signal<User | undefined>(undefined);
  public readonly logged = signal<boolean>(false);
  public readonly itemBrowsers = signal<ThesaurusEntry[] | undefined>(
    undefined,
  );
  public readonly version = signal<string>('');

  readonly branding = computed(() => {
    switch (this._env.get('branding')) {
      case 'staging':
        return {
          bg: 'var(--mat-sys-tertiary)',
          text: 'var(--mat-sys-on-tertiary)',
        };
      case 'dev':
        return {
          bg: 'var(--mat-sys-error)',
          text: 'var(--mat-sys-on-error)',
        };
      default: // Production
        return {
          bg: 'var(--mat-sys-primary)',
          text: 'var(--mat-sys-on-primary)',
        };
    }
  });

  constructor(
    @Inject('itemBrowserKeys')
    private _itemBrowserKeys: { [key: string]: string },
    private _authService: AuthJwtService,
    private _appRepository: AppRepository,
    private _router: Router,
    private _env: EnvService,
  ) {
    this.version.set(this._env.get('version') || '');

    const storage = inject(RamStorageService);

    // configure citation schemes
    this.configureCitationService(storage);

    // configure external lookup for asserted composite IDs
    const mol = inject(MolRefLookupService);
    storage.store(LOOKUP_CONFIGS_KEY, [
      // Zotero
      {
        name: 'Zotero',
        iconUrl: '/img/zotero128.png',
        description: 'Zotero bibliography',
        label: 'ID',
        service: inject(ZoteroRefLookupService),
        itemIdGetter: (item: any) =>
          item ? `${item.library?.id}/${item.key}` : '',
        itemLabelGetter: (item: any) => {
          if (!item) {
            return '';
          }
          const sb: string[] = [];
          if (item.data?.creators && Array.isArray(item.data.creators)) {
            const creators = item.data.creators;
            for (let i = 0; i < creators.length; i++) {
              const c = creators[i];
              if (i > 0) {
                sb.push('; ');
              }
              if (c.lastName) {
                sb.push(c.lastName);
              }
              if (c.firstName) {
                sb.push(' ' + c.firstName.charAt(0) + '.');
              }
            }
          }
          sb.push(': ');
          if (item.title) {
            sb.push(item.title);
          } else if (item.data?.title) {
            sb.push(item.data?.title);
          }
          return sb.join('');
        },
      },
      // Biblissima+
      {
        name: 'Biblissima+',
        iconUrl: '/img/biblissima128.png',
        description: 'Biblissima+ knowledge base',
        label: 'entity',
        service: inject(BiblissimaRefLookupService),
        itemIdGetter: (item: BiblissimaCandidate) => item?.id,
        itemLabelGetter: (item: BiblissimaCandidate) => item?.name,
      },
      // Iconclass
      {
        name: 'Iconclass',
        iconUrl: '/img/iconclass128.png',
        description: 'Iconclass classification system',
        label: 'ID',
        service: inject(IconclassRefLookupService),
        itemIdGetter: (item: IconclassNotation) => item?.n,
        itemLabelGetter: (item: IconclassNotation) => item?.txt?.en || item?.n,
        linkTemplate: 'https://iconclass.org/{n}',
        // the More button opens the Iconclass builder
        moreDialog: IconclassBuilderDialogComponent,
        moreDialogConfig: ICONCLASS_BUILDER_DIALOG_CONFIG,
      },
      // Pleiades
      {
        name: 'Pleiades',
        iconUrl: '/img/pleiades128.png',
        description: 'Pleiades gazetteer of ancient places',
        label: 'ID',
        service: inject(PleiadesRefLookupService),
        itemIdGetter: (item: PleiadesSearchResult) => item?.id,
        itemLabelGetter: (item: PleiadesSearchResult) => item?.name,
        // the settings button opens the lookup filters (no place is picked)
        optDialog: PleiadesLookupOptionsComponent,
        optDialogConfig: PLEIADES_LOOKUP_OPTIONS_DIALOG_CONFIG,
        // the More button opens the full Pleiades search to pick a place
        moreDialog: PleiadesQueryDialogComponent,
        moreDialogConfig: PLEIADES_QUERY_DIALOG_CONFIG,
      },
      // VIAF
      {
        name: 'VIAF',
        iconUrl: '/img/viaf128.png',
        description: 'Virtual International Authority File',
        label: 'ID',
        service: inject(ViafRefLookupService),
        itemIdGetter: (item: any) => item?.viafid,
        itemLabelGetter: (item: any) => item?.term,
      },
      // MOL
      {
        name: 'MOL',
        iconUrl: '/img/mol128.png',
        description: 'Manus Online Authority File',
        label: 'ID',
        service: mol,
        itemIdGetter: (item: any) => item?.id,
        itemLabelGetter: (item: any) => mol.getName(item),
      },
    ] as RefLookupConfig[]);

    // configure TaxoStore
    this.configureTaxoLookup(storage);
  }

  private configureCitationService(storage: RamStorageService): void {
    // store settings via service
    storage.store(CIT_SCHEME_SERVICE_SETTINGS_KEY, {
      formats: {},
      schemes: {
        dc: DC_SCHEME,
      },
    } as CitSchemeSettings);
  }

  private configureTaxoLookup(storage: RamStorageService): void {
    storage.store(LOOKUP_TAXOSTORE_CONFIGS_KEY, [
      {
        treeId: 'descriptors',
        treeName: 'descriptors',
        canEdit: true,
        canAdd: true,
        canDelete: false,
      },
      {
        treeId: 'subjects',
        treeName: 'subjects',
        canEdit: true,
        canAdd: true,
        canDelete: false,
      },
      {
        treeId: 'toponyms',
        treeName: 'toponyms',
        canEdit: false,
        canAdd: false,
        canDelete: false,
      },
      {
        treeId: 'topics',
        treeName: 'topics',
        canEdit: true,
        canAdd: true,
        canDelete: false,
      },
      {
        treeId: 'people',
        treeName: 'people',
        canEdit: true,
        canAdd: true,
        canDelete: false,
      },
    ] as TaxoStoreLookupConfig[]);
  }

  public ngOnInit(): void {
    this.user.set(this._authService.currentUserValue || undefined);
    this.logged.set(this._authService.isAuthenticated(true));

    // when the user logs in or out, reload the app data
    this._subs.push(
      this._authService.currentUser$.subscribe((user: User | null) => {
        this.logged.set(this._authService.isAuthenticated(true));
        this.user.set(user || undefined);
        if (user) {
          console.log('User logged in: ', user);
          this._appRepository.load();
        } else {
          console.log('User logged out');
        }
      }),
    );

    // when the thesaurus is loaded, get the item browsers
    this._subs.push(
      this._appRepository.itemBrowserThesaurus$.subscribe(
        (thesaurus: Thesaurus | undefined) => {
          this.itemBrowsers.set(thesaurus ? thesaurus.entries : undefined);
        },
      ),
    );
  }

  public ngOnDestroy(): void {
    this._subs.forEach((s) => s.unsubscribe());
  }

  public getItemBrowserRoute(id: string): string {
    return this._itemBrowserKeys[id] || id;
  }

  public logout(): void {
    if (!this.logged()) {
      return;
    }
    this._authService
      .logout()
      .pipe(take(1))
      .subscribe((_) => {
        this._router.navigate(['/home']);
      });
  }
}
