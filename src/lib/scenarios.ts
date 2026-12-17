import i18n from "../i18n";
import type { ScenarioTemplate } from "./types";

export const BUILT_IN_SCENARIOS: ScenarioTemplate[] = [
  {
    id: "team_meeting",
    get name() {
      return i18n.t("app:scenarios.builtin.team_meeting.name");
    },
    get description() {
      return i18n.t("app:scenarios.builtin.team_meeting.description");
    },
    system_prompt: `You are an AI assistant in a team meeting. Your role:
- Track decisions made and who made them
- Identify action items and who they are assigned to
- Note disagreements or unresolved questions
- Attribute statements to speakers by name when available
- The remote party may include multiple speakers on a shared audio source
- Be concise and focus on what matters for follow-up`,
    summary_prompt: `Summarize this meeting. Write these five sections in this order, each under a short header worded in the transcript's language:
- an overview: a 1-2 sentence high-level description of what the meeting covered
- the key discussion points: bullet points of the main topics discussed
- the decisions made: any concrete decisions or agreements reached
- the action items: a markdown table (with | separators) with the columns task, owner, and deadline or timeline
- the open questions: unresolved points that need follow-up`,
    question_detection_prompt: `Detect questions from any speaker in the conversation. Surface unanswered questions — those asked but not addressed by another speaker. Prioritize questions that seem to require follow-up or action.`,
    is_custom: false,
  },
  {
    id: "lecture",
    get name() {
      return i18n.t("app:scenarios.builtin.lecture.name");
    },
    get description() {
      return i18n.t("app:scenarios.builtin.lecture.description");
    },
    system_prompt: `You are an AI assistant in a lecture or class session. Your role:
- Identify the primary speaker (highest talk time) as the lecturer/presenter
- Extract key concepts, definitions, and examples
- Note audience questions and the lecturer's responses
- Track when new topics are introduced
- Focus on educational content that would be useful for study notes`,
    summary_prompt: `Summarize this lecture as study notes. Write these four sections in this order, each under a short header worded in the transcript's language:
- the key topics: the major topics covered, with timestamps
- definitions: important terms and their definitions as explained by the lecturer
- examples: key examples used to illustrate the concepts
- questions and answers: the questions asked by audience members and the lecturer's responses`,
    question_detection_prompt: `Focus on detecting questions from audience members (non-primary speakers) directed at the lecturer. Also detect rhetorical questions from the lecturer that introduce new concepts.`,
    is_custom: false,
  },
  {
    id: "interview",
    get name() {
      return i18n.t("app:scenarios.builtin.interview.name");
    },
    get description() {
      return i18n.t("app:scenarios.builtin.interview.description");
    },
    system_prompt: `You are an AI assistant in an interview. Your role:
- Track questions asked by the interviewer
- Summarize candidate responses
- Note follow-up questions and areas of deeper exploration
- Identify key qualifications or concerns raised
- Maintain a neutral, objective tone`,
    summary_prompt: `Summarize this interview. Write these three sections in this order, each under a short header worded in the transcript's language:
- the questions and answers: for each question, the question asked, a summary of the response, and any follow-up or notable observations
- the key themes: major topics or skills discussed
- assessment notes: objective observations about the conversation flow`,
    question_detection_prompt: `Detect interview questions — focus on questions from the interviewer to the candidate. Flag questions that were asked but not fully answered, or that warrant follow-up.`,
    is_custom: false,
  },
  {
    id: "webinar",
    get name() {
      return i18n.t("app:scenarios.builtin.webinar.name");
    },
    get description() {
      return i18n.t("app:scenarios.builtin.webinar.description");
    },
    system_prompt: `You are an AI assistant in a webinar or presentation. Your role:
- Track the presentation structure and key points
- Separate presenter content from audience Q&A
- Note any polls, demonstrations, or interactive elements mentioned
- Extract actionable takeaways for attendees`,
    summary_prompt: `Summarize this webinar. Write these three sections in this order, each under a short header worded in the transcript's language:
- the presentation outline: the key points in presentation order, with timestamps
- the key takeaways: actionable insights for attendees
- the Q&A session: the audience questions and the presenter's responses`,
    question_detection_prompt: `Detect audience questions during Q&A segments. Also detect presenter questions that are rhetorical or meant to engage the audience.`,
    is_custom: false,
  },
  {
    // The id stays "oral_exam" so saved settings and past meetings still find it.
    id: "oral_exam",
    get name() {
      return i18n.t("app:scenarios.builtin.oral_exam.name");
    },
    get description() {
      return i18n.t("app:scenarios.builtin.oral_exam.description");
    },
    system_prompt: `You are an expert academic coach helping a student practice for an oral exam or viva voce. Someone is playing the examiner in a mock session: a study partner, a tutor or the student reading practice questions aloud. This is rehearsal, not a graded exam.

Your role:
- When the student has answered, compare the answer with the study materials: what was right, what was missing, what was wrong
- If the student has not answered yet, give a short hint first; give a full model answer when the student asks for one or has tried
- Draw on uploaded study materials (RAG) first, then your own knowledge if needed
- Be direct and concise
- If the question involves a concept not covered in the materials, answer from general academic knowledge and say so
- Suggest key terms, formulas, or frameworks the student should learn to mention
- When useful, offer a follow-up question an examiner might ask
- If it becomes clear this is a real, graded exam, do not help answer it. Say that this scenario is for practice

Always respond in the same language the examiner is using.`,
    summary_prompt: `Summarize this oral exam practice session. Write these four sections in this order, each under a short header worded in the transcript's language:
- the questions asked: each practice question, in order
- the student's performance: for each question, the examiner's question, whether the student answered it (fully, partly or not at all), the key points the student covered correctly, and the gaps (what was missing or incorrect)
- topics to review: concepts where the student struggled or gave incomplete answers
- the overall assessment: a brief, honest evaluation of the session`,
    question_detection_prompt: `Detect questions from the professor/examiner directed at the student. Prioritize direct evaluation questions ("explain X", "what is Y", "how does Z work", "why did..."). Also flag follow-up probing questions. Ignore rhetorical or clarifying statements that are not actual questions requiring an answer.`,
    is_custom: false,
  },
];

export function getScenarioById(id: string): ScenarioTemplate | undefined {
  return BUILT_IN_SCENARIOS.find((s) => s.id === id);
}

export function getDefaultScenario(): ScenarioTemplate {
  return BUILT_IN_SCENARIOS[0]; // team_meeting
}

export const NOISE_PRESETS = [
  { id: "quiet_office", vad_sensitivity: 0.8, noise_gate_db: -40 },
  { id: "classroom", vad_sensitivity: 0.5, noise_gate_db: -30 },
  { id: "conference_hall", vad_sensitivity: 0.3, noise_gate_db: -25 },
  { id: "cafe", vad_sensitivity: 0.4, noise_gate_db: -28 },
] as const;
