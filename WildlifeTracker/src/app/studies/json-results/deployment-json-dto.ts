/**
 * A deployment (a tag on an animal) as the API sends it. Movebank leaves most fields empty, so read them through `mergeAnimals`.
 * `individual_id` ties it to an animal. Movebank leaves it out of the default columns, so the API asks for it by name.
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
