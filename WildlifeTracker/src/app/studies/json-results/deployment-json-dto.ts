/**
 * A deployment (a tag on an animal) as the API sends it. Movebank leaves most fields empty, so read them through `mergeAnimals`.
 * Movebank's deployment table has no `individual_id` (only the dummy API sends one), so real data joins on an exact `local_identifier` match.
 */
export interface DeploymentJsonDTO {
    type: "deployment";
    id: bigint;
    individual_id?: unknown;
    local_identifier?: unknown;
    animal_life_stage?: unknown;
    animal_reproductive_condition?: unknown;
    animal_mass?: unknown;
    deploy_on_latitude?: unknown;
    deploy_on_longitude?: unknown;
    deploy_on_timestamp?: unknown;
}
