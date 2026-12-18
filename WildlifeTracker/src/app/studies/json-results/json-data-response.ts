import { IndividualJsonDTO } from "./individual-json-dto";
import { StudyJsonDTO } from "./study-json-dto";
import { TagJsonDTO } from "./tag-json-dto";

export type JsonResponseData = StudyJsonDTO | IndividualJsonDTO | TagJsonDTO;
