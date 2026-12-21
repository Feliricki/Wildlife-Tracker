/**
 * An individual as the API sends it. Movebank is inconsistent, so apart from the identifiers every field may be
 * missing, null, or in a different form than expected (a timestamp can be epoch milliseconds or text, a count a string).
 * Read these through `mergeAnimals`, never directly.
 */
export interface IndividualJsonDTO {
    type: "individual";
    id: bigint;
    local_identifier: string;
    nick_name?: unknown;
    sex?: unknown;
    taxon_canonical_name?: unknown;
    timestamp_start?: unknown;
    timestamp_end?: unknown;
    number_of_events?: unknown;
    mortality_date?: unknown;
    mortality_type?: unknown;
}
