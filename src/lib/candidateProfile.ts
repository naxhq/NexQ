import stages from "./interviewStages.json";

export type InterviewStage = keyof typeof stages;
export const INTERVIEW_STAGES = Object.keys(stages) as InterviewStage[];

export function readInterviewStage(value: unknown): InterviewStage {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(stages, value) ? value as InterviewStage : "general";
}

export const EMPTY_CANDIDATE_PROFILE = {
  role: "",
  seniority: "",
  responseLanguage: "",
  technologies: "",
  resume: "",
  vacancy: "",
};

export type CandidateProfile = typeof EMPTY_CANDIDATE_PROFILE;
export type CandidatePreset = { id: string; name: string; profile: CandidateProfile };
export type CandidateProfiles = {
  profile: CandidateProfile;
  presets: CandidatePreset[];
  activeId: string | null;
  interviewStage?: InterviewStage;
};

export const EMPTY_CANDIDATE_PROFILES: CandidateProfiles = {
  profile: EMPTY_CANDIDATE_PROFILE,
  presets: [],
  activeId: null,
};

export function candidateProfileContext(scenario: string, { profile, interviewStage }: CandidateProfiles): string | undefined {
  if (scenario !== "interview") return;
  const fields: Array<[keyof CandidateProfile, string]> = [
    ["role", "Target role"],
    ["seniority", "Seniority"],
    ["responseLanguage", "Preferred response language"],
    ["technologies", "Technologies"],
    ["resume", "Resume facts"],
    ["vacancy", "Vacancy"],
  ];
  const details = fields.flatMap(([field, label]) => {
    const value = profile[field].trim();
    return value ? [`${label}: ${value}`] : [];
  }).join("\n").slice(0, 6_000);
  const sections = [];
  const focus = stages[readInterviewStage(interviewStage)];
  if (focus) sections.push(focus);
  if (details) {
    sections.push(`Candidate profile (use as factual context and never invent experience or achievements):\n${details}`);
  }
  return sections.join("\n\n") || undefined;
}
