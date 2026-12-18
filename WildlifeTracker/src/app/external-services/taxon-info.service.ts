import { Injectable, inject } from '@angular/core';
import { Observable, catchError, forkJoin, map, of, shareReplay } from 'rxjs';
import { ENAAPIService } from './ENA-API/ena-api.service';
import { WikipediaSearchService } from './wikipedia/wikipedia-search.service';

export interface WikiLink {
  title: string;
  link: string;
}

/** A study's `taxonIds` field is a comma separated list of scientific names. */
function splitTaxa(taxonIds: string): string[] {
  return taxonIds.split(',').map(taxon => taxon.trim()).filter(taxon => taxon.length > 0);
}

/**
 * Looks up common names (ENA) and encyclopedia links (Wikipedia) for scientific names.
 * Results are cached per taxon, so reopening a study or opening one with the same species costs no request.
 */
@Injectable({ providedIn: 'root' })
export class TaxonInfoService {
  private readonly ena = inject(ENAAPIService);
  private readonly wikipedia = inject(WikipediaSearchService);

  private readonly commonNames = new Map<string, Observable<string | null>>();
  private readonly links = new Map<string, Observable<WikiLink[]>>();

  /** "Panthera leo, Canis lupus" becomes "Panthera leo (lion), Canis lupus (wolf)". Unknown names stay as they are. */
  labelTaxa(taxonIds: string): Observable<string> {
    const taxa = splitTaxa(taxonIds);
    if (taxa.length === 0) return of('');

    return forkJoin(taxa.map(taxon => this.commonName(taxon))).pipe(
      map(names => taxa.map((taxon, i) => (names[i] ? `${taxon} (${names[i]})` : taxon)).join(', ')),
    );
  }

  wikipediaLinks(taxonIds: string): Observable<WikiLink[]> {
    const taxa = splitTaxa(taxonIds);
    if (taxa.length === 0) return of([]);

    return forkJoin(taxa.map(taxon => this.linksFor(taxon))).pipe(map(perTaxon => perTaxon.flat()));
  }

  private commonName(taxon: string): Observable<string | null> {
    let lookup = this.commonNames.get(taxon);
    if (!lookup) {
      lookup = this.ena.getCommonName(taxon).pipe(
        map(infos => infos[0]?.commonName ?? null),
        // The names are a nicety: if ENA is unreachable the scientific name is still shown.
        catchError(() => of(null)),
        shareReplay(1),
      );
      this.commonNames.set(taxon, lookup);
    }
    return lookup;
  }

  private linksFor(taxon: string): Observable<WikiLink[]> {
    let lookup = this.links.get(taxon);
    if (!lookup) {
      lookup = this.wikipedia.searchTitles(taxon).pipe(
        // OpenSearch answers [query, titles, descriptions, links].
        map(([, titles, , urls]) => titles.map((title, i) => ({ title, link: urls[i] }))),
        catchError(() => of([])),
        shareReplay(1),
      );
      this.links.set(taxon, lookup);
    }
    return lookup;
  }
}
