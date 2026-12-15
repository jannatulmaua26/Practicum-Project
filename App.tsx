import React, { useEffect, useState } from "react";
import { Download } from "lucide-react";
import type {
  AppState,
  ApplicationStatus,
  CareerGoalBlueprint,
  CompanyProfile,
  Internship,
  InterviewDetails,
  LearningResource,
  LearningStepStatus,
  MatchingSettings,
  StudentProfile,
  UserRole,
} from "./types";
import {
  buildDefaultLearningPath,
  loadAppState,
  resetAppState,
  saveAppState,
} from "./data/seedData";
import { computeMatch } from "./utils/matchingEngine";
import {
  Sidebar,
  type AdminTab,
  type RecruiterTab,
  type StudentTab,
} from "./components/Sidebar";
import { TopBar } from "./components/TopBar";
import { StudentPortal } from "./components/StudentPortal";
import { RecruiterPortal } from "./components/RecruiterPortal";
import { AdminPortal } from "./components/AdminPortal";
import { AuthLandingView, type PublicScreen } from "./components/AuthLandingView";

function nowTimestamp(): string {
  const d = new Date();
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  const hh = String(d.getHours()).padStart(2, "0");
  const min = String(d.getMinutes()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd} ${hh}:${min}`;
}

function todayDate(): string {
  return new Date().toISOString().slice(0, 10);
}

export default function App() {
  const [state, setState] = useState<AppState>(() => loadAppState());
  const [publicScreen, setPublicScreen] = useState<PublicScreen | null>(null);
  const [role, setRole] = useState<UserRole>("student");
  const [studentTab, setStudentTab] = useState<StudentTab>("dashboard");
  const [recruiterTab, setRecruiterTab] = useState<RecruiterTab>("dashboard");
  const [adminTab, setAdminTab] = useState<AdminTab>("overview");
  const [searchQuery, setSearchQuery] = useState("");
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [activeCompanyId, setActiveCompanyId] = useState<string>(
    () => state.companies[0]?.id ?? "comp-iubat"
  );

  useEffect(() => {
    saveAppState(state);
  }, [state]);

  const activeStudent =
    state.students.find((s) => s.id === state.activeStudentId) ?? state.students[0];

  const activeLearningPath =
    state.learningPaths[activeStudent.id] ??
    buildDefaultLearningPath(
      activeStudent.careerGoal,
      activeStudent.skills,
      state.careerGoals
    );

  const unreadMessagesCount = state.messages.filter(
    (m) => m.studentId === activeStudent.id && !m.read
  ).length;

  const adminAlertsCount =
    state.companies.filter((c) => c.status === "Pending").length +
    state.reports.filter((r) => r.status === "Open").length;

  const appendActivity = (
    prev: AppState,
    actor: string,
    actorRole: UserRole,
    action: string,
    target: string
  ) => [
    {
      id: `act-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      actor,
      role: actorRole,
      action,
      target,
      timestamp: nowTimestamp(),
    },
    ...prev.activities,
  ];

  // Post-login redirect (Req 1.5): Student -> Recommendations, Company -> Dashboard, Admin -> Overview
  const handleEnterWorkspace = (
    nextRole: UserRole,
    studentId?: string,
    companyId?: string
  ) => {
    if (studentId) {
      setState((prev) => ({ ...prev, activeStudentId: studentId }));
    }
    if (companyId) {
      setActiveCompanyId(companyId);
    }
    setRole(nextRole);
    if (nextRole === "student") setStudentTab("recommendations");
    if (nextRole === "recruiter") setRecruiterTab("dashboard");
    if (nextRole === "admin") setAdminTab("overview");
    setPublicScreen(null);
    setSearchQuery("");
  };

  // Req 1.6: 5 failed attempts -> 15 min lockout
  const handleRecordLoginAttempt = (
    email: string,
    success: boolean,
    actorRole: UserRole
  ) => {
    const key = email.trim().toLowerCase();
    setState((prev) => {
      if (success) {
        const nextLocks = { ...prev.loginLocks };
        delete nextLocks[key];
        return {
          ...prev,
          loginLocks: nextLocks,
          activities: appendActivity(prev, email, actorRole, "Signed in", "Portal session"),
        };
      }
      const existing = prev.loginLocks[key] ?? { failedCount: 0 };
      const nextCount = existing.failedCount + 1;
      const lockedUntil =
        nextCount >= 5 ? Date.now() + 15 * 60 * 1000 : existing.lockedUntil;
      return {
        ...prev,
        loginLocks: {
          ...prev.loginLocks,
          [key]: { failedCount: nextCount, lockedUntil },
        },
        activities: appendActivity(
          prev,
          email,
          actorRole,
          nextCount >= 5 ? "Account locked for 15 minutes" : "Failed login attempt",
          `Attempt ${nextCount}/5`
        ),
      };
    });
  };

  // Req 1.7: Reset password
  const handleResetPassword = (email: string, newPassword: string): boolean => {
    const target = email.trim().toLowerCase();
    const stuMatch = state.students.some((s) => s.email.toLowerCase() === target);
    const compMatch = state.companies.some(
      (c) => (c.email ?? "").toLowerCase() === target
    );
    if (!stuMatch && !compMatch) return false;

    setState((prev) => ({
      ...prev,
      students: prev.students.map((s) =>
        s.email.toLowerCase() === target ? { ...s, password: newPassword } : s
      ),
      companies: prev.companies.map((c) =>
        (c.email ?? "").toLowerCase() === target ? { ...c, password: newPassword } : c
      ),
      activities: appendActivity(prev, email, "student", "Reset password", "Account recovery"),
    }));
    return true;
  };

  const handleRegisterStudent = (
    payload: Omit<StudentProfile, "id" | "joinedAt" | "verified">
  ) => {
    const id = `stu-${Date.now()}`;
    const created: StudentProfile = {
      ...payload,
      id,
      verified: false,
      joinedAt: todayDate(),
    };
    setState((prev) => ({
      ...prev,
      activeStudentId: id,
      students: [created, ...prev.students],
      learningPaths: {
        ...prev.learningPaths,
        [id]: buildDefaultLearningPath(
          created.careerGoal,
          created.skills,
          prev.careerGoals
        ),
      },
      activities: appendActivity(
        prev,
        created.name,
        "student",
        "Registered new student account (verification email sent)",
        `${created.university} · ${created.department}`
      ),
    }));
    setRole("student");
    setStudentTab("profile");
    setPublicScreen(null);
  };

  const handleRegisterCompany = (
    payload: Omit<CompanyProfile, "id" | "verified" | "status">
  ) => {
    const id = `comp-${Date.now()}`;
    const created: CompanyProfile = {
      ...payload,
      id,
      verified: false,
      status: "Pending",
    };
    setState((prev) => ({
      ...prev,
      companies: [created, ...prev.companies],
      activities: appendActivity(
        prev,
        created.name,
        "recruiter",
        "Submitted company registration (Pending)",
        created.industry
      ),
    }));
    setActiveCompanyId(id);
    setRole("recruiter");
    setRecruiterTab("dashboard");
    setPublicScreen(null);
  };

  const handleVerifyStudentEmail = () => {
    setState((prev) => ({
      ...prev,
      students: prev.students.map((s) =>
        s.id === activeStudent.id ? { ...s, emailVerified: true } : s
      ),
      activities: appendActivity(
        prev,
        activeStudent.name,
        "student",
        "Verified email address",
        activeStudent.email
      ),
    }));
  };

  const handleToggleEmailNotifications = () => {
    setState((prev) => ({
      ...prev,
      students: prev.students.map((s) =>
        s.id === activeStudent.id
          ? { ...s, emailNotificationsEnabled: !(s.emailNotificationsEnabled ?? true) }
          : s
      ),
    }));
  };

  const handleUpdateProfile = (
    updated: StudentProfile,
    activityAction: string,
    redirectToRecs?: boolean
  ) => {
    setState((prev) => ({
      ...prev,
      students: prev.students.map((s) => (s.id === updated.id ? updated : s)),
      learningPaths: {
        ...prev.learningPaths,
        [updated.id]: buildDefaultLearningPath(
          updated.careerGoal,
          updated.skills,
          prev.careerGoals
        ),
      },
      activities: appendActivity(
        prev,
        updated.name,
        "student",
        activityAction,
        `${updated.skills.length} skills · CGPA ${updated.cgpa.toFixed(2)}`
      ),
    }));
    if (redirectToRecs) {
      setStudentTab("recommendations");
    }
  };

  const handleRequestCustomSkill = (skillName: string) => {
    const clean = skillName.trim();
    if (!clean) return;
    setState((prev) => {
      const exists = prev.pendingSkillRequests.some(
        (r) => r.skillName.toLowerCase() === clean.toLowerCase()
      );
      if (exists) return prev;
      return {
        ...prev,
        pendingSkillRequests: [
          {
            id: `req-${Date.now()}`,
            skillName: clean,
            requestedByStudentId: activeStudent.id,
            requestedByName: activeStudent.name,
            requestedAt: todayDate(),
          },
          ...prev.pendingSkillRequests,
        ],
        activities: appendActivity(
          prev,
          activeStudent.name,
          "student",
          "Submitted custom skill for Admin review",
          clean
        ),
      };
    });
  };

  const handleApplyInternship = (
    internship: Internship,
    coverNote?: string,
    matchScoreAtApply?: number
  ) => {
    setState((prev) => {
      const exists = prev.applications.some(
        (a) => a.internshipId === internship.id && a.studentId === activeStudent.id
      );
      if (exists) return prev;

      const today = todayDate();
      const newAppId = `app-${Date.now()}`;
      const nextApplications = [
        {
          id: newAppId,
          internshipId: internship.id,
          studentId: activeStudent.id,
          status: "Applied" as const,
          appliedAt: today,
          updatedAt: today,
          matchScoreAtApply,
          coverNote,
          statusHistory: [{ status: "Applied" as const, changedAt: today }],
        },
        ...prev.applications,
      ];

      // Auto-close internship if maxApplicants reached (Req 4.8 & 11.2)
      const countForJob = nextApplications.filter(
        (a) => a.internshipId === internship.id
      ).length;
      const limitReached = Boolean(
        internship.maxApplicants && countForJob >= internship.maxApplicants
      );

      return {
        ...prev,
        applications: nextApplications,
        internships: limitReached
          ? prev.internships.map((i) =>
              i.id === internship.id ? { ...i, status: "Closed" } : i
            )
          : prev.internships,
        messages: [
          {
            id: `msg-${Date.now()}`,
            studentId: activeStudent.id,
            companyId: internship.companyId,
            senderName: `${internship.companyName} Recruiting`,
            senderRole: "System",
            companyName: internship.companyName,
            subject: `Application confirmed — ${internship.title}`,
            body: `Your application for ${internship.title} at ${internship.companyName} was received (${matchScoreAtApply ?? 0}% match on ${today}).`,
            sentAt: today,
            read: false,
          },
          ...prev.messages,
        ],
        activities: appendActivity(
          prev,
          activeStudent.name,
          "student",
          limitReached
            ? "Applied for internship (applicant cap reached, closed)"
            : "Applied for internship",
          `${internship.title} · ${internship.companyName}`
        ),
      };
    });
  };

  const handleWithdrawApplication = (applicationId: string) => {
    setState((prev) => {
      const target = prev.applications.find((a) => a.id === applicationId);
      if (!target) return prev;
      if (target.status !== "Applied" && target.status !== "Under review") return prev;
      const job = prev.internships.find((i) => i.id === target.internshipId);
      const today = todayDate();
      return {
        ...prev,
        applications: prev.applications.map((a) =>
          a.id === applicationId
            ? {
                ...a,
                status: "Withdrawn",
                updatedAt: today,
                statusHistory: [
                  ...(a.statusHistory ?? []),
                  { status: "Withdrawn", changedAt: today },
                ],
              }
            : a
        ),
        activities: appendActivity(
          prev,
          activeStudent.name,
          "student",
          "Withdrew application",
          job?.title ?? applicationId
        ),
      };
    });
  };

  const handleToggleSaveInternship = (internshipId: string) => {
    setState((prev) => {
      const exists = prev.savedInternshipIds.includes(internshipId);
      return {
        ...prev,
        savedInternshipIds: exists
          ? prev.savedInternshipIds.filter((id) => id !== internshipId)
          : [...prev.savedInternshipIds, internshipId],
      };
    });
  };

  const handleHideInternship = (internshipId: string) => {
    setState((prev) => ({
      ...prev,
      students: prev.students.map((s) => {
        if (s.id !== activeStudent.id) return s;
        const curr = s.hiddenInternshipIds ?? [];
        if (curr.includes(internshipId)) return s;
        return { ...s, hiddenInternshipIds: [...curr, internshipId] };
      }),
    }));
  };

  const handleCycleLearningStep = (stepId: string) => {
    const order: LearningStepStatus[] = ["To do", "In progress", "Done"];
    setState((prev) => {
      const currentList =
        prev.learningPaths[activeStudent.id] ??
        buildDefaultLearningPath(
          activeStudent.careerGoal,
          activeStudent.skills,
          prev.careerGoals
        );
      const updatedList = currentList.map((item) => {
        if (item.id !== stepId) return item;
        const nextStatus = order[(order.indexOf(item.status) + 1) % order.length];
        return { ...item, status: nextStatus };
      });
      return {
        ...prev,
        learningPaths: {
          ...prev.learningPaths,
          [activeStudent.id]: updatedList,
        },
      };
    });
  };

  const handleChangeCareerGoal = (goal: string) => {
    setState((prev) => ({
      ...prev,
      students: prev.students.map((s) =>
        s.id === activeStudent.id ? { ...s, careerGoal: goal } : s
      ),
      learningPaths: {
        ...prev.learningPaths,
        [activeStudent.id]: buildDefaultLearningPath(
          goal,
          activeStudent.skills,
          prev.careerGoals
        ),
      },
    }));
  };

  const handleMarkSkillLearned = (skill: string) => {
    setState((prev) => {
      const alreadyHas = activeStudent.skills.some(
        (s) => s.toLowerCase() === skill.toLowerCase()
      );
      const nextSkills = alreadyHas
        ? activeStudent.skills
        : [...activeStudent.skills, skill];
      return {
        ...prev,
        students: prev.students.map((s) =>
          s.id === activeStudent.id
            ? {
                ...s,
                skills: nextSkills,
                skillLevels: {
                  ...(s.skillLevels ?? {}),
                  [skill]: s.skillLevels?.[skill] ?? "Intermediate",
                },
              }
            : s
        ),
        learningPaths: {
          ...prev.learningPaths,
          [activeStudent.id]: buildDefaultLearningPath(
            activeStudent.careerGoal,
            nextSkills,
            prev.careerGoals
          ),
        },
        activities: appendActivity(
          prev,
          activeStudent.name,
          "student",
          "Added verified skill via Skill Gap Analyzer",
          skill
        ),
      };
    });
  };

  const handleMarkMessageRead = (messageId: string) => {
    setState((prev) => ({
      ...prev,
      messages: prev.messages.map((m) =>
        m.id === messageId ? { ...m, read: true } : m
      ),
    }));
  };

  const handleStudentSendMessage = (
    companyId: string,
    subject: string,
    body: string
  ) => {
    setState((prev) => {
      const comp = prev.companies.find((c) => c.id === companyId);
      if (!comp) return prev;
      return {
        ...prev,
        messages: [
          {
            id: `msg-${Date.now()}`,
            studentId: activeStudent.id,
            companyId,
            senderName: activeStudent.name,
            senderRole: "Student",
            companyName: comp.name,
            subject,
            body,
            sentAt: todayDate(),
            read: true,
          },
          ...prev.messages,
        ],
        activities: appendActivity(
          prev,
          activeStudent.name,
          "student",
          "Sent message to company",
          `${comp.name} · ${subject}`
        ),
      };
    });
  };

  const handleRecruiterSendMessage = (
    studentId: string,
    companyId: string,
    subject: string,
    body: string
  ) => {
    setState((prev) => {
      const comp = prev.companies.find((c) => c.id === companyId);
      const stu = prev.students.find((s) => s.id === studentId);
      if (!comp || !stu) return prev;
      return {
        ...prev,
        messages: [
          {
            id: `msg-${Date.now()}`,
            studentId,
            companyId,
            senderName: `${comp.name} Recruiting`,
            senderRole: "Recruiter",
            companyName: comp.name,
            subject,
            body,
            sentAt: todayDate(),
            read: false,
          },
          ...prev.messages,
        ],
        activities: appendActivity(
          prev,
          comp.name,
          "recruiter",
          "Messaged applicant",
          `${stu.name} · ${subject}`
        ),
      };
    });
  };

  const handleSubmitReport = (
    targetType: "internship" | "message",
    targetId: string,
    targetTitle: string,
    reason: string,
    details: string
  ) => {
    setState((prev) => ({
      ...prev,
      reports: [
        {
          id: `rep-${Date.now()}`,
          targetType,
          targetId,
          targetTitle,
          reportedBy: activeStudent.name,
          reason,
          details,
          status: "Open",
          createdAt: todayDate(),
        },
        ...prev.reports,
      ],
      activities: appendActivity(
        prev,
        activeStudent.name,
        "student",
        `Reported ${targetType}`,
        targetTitle
      ),
    }));
  };

  const handleUpdateApplicationStatus = (
    applicationId: string,
    status: ApplicationStatus,
    interview?: InterviewDetails
  ) => {
    setState((prev) => {
      const targetApp = prev.applications.find((a) => a.id === applicationId);
      if (!targetApp) return prev;
      const student = prev.students.find((s) => s.id === targetApp.studentId);
      const job = prev.internships.find((i) => i.id === targetApp.internshipId);
      const today = todayDate();

      const statusMsg =
        student && job
          ? {
              id: `msg-${Date.now()}`,
              studentId: student.id,
              companyId: job.companyId,
              senderName: `${job.companyName} Recruiting`,
              senderRole: "Recruiter" as const,
              companyName: job.companyName,
              subject: interview
                ? `Interview Scheduled — ${job.title}`
                : `Application status updated: ${status} — ${job.title}`,
              body: interview
                ? `Your interview for ${job.title} at ${job.companyName} is scheduled for ${interview.date} at ${interview.time} (${interview.mode}). Link/Location: ${interview.meetingLinkOrLocation}. ${interview.notes}`
                : `Your application status for ${job.title} at ${job.companyName} moved to ${status}.`,
              sentAt: today,
              read: false,
            }
          : null;

      return {
        ...prev,
        applications: prev.applications.map((a) =>
          a.id === applicationId
            ? {
                ...a,
                status,
                updatedAt: today,
                interview: interview ?? a.interview,
                statusHistory: [
                  ...(a.statusHistory ?? []),
                  { status, changedAt: today },
                ],
              }
            : a
        ),
        messages: statusMsg ? [statusMsg, ...prev.messages] : prev.messages,
        activities: appendActivity(
          prev,
          job?.companyName ?? "Recruiter",
          "recruiter",
          `Moved candidate to ${status}`,
          `${student?.name ?? "Applicant"} · ${job?.title ?? "Internship"}`
        ),
      };
    });
  };

  const handleRejectApplicant = (applicationId: string, feedback?: string) => {
    setState((prev) => {
      const targetApp = prev.applications.find((a) => a.id === applicationId);
      if (!targetApp) return prev;
      const student = prev.students.find((s) => s.id === targetApp.studentId);
      const job = prev.internships.find((i) => i.id === targetApp.internshipId);
      const today = todayDate();

      const msg =
        student && job
          ? {
              id: `msg-${Date.now()}`,
              studentId: student.id,
              companyId: job.companyId,
              senderName: `${job.companyName} Recruiting`,
              senderRole: "Recruiter" as const,
              companyName: job.companyName,
              subject: `Application update — ${job.title}`,
              body: feedback
                ? `Thank you for applying to ${job.title} at ${job.companyName}. Status: Rejected. Feedback: ${feedback}`
                : `Thank you for applying to ${job.title} at ${job.companyName}. We have moved forward with other candidates at this time.`,
              sentAt: today,
              read: false,
            }
          : null;

      return {
        ...prev,
        applications: prev.applications.map((a) =>
          a.id === applicationId
            ? {
                ...a,
                status: "Rejected",
                updatedAt: today,
                rejectionFeedback: feedback,
                statusHistory: [
                  ...(a.statusHistory ?? []),
                  { status: "Rejected", changedAt: today, note: feedback },
                ],
              }
            : a
        ),
        messages: msg ? [msg, ...prev.messages] : prev.messages,
        activities: appendActivity(
          prev,
          job?.companyName ?? "Recruiter",
          "recruiter",
          "Rejected applicant",
          `${student?.name ?? "Applicant"} · ${job?.title ?? "Internship"}`
        ),
      };
    });
  };

  const handleCreateInternship = (
    payload: Omit<Internship, "id" | "postedAt" | "status">
  ) => {
    setState((prev) => {
      const created: Internship = {
        ...payload,
        id: `int-${Date.now()}`,
        status: "Open",
        postedAt: todayDate(),
      };

      // Req 11.1: Notify students with >= 70% match
      const matchAlerts = prev.students
        .filter((stu) => {
          const m = computeMatch(
            stu,
            created,
            [],
            prev.matchingSettings,
            prev.internships,
            [],
            prev.skillSynonyms
          );
          return m.matchScore >= 70;
        })
        .map((stu) => ({
          id: `msg-${Date.now()}-${stu.id}`,
          studentId: stu.id,
          companyId: created.companyId,
          senderName: "InternMatch AI",
          senderRole: "System" as const,
          companyName: created.companyName,
          subject: `New high-match internship: ${created.title}`,
          body: `${created.companyName} just posted ${created.title} (${created.location}, ${created.duration}), matching 70%+ of your profile.`,
          sentAt: todayDate(),
          read: false,
        }));

      return {
        ...prev,
        internships: [created, ...prev.internships],
        messages: [...matchAlerts, ...prev.messages],
        activities: appendActivity(
          prev,
          created.companyName,
          "recruiter",
          "Published new internship",
          `${created.title} (${created.requiredSkills.join(", ")})`
        ),
      };
    });
  };

  const handleEditInternship = (updated: Internship) => {
    setState((prev) => ({
      ...prev,
      internships: prev.internships.map((i) => (i.id === updated.id ? updated : i)),
      activities: appendActivity(
        prev,
        role === "admin" ? "Admin" : updated.companyName,
        role,
        "Edited internship listing",
        updated.title
      ),
    }));
  };

  // Req 4.7: If applications already exist, company delete closes it instead of erasing
  const handleDeleteCompanyInternship = (internshipId: string) => {
    setState((prev) => {
      const target = prev.internships.find((i) => i.id === internshipId);
      if (!target) return prev;
      const hasApps = prev.applications.some((a) => a.internshipId === internshipId);
      if (hasApps) {
        return {
          ...prev,
          internships: prev.internships.map((i) =>
            i.id === internshipId ? { ...i, status: "Closed" } : i
          ),
          activities: appendActivity(
            prev,
            target.companyName,
            "recruiter",
            "Closed internship (existing applications preserved)",
            target.title
          ),
        };
      }
      return {
        ...prev,
        internships: prev.internships.filter((i) => i.id !== internshipId),
        activities: appendActivity(
          prev,
          target.companyName,
          "recruiter",
          "Deleted internship listing",
          target.title
        ),
      };
    });
  };

  const handleUpdateCompany = (updated: CompanyProfile) => {
    setState((prev) => ({
      ...prev,
      companies: prev.companies.map((c) => (c.id === updated.id ? updated : c)),
      activities: appendActivity(
        prev,
        role === "admin" ? "Admin" : updated.name,
        role,
        "Updated company profile",
        updated.name
      ),
    }));
  };

  const handleToggleInternshipStatus = (internshipId: string) => {
    setState((prev) => {
      const target = prev.internships.find((i) => i.id === internshipId);
      if (!target) return prev;
      const nextStatus: "Open" | "Closed" = target.status === "Open" ? "Closed" : "Open";
      return {
        ...prev,
        internships: prev.internships.map((i) =>
          i.id === internshipId ? { ...i, status: nextStatus } : i
        ),
        activities: appendActivity(
          prev,
          role === "admin" ? "Admin" : target.companyName,
          role,
          `${nextStatus === "Open" ? "Reopened" : "Closed"} internship`,
          target.title
        ),
      };
    });
  };

  const handleToggleHideInternship = (internshipId: string) => {
    setState((prev) => {
      const target = prev.internships.find((i) => i.id === internshipId);
      if (!target) return prev;
      const nextHidden = !target.hiddenByAdmin;
      return {
        ...prev,
        internships: prev.internships.map((i) =>
          i.id === internshipId ? { ...i, hiddenByAdmin: nextHidden } : i
        ),
        activities: appendActivity(
          prev,
          "Admin",
          "admin",
          nextHidden ? "Hid reported internship" : "Unhid internship",
          target.title
        ),
      };
    });
  };

  const handleToggleStudentVerified = (studentId: string) => {
    setState((prev) => {
      const stu = prev.students.find((s) => s.id === studentId);
      if (!stu) return prev;
      return {
        ...prev,
        students: prev.students.map((s) =>
          s.id === studentId ? { ...s, verified: !s.verified } : s
        ),
        activities: appendActivity(
          prev,
          "Admin",
          "admin",
          !stu.verified ? "Verified student profile" : "Revoked student verification",
          stu.name
        ),
      };
    });
  };

  const handleAdminUpdateStudent = (updated: StudentProfile) => {
    setState((prev) => ({
      ...prev,
      students: prev.students.map((s) => (s.id === updated.id ? updated : s)),
      activities: appendActivity(
        prev,
        "Admin",
        "admin",
        "Edited student record",
        updated.name
      ),
    }));
  };

  const handleAdminDeleteStudent = (studentId: string) => {
    setState((prev) => {
      if (prev.students.length <= 1) return prev;
      const stu = prev.students.find((s) => s.id === studentId);
      const remaining = prev.students.filter((s) => s.id !== studentId);
      return {
        ...prev,
        activeStudentId:
          prev.activeStudentId === studentId ? remaining[0].id : prev.activeStudentId,
        students: remaining,
        applications: prev.applications.filter((a) => a.studentId !== studentId),
        activities: appendActivity(
          prev,
          "Admin",
          "admin",
          "Removed student account",
          stu?.name ?? studentId
        ),
      };
    });
  };

  const handleAdminDeleteCompany = (companyId: string) => {
    setState((prev) => {
      if (prev.companies.length <= 1) return prev;
      const comp = prev.companies.find((c) => c.id === companyId);
      const removedJobIds = new Set(
        prev.internships.filter((i) => i.companyId === companyId).map((i) => i.id)
      );
      return {
        ...prev,
        companies: prev.companies.filter((c) => c.id !== companyId),
        internships: prev.internships.filter((i) => i.companyId !== companyId),
        applications: prev.applications.filter((a) => !removedJobIds.has(a.internshipId)),
        activities: appendActivity(
          prev,
          "Admin",
          "admin",
          "Deleted company account",
          comp?.name ?? companyId
        ),
      };
    });
  };

  const handleApproveCompany = (companyId: string) => {
    setState((prev) => {
      const comp = prev.companies.find((c) => c.id === companyId);
      if (!comp) return prev;
      return {
        ...prev,
        companies: prev.companies.map((c) =>
          c.id === companyId
            ? { ...c, status: "Active", verified: true, rejectionReason: undefined }
            : c
        ),
        activities: appendActivity(
          prev,
          "Admin",
          "admin",
          "Approved pending company registration",
          comp.name
        ),
      };
    });
  };

  const handleRejectCompany = (companyId: string, reason: string) => {
    setState((prev) => {
      const comp = prev.companies.find((c) => c.id === companyId);
      if (!comp) return prev;
      return {
        ...prev,
        companies: prev.companies.map((c) =>
          c.id === companyId
            ? { ...c, status: "Rejected", verified: false, rejectionReason: reason }
            : c
        ),
        activities: appendActivity(
          prev,
          "Admin",
          "admin",
          "Rejected company registration",
          `${comp.name} (${reason})`
        ),
      };
    });
  };

  const handleToggleCompanyStatus = (companyId: string) => {
    setState((prev) => {
      const comp = prev.companies.find((c) => c.id === companyId);
      if (!comp) return prev;
      const nextStatus: "Active" | "Suspended" =
        comp.status === "Active" ? "Suspended" : "Active";
      return {
        ...prev,
        companies: prev.companies.map((c) =>
          c.id === companyId
            ? {
                ...c,
                status: nextStatus,
                verified: nextStatus === "Active",
                rejectionReason: nextStatus === "Active" ? undefined : c.rejectionReason,
              }
            : c
        ),
        activities: appendActivity(
          prev,
          "Admin",
          "admin",
          `Set company status to ${nextStatus}`,
          comp.name
        ),
      };
    });
  };

  const handleDeleteInternship = (internshipId: string) => {
    setState((prev) => {
      const target = prev.internships.find((i) => i.id === internshipId);
      return {
        ...prev,
        internships: prev.internships.filter((i) => i.id !== internshipId),
        applications: prev.applications.filter((a) => a.internshipId !== internshipId),
        activities: appendActivity(
          prev,
          "Admin",
          "admin",
          "Removed internship listing",
          target?.title ?? internshipId
        ),
      };
    });
  };

  // Admin Settings & Skill Management Handlers
  const handleUpdateMatchingSettings = (settings: MatchingSettings) => {
    setState((prev) => ({
      ...prev,
      matchingSettings: settings,
      activities: appendActivity(
        prev,
        "Admin",
        "admin",
        "Updated matching engine weights",
        `${settings.skillWeight}/${settings.interestWeight}/${settings.cgpaWeight} (min ${settings.minMatchThreshold}%)`
      ),
    }));
  };

  const handleAddStandardSkill = (skill: string) => {
    setState((prev) => {
      if (prev.standardSkills.some((s) => s.toLowerCase() === skill.toLowerCase())) {
        return prev;
      }
      return {
        ...prev,
        standardSkills: [...prev.standardSkills, skill],
        activities: appendActivity(prev, "Admin", "admin", "Added standard skill", skill),
      };
    });
  };

  const handleRemoveStandardSkill = (skill: string) => {
    setState((prev) => ({
      ...prev,
      standardSkills: prev.standardSkills.filter((s) => s !== skill),
    }));
  };

  const handleApproveSkillRequest = (requestId: string) => {
    setState((prev) => {
      const req = prev.pendingSkillRequests.find((r) => r.id === requestId);
      if (!req) return prev;
      const already = prev.standardSkills.some(
        (s) => s.toLowerCase() === req.skillName.toLowerCase()
      );
      return {
        ...prev,
        standardSkills: already
          ? prev.standardSkills
          : [...prev.standardSkills, req.skillName],
        pendingSkillRequests: prev.pendingSkillRequests.filter(
          (r) => r.id !== requestId
        ),
        activities: appendActivity(
          prev,
          "Admin",
          "admin",
          "Approved student skill request",
          req.skillName
        ),
      };
    });
  };

  const handleDismissSkillRequest = (requestId: string) => {
    setState((prev) => ({
      ...prev,
      pendingSkillRequests: prev.pendingSkillRequests.filter((r) => r.id !== requestId),
    }));
  };

  const handleAddSkillSynonym = (alias: string, canonical: string) => {
    setState((prev) => ({
      ...prev,
      skillSynonyms: { ...prev.skillSynonyms, [alias.toLowerCase()]: canonical },
    }));
  };

  const handleRemoveSkillSynonym = (alias: string) => {
    setState((prev) => {
      const next = { ...prev.skillSynonyms };
      delete next[alias];
      return { ...prev, skillSynonyms: next };
    });
  };

  const handleSaveCareerGoal = (blueprint: CareerGoalBlueprint) => {
    setState((prev) => {
      const exists = prev.careerGoals.some((g) => g.goal === blueprint.goal);
      return {
        ...prev,
        careerGoals: exists
          ? prev.careerGoals.map((g) => (g.goal === blueprint.goal ? blueprint : g))
          : [...prev.careerGoals, blueprint],
        activities: appendActivity(
          prev,
          "Admin",
          "admin",
          "Updated career goal blueprint",
          blueprint.goal
        ),
      };
    });
  };

  const handleDeleteCareerGoal = (goalName: string) => {
    setState((prev) => ({
      ...prev,
      careerGoals: prev.careerGoals.filter((g) => g.goal !== goalName),
    }));
  };

  const handleAddLearningResource = (resource: Omit<LearningResource, "id">) => {
    setState((prev) => ({
      ...prev,
      learningResources: [
        { ...resource, id: `res-${Date.now()}` },
        ...prev.learningResources,
      ],
    }));
  };

  const handleDeleteLearningResource = (resourceId: string) => {
    setState((prev) => ({
      ...prev,
      learningResources: prev.learningResources.filter((r) => r.id !== resourceId),
    }));
  };

  const handleResolveReport = (
    reportId: string,
    resolution: "Resolved" | "Dismissed",
    hideTargetInternship?: boolean
  ) => {
    setState((prev) => {
      const rep = prev.reports.find((r) => r.id === reportId);
      if (!rep) return prev;
      return {
        ...prev,
        reports: prev.reports.map((r) =>
          r.id === reportId ? { ...r, status: resolution } : r
        ),
        internships:
          hideTargetInternship && rep.targetType === "internship"
            ? prev.internships.map((i) =>
                i.id === rep.targetId ? { ...i, hiddenByAdmin: true } : i
              )
            : prev.internships,
        activities: appendActivity(
          prev,
          "Admin",
          "admin",
          hideTargetInternship
            ? "Hid reported internship and resolved report"
            : `${resolution} report`,
          rep.targetTitle
        ),
      };
    });
  };

  const handleResetDemo = () => {
    const fresh = resetAppState();
    setState(fresh);
    setSearchQuery("");
  };

  if (publicScreen) {
    return (
      <AuthLandingView
        screen={publicScreen}
        students={state.students}
        companies={state.companies}
        loginLocks={state.loginLocks}
        onNavigateScreen={setPublicScreen}
        onEnterWorkspace={handleEnterWorkspace}
        onRegisterStudent={handleRegisterStudent}
        onRegisterCompany={handleRegisterCompany}
        onRecordLoginAttempt={handleRecordLoginAttempt}
        onResetPassword={handleResetPassword}
      />
    );
  }

  return (
    <div className="min-h-screen flex bg-[#0B1120] text-slate-100">
      <Sidebar
        role={role}
        studentTab={studentTab}
        recruiterTab={recruiterTab}
        adminTab={adminTab}
        unreadMessagesCount={unreadMessagesCount}
        adminAlertsCount={adminAlertsCount}
        students={state.students}
        activeStudent={activeStudent}
        mobileOpen={mobileNavOpen}
        onCloseMobile={() => setMobileNavOpen(false)}
        onChangeRole={(nextRole) => {
          setRole(nextRole);
          setSearchQuery("");
        }}
        onSelectStudentTab={setStudentTab}
        onSelectRecruiterTab={setRecruiterTab}
        onSelectAdminTab={setAdminTab}
        onSelectStudent={(id) =>
          setState((prev) => ({ ...prev, activeStudentId: id }))
        }
        onOpenLanding={() => setPublicScreen("landing")}
        onOpenLogin={() => setPublicScreen("login")}
        onOpenStudentRegister={() => setPublicScreen("student-register")}
        onOpenCompanyRegister={() => setPublicScreen("company-register")}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        <TopBar
          role={role}
          activeStudent={activeStudent}
          messages={state.messages}
          searchQuery={searchQuery}
          onChangeRole={(nextRole) => {
            setRole(nextRole);
            setSearchQuery("");
          }}
          onChangeSearch={setSearchQuery}
          onOpenMobileNav={() => setMobileNavOpen(true)}
          onSelectStudentTab={setStudentTab}
          onSelectRecruiterTab={setRecruiterTab}
          onSelectAdminTab={setAdminTab}
          onMarkMessageRead={handleMarkMessageRead}
          onOpenCompanyRegister={() => setPublicScreen("company-register")}
        />

        <main className="flex-1 p-4 sm:p-7 max-w-[1320px] w-full mx-auto">
          {role === "student" && (
            <StudentPortal
              activeTab={studentTab}
              onChangeTab={setStudentTab}
              student={activeStudent}
              companies={state.companies}
              internships={state.internships}
              applications={state.applications}
              savedInternshipIds={state.savedInternshipIds}
              learningPath={activeLearningPath}
              messages={state.messages}
              searchQuery={searchQuery}
              onChangeSearch={setSearchQuery}
              matchingSettings={state.matchingSettings}
              standardSkills={state.standardSkills}
              skillSynonyms={state.skillSynonyms}
              careerGoals={state.careerGoals}
              learningResources={state.learningResources}
              onVerifyEmail={handleVerifyStudentEmail}
              onToggleEmailNotifications={handleToggleEmailNotifications}
              onUpdateProfile={handleUpdateProfile}
              onRequestCustomSkill={handleRequestCustomSkill}
              onApplyInternship={handleApplyInternship}
              onWithdrawApplication={handleWithdrawApplication}
              onToggleSaveInternship={handleToggleSaveInternship}
              onHideInternship={handleHideInternship}
              onCycleLearningStep={handleCycleLearningStep}
              onChangeCareerGoal={handleChangeCareerGoal}
              onMarkSkillLearned={handleMarkSkillLearned}
              onMarkMessageRead={handleMarkMessageRead}
              onSendMessage={handleStudentSendMessage}
              onSubmitReport={handleSubmitReport}
            />
          )}

          {role === "recruiter" && (
            <RecruiterPortal
              activeTab={recruiterTab}
              onChangeTab={setRecruiterTab}
              companies={state.companies}
              selectedCompanyId={activeCompanyId}
              onSelectCompany={setActiveCompanyId}
              internships={state.internships}
              students={state.students}
              applications={state.applications}
              searchQuery={searchQuery}
              matchingSettings={state.matchingSettings}
              standardSkills={state.standardSkills}
              skillSynonyms={state.skillSynonyms}
              onUpdateApplicationStatus={handleUpdateApplicationStatus}
              onRejectApplicant={handleRejectApplicant}
              onCreateInternship={handleCreateInternship}
              onEditInternship={handleEditInternship}
              onToggleInternshipStatus={handleToggleInternshipStatus}
              onDeleteCompanyInternship={handleDeleteCompanyInternship}
              onUpdateCompany={handleUpdateCompany}
              onSendRecruiterMessage={handleRecruiterSendMessage}
              onOpenCompanyRegister={() => setPublicScreen("company-register")}
            />
          )}

          {role === "admin" && (
            <AdminPortal
              activeTab={adminTab}
              onChangeTab={setAdminTab}
              students={state.students}
              companies={state.companies}
              internships={state.internships}
              applications={state.applications}
              activities={state.activities}
              searchQuery={searchQuery}
              matchingSettings={state.matchingSettings}
              standardSkills={state.standardSkills}
              skillSynonyms={state.skillSynonyms}
              pendingSkillRequests={state.pendingSkillRequests}
              careerGoals={state.careerGoals}
              learningResources={state.learningResources}
              reports={state.reports}
              onToggleStudentVerified={handleToggleStudentVerified}
              onUpdateStudent={handleAdminUpdateStudent}
              onDeleteStudent={handleAdminDeleteStudent}
              onApproveCompany={handleApproveCompany}
              onRejectCompany={handleRejectCompany}
              onToggleCompanyStatus={handleToggleCompanyStatus}
              onUpdateCompany={handleUpdateCompany}
              onDeleteCompany={handleAdminDeleteCompany}
              onToggleInternshipStatus={handleToggleInternshipStatus}
              onToggleHideInternship={handleToggleHideInternship}
              onUpdateInternship={handleEditInternship}
              onDeleteInternship={handleDeleteInternship}
              onUpdateMatchingSettings={handleUpdateMatchingSettings}
              onAddStandardSkill={handleAddStandardSkill}
              onRemoveStandardSkill={handleRemoveStandardSkill}
              onApproveSkillRequest={handleApproveSkillRequest}
              onDismissSkillRequest={handleDismissSkillRequest}
              onAddSkillSynonym={handleAddSkillSynonym}
              onRemoveSkillSynonym={handleRemoveSkillSynonym}
              onSaveCareerGoal={handleSaveCareerGoal}
              onDeleteCareerGoal={handleDeleteCareerGoal}
              onAddLearningResource={handleAddLearningResource}
              onDeleteLearningResource={handleDeleteLearningResource}
              onResolveReport={handleResolveReport}
              onResetDemo={handleResetDemo}
            />
          )}
        </main>

        <footer className="px-4 sm:px-7 py-4 border-t border-slate-800/90 text-xs text-slate-400 flex flex-col sm:flex-row items-center justify-between gap-2">
          <span>© 2026 InternMatch AI. All rights reserved.</span>
          <a
            href="/api/download-project"
            download="internmatch-ai-website.zip"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-200 hover:bg-slate-800 hover:text-white transition-colors font-medium"
          >
            <Download className="w-3.5 h-3.5 text-indigo-400" />
            Download Website (.zip)
          </a>
        </footer>
      </div>
    </div>
  );
}
