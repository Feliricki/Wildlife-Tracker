import { HttpClient, HttpParams, HttpStatusCode } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError, concat, map, of, toArray } from 'rxjs';
import { environment } from '../../environments/environment';
import { StudyDTO } from './study';
import { PagedResult } from '../shared/paged-result';
import { JsonResponseData } from './json-results/json-data-response';
import { IndividualJsonDTO } from './json-results/individual-json-dto';
import { TagJsonDTO } from './json-results/tag-json-dto';
import { DeploymentJsonDTO } from './json-results/deployment-json-dto';
import { Animal, mergeAnimals } from './animal';

/** What the list of studies can be narrowed by besides the name. */
export interface StudyFilters {
  taxon?: string;
  sensor?: string;
}

export interface FacetValue {
  name: string;
  studies: number;
}

export interface StudyFacets {
  taxa: FacetValue[];
  sensors: FacetValue[];
}

/** What a study records besides where and when. */
export interface EventAttributes {
  groundSpeed: boolean;
  altitude: boolean;
}

@Injectable({
  providedIn: 'root'
})
export class StudyService {
  protected httpClient = inject(HttpClient);


  constructor() {
    return;
  }

  getStudy(studyId: number): Observable<StudyDTO> {
    const url = environment.baseUrl + "api/MoveBank/GetStudy";
    const parameters = new HttpParams().set("studyId", studyId.toString());
    return this.httpClient.get<StudyDTO>(url, { params: parameters });
  }

  /** Which optional columns the study's events have (the server keeps the answer for hours). */
  getEventAttributes(studyId: bigint): Observable<EventAttributes> {
    const url = environment.baseUrl + "api/MoveBank/GetEventAttributes";
    return this.httpClient.get<EventAttributes>(url, { params: new HttpParams().set("studyId", studyId.toString()) });
  }

  getStudies(
    pageIndex: number,
    pageSize: number,
    sortColumn: string,
    sortOrder: string,
    filterColumn?: string,
    filterQuery?: string,
    filters: StudyFilters = {},
  ): Observable<PagedResult<StudyDTO>> {
    console.log(`Searching with filterQuery ${filterQuery} and filterColumn ${filterColumn}`);
    const url = environment.baseUrl + "api/MoveBank/GetStudies";
    let parameters = new HttpParams()
      .set("pageIndex", pageIndex.toString())
      .set("pageSize", pageSize.toString())
      .set("sortColumn", sortColumn)
      .set("sortOrder", sortOrder);

    if (filterColumn && filterQuery) {
      parameters = parameters
        .set("filterColumn", filterColumn)
        .set("filterQuery", filterQuery);
    }
    if (filters.taxon) parameters = parameters.set("taxon", filters.taxon);
    if (filters.sensor) parameters = parameters.set("sensor", filters.sensor);
    return this.httpClient.get<PagedResult<StudyDTO>>(url, { params: parameters });
  }

  /** The species and sensors studies have, with the number of studies each is in; the server keeps the answer for hours. */
  getStudyFacets(): Observable<StudyFacets> {
    return this.httpClient.get<StudyFacets>(environment.baseUrl + "api/MoveBank/GetStudyFacets");
  }

  /** Every study the user may see, without paging. The GeoJSON variant below returns the same studies as points. */
  getAllStudies(): Observable<StudyDTO[]> {
    const url = environment.baseUrl + "api/MoveBank/GetAllStudies";
    return this.httpClient.get<StudyDTO[]>(url);
  }

  getAllStudiesGeoJSON<TProp>(): Observable<GeoJSON.FeatureCollection<GeoJSON.Point, TProp>> {
    const url = environment.baseUrl + "api/MoveBank/GetAllStudies";
    const params = new HttpParams()
      .set("geojsonFormat", "true");

    return this.httpClient.get<GeoJSON.FeatureCollection<GeoJSON.Point, TProp>>(url, { params: params });
  }

  /**
   * The animals of a study: its individuals and its tags. Some studies only have one of the two, and a tag's
   * name is often the animal's name, so the two lists are merged by identifier.
   *
   * The requests go one after the other, as they always have: MoveBank may not like two at once,
   * and forkJoin would send both together.
   */
  loadAnimals(studyId: bigint, sortOrder: "asc" | "desc" = "asc"): Observable<Animal[]> {
    // Deployments add life stage, condition and where the animal was tagged. They are a bonus: a study that has none, or a
    // request for them that fails, still gives the animals.
    const deployments = this.jsonRequest("deployment", studyId, sortOrder).pipe(catchError(() => of([] as JsonResponseData[])));
    return concat(
      this.jsonRequest("individual", studyId, sortOrder),
      this.jsonRequest("tag", studyId, sortOrder),
      deployments,
    ).pipe(
      toArray(),
      map(([individuals, tags, deployments]) =>
        mergeAnimals(individuals as IndividualJsonDTO[], tags as TagJsonDTO[], deployments as DeploymentJsonDTO[])),
    );
  }

  // TODO: Test this function
  jsonRequest(entityType: "study" | "tag" | "individual" | "deployment", studyId: bigint, sortOrder: "asc" | "desc" = "asc"):
    Observable<JsonResponseData[]> {

    const url = environment.baseUrl + "api/MoveBank/GetJsonData";
    const parameters = new HttpParams()
      .set("entityType", entityType)
      .set("studyId", studyId.toString())
      .set("sortOrder", sortOrder);

    // NOTE: The Extract type will pick one type from a union type by matching the type attribute to one of "study", "individual", and "tag"
    const opts = { params: parameters, observe: 'response' as const, responseType: 'json' as const };
    const response = this.httpClient.get<(Extract<JsonResponseData, { type: typeof entityType }>)[]>(url, opts);

    return response.pipe(

      map(response => {
        // Status Code 204
        if (response.status == HttpStatusCode.NoContent) {
          return [];
        }
        else if (response.status == 200) {
          return response.body as JsonResponseData[];
        }
        else {
          // TODO:The way this is being handle will result in error being caught here
          // which prevents the table state from being properly updating into the 'error' state.
          // Find a way to capture 200 response from the server and also handle actual errors.
          return [];
        }
      }),
    )
  }
}
