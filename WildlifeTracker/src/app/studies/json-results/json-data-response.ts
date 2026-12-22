import { IndividualJsonDTO } from "./individual-json-dto";
import { DeploymentJsonDTO } from "./deployment-json-dto";
import { StudyJsonDTO } from "./study-json-dto";
import { TagJsonDTO } from "./tag-json-dto";

export type JsonResponseData = StudyJsonDTO | IndividualJsonDTO | TagJsonDTO | DeploymentJsonDTO;
