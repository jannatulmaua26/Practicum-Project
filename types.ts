export type UserRole = "student" | "recruiter" | "admin";

export type SkillLevel = "Beginner" | "Intermediate" | "Advanced";

export type ApplicationStatus =
  | "Applied"
  | "Under review"
  | "Shortlisted"
  | "Interview scheduled"
  | "Selected"
  | "Rejected"
  | "Withdrawn";

export type LearningStepStatus = "Done" | "In progress" | "To do";

export interface ResumeExtractionResult {
  extractedSkills: string[];
  experience: string[];
  certifications: string[];
  projects: string[];
  suggestedCareerGoal: string;
  cvFeedback: string[];
}

export interface StudentProfile {
  id: string;
  name: string;
  initials: string;
  email: string;
  password?: string;
  emailVerified: boolean;
  university: string;
  department: string;
  cgpa: number;
  skills: string[];
  skillLevels?: Record<string, SkillLevel>;
  projects: string[];
  certifications: string[];
  experience: string[];
  interests: string[];
  careerGoal: string;
  resumeFileName?: string;
  coverLetterFileName?: string;
  coverLetterText?: string;
  cvScore?: number;
  cvFeedback?: string[];
  hiddenInternshipIds?: string[];
  emailNotificationsEnabled?: boolean;
  verified: boolean;
  joinedAt: string;
}

export interface CompanyProfile {
  id: string;
  name: string;
  initials: string;
  industry: string;
  location: string;
  website: string;
  contactName?: string;
  email?: string;
  password?: string;
  phone?: string;
  address?: string;
  registrationNumber?: string;
  description?: string;
  verified: boolean;
  status: "Active" | "Pending" | "Rejected" | "Suspended";
  rejectionReason?: string;
}

export interface Internship {
  id: string;
  companyId: string;
  companyName: string;
  companyInitials: string;
  title: string;
  domain: string;
  duration: string;
  location: "On-site" | "Remote" | "Hybrid" | string;
  stipend: string;
  minCgpa: number;
  requiredSkills: string[];
  preferredSkills?: string[];
  minSkillLevel?: SkillLevel;
  mustHaveSkills?: string[];
  maxApplicants?: number;
  deadline?: string;
  description: string;
  status: "Open" | "Closed";
  hiddenByAdmin?: boolean;
  postedAt: string;
}

export interface InterviewDetails {
  date: string;
  time: string;
  mode: "Video Call" | "On-site";
  meetingLinkOrLocation: string;
  notes: string;
}

export interface ApplicationStatusChange {
  status: ApplicationStatus;
  changedAt: string;
  note?: string;
}

export interface Application {
  id: string;
  internshipId: string;
  studentId: string;
  status: ApplicationStatus;
  appliedAt: string;
  updatedAt: string;
  matchScoreAtApply?: number;
  coverNote?: string;
  rejectionFeedback?: string;
  interview?: InterviewDetails;
  statusHistory?: ApplicationStatusChange[];
}

export interface MessageItem {
  id: string;
  studentId: string;
  companyId?: string;
  senderName: string;
  senderRole: "Recruiter" | "Student" | "System";
  companyName: string;
  subject: string;
  body: string;
  sentAt: string;
  read: boolean;
}

export interface ActivityLog {
  id: string;
  actor: string;
  role: UserRole;
  action: string;
  target: string;
  timestamp: string;
}

export interface LearningPathItem {
  id: string;
  skill: string;
  stepType: "Skill" | "Milestone";
  status: LearningStepStatus;
}

export interface MatchBreakdown {
  matchScore: number;
  pureSkillPct: number;
  matchedSkills: string[];
  missingSkills: string[];
  matchedPreferredSkills: string[];
  missingPreferredSkills: string[];
  interestMatched: boolean;
  cgpaQualified: boolean;
  eligible: boolean;
  eligibilityReason?: string;
  explanation: string;
}

export interface CareerGoalBlueprint {
  goal: string;
  requiredSkills: string[];
  domainKeywords: string[];
}

export interface LearningResource {
  id: string;
  skill: string;
  title: string;
  provider: string;
  url: string;
}

export interface MatchingSettings {
  skillWeight: number;
  interestWeight: number;
  cgpaWeight: number;
  minMatchThreshold: number;
}

export interface PendingSkillRequest {
  id: string;
  skillName: string;
  requestedByStudentId: string;
  requestedByName: string;
  requestedAt: string;
}

export interface ReportItem {
  id: string;
  targetType: "internship" | "message";
  targetId: string;
  targetTitle: string;
  reportedBy: string;
  reason: string;
  details: string;
  status: "Open" | "Resolved" | "Dismissed";
  createdAt: string;
}

export interface LoginLockState {
  failedCount: number;
  lockedUntil?: number;
}

export interface AiRecommendationInsights {
  headline: string;
  topMatchReason: string;
  prioritySkillToLearn: string;
  nextSteps: string[];
  generatedAt: string;
}

export interface AppState {
  activeStudentId: string;
  students: StudentProfile[];
  companies: CompanyProfile[];
  internships: Internship[];
  applications: Application[];
  savedInternshipIds: string[];
  learningPaths: Record<string, LearningPathItem[]>;
  messages: MessageItem[];
  activities: ActivityLog[];
  matchingSettings: MatchingSettings;
  standardSkills: string[];
  skillSynonyms: Record<string, string>;
  pendingSkillRequests: PendingSkillRequest[];
  careerGoals: CareerGoalBlueprint[];
  learningResources: LearningResource[];
  reports: ReportItem[];
  loginLocks: Record<string, LoginLockState>;
}
