import "dotenv/config";
import express from "express";
import type { Request, Response } from "express";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { GoogleGenAI, Type } from "@google/genai";
import mammoth from "mammoth";
import JSZip from "jszip";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

function createGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === "MY_GEMINI_API_KEY") {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

function getApiErrorPayload(err: unknown): { status: number; message: string } {
  const rawMessage = err instanceof Error ? err.message : String(err);
  if (rawMessage.includes("403") || rawMessage.includes("PERMISSION_DENIED")) {
    return {
      status: 403,
      message: "Gemini API permission denied. Please verify your API key in Settings > Secrets.",
    };
  }
  if (rawMessage.includes("400") || rawMessage.includes("API_KEY_INVALID")) {
    return {
      status: 400,
      message: "Gemini API key is invalid. Please check your key in Settings > Secrets.",
    };
  }
  if (rawMessage.includes("429") || rawMessage.includes("RESOURCE_EXHAUSTED")) {
    return {
      status: 429,
      message: "Gemini API rate or quota limit reached. Please try again shortly.",
    };
  }
  return {
    status: 500,
    message: rawMessage || "Failed to process AI request.",
  };
}

async function startServer() {
  const app = express();
  app.disable("x-powered-by");
  app.use(express.json({ limit: "12mb" }));

  app.get("/api/health", (_req: Request, res: Response) => {
    res.json({ ok: true, aiConfigured: Boolean(createGeminiClient()) });
  });

  app.get("/api/download-project", async (_req: Request, res: Response) => {
    try {
      const zip = new JSZip();
      const rootDir = __dirname;
      const rootFiles = [
        "index.html",
        "package.json",
        "tsconfig.json",
        "vite.config.ts",
        "server.ts",
        ".env.example",
        "metadata.json",
      ];
      const includeDirs = ["src", "backend"];
      const ignoredNames = new Set([
        "node_modules",
        "dist",
        ".git",
        "__pycache__",
        ".venv",
        ".env",
        ".env.local",
      ]);

      for (const fileName of rootFiles) {
        const fullPath = path.join(rootDir, fileName);
        if (fs.existsSync(fullPath) && fs.statSync(fullPath).isFile()) {
          zip.file(fileName, fs.readFileSync(fullPath));
        }
      }

      const addDirToZip = (dirPath: string, zipRelPath: string) => {
        if (!fs.existsSync(dirPath)) return;
        const entries = fs.readdirSync(dirPath, { withFileTypes: true });
        for (const entry of entries) {
          if (ignoredNames.has(entry.name)) continue;
          const fullEntryPath = path.join(dirPath, entry.name);
          const relEntryPath = `${zipRelPath}/${entry.name}`;
          if (entry.isDirectory()) {
            addDirToZip(fullEntryPath, relEntryPath);
          } else if (entry.isFile()) {
            zip.file(relEntryPath, fs.readFileSync(fullEntryPath));
          }
        }
      };

      for (const dirName of includeDirs) {
        addDirToZip(path.join(rootDir, dirName), dirName);
      }

      const zipBuffer = await zip.generateAsync({
        type: "nodebuffer",
        compression: "DEFLATE",
        compressionOptions: { level: 6 },
      });

      res.setHeader("Content-Type", "application/zip");
      res.setHeader(
        "Content-Disposition",
        'attachment; filename="internmatch-ai-website.zip"'
      );
      res.send(zipBuffer);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to generate project zip.";
      res.status(500).json({ error: message });
    }
  });

  app.post("/api/resume/parse", async (req: Request, res: Response) => {
    try {
      const ai = createGeminiClient();
      if (!ai) {
        res.status(503).json({
          error: "Gemini API key is not configured. Add GEMINI_API_KEY in Settings > Secrets to enable AI resume extraction.",
        });
        return;
      }

      const {
        fileName,
        mimeType,
        base64Data,
        coverLetterText,
        currentSkills,
      } = req.body as {
        fileName?: string;
        mimeType?: string;
        base64Data?: string;
        coverLetterText?: string;
        currentSkills?: string[];
      };

      const safeCoverLetter = typeof coverLetterText === "string" ? coverLetterText.slice(0, 12000).trim() : "";
      const safeFileName = typeof fileName === "string" ? fileName.slice(0, 200) : "";
      const safeCurrentSkills = Array.isArray(currentSkills)
        ? currentSkills.filter((s): s is string => typeof s === "string").slice(0, 30)
        : [];

      if (!base64Data && !safeCoverLetter) {
        res.status(400).json({ error: "Please attach a resume file (PDF, DOCX, or TXT) or paste cover letter / resume text." });
        return;
      }

      const parts: Array<{ text?: string; inlineData?: { mimeType: string; data: string } }> = [];

      if (typeof base64Data === "string" && base64Data.length > 0) {
        const cleanBase64 = base64Data.includes(",") ? base64Data.split(",")[1] : base64Data;
        const buffer = Buffer.from(cleanBase64, "base64");
        if (buffer.byteLength > MAX_UPLOAD_BYTES) {
          res.status(413).json({ error: "Resume file exceeds the 5 MB size limit." });
          return;
        }

        const lowerName = safeFileName.toLowerCase();
        const isPdf = mimeType === "application/pdf" || lowerName.endsWith(".pdf");
        const isDocx =
          mimeType === "application/vnd.openxmlformats-officedocument.wordprocessingml.document" ||
          lowerName.endsWith(".docx");
        const isPlainText =
          mimeType === "text/plain" ||
          mimeType === "text/markdown" ||
          lowerName.endsWith(".txt") ||
          lowerName.endsWith(".md");

        if (isPdf) {
          parts.push({
            inlineData: {
              mimeType: "application/pdf",
              data: cleanBase64,
            },
          });
        } else if (isDocx) {
          const result = await mammoth.extractRawText({ buffer });
          const extractedDocText = result.value?.trim();
          if (!extractedDocText) {
            res.status(400).json({ error: "Could not read text from the uploaded Word (.docx) file." });
            return;
          }
          parts.push({
            text: `Uploaded Word Resume (${safeFileName}):\n${extractedDocText.slice(0, 24000)}`,
          });
        } else if (isPlainText) {
          parts.push({
            text: `Uploaded Text Resume (${safeFileName}):\n${buffer.toString("utf8").slice(0, 24000)}`,
          });
        } else {
          res.status(400).json({
            error: "Unsupported resume format. Please upload a PDF, Word (.docx), or plain text (.txt/.md) file.",
          });
          return;
        }
      }

      if (safeCoverLetter) {
        parts.push({
          text: `Student Cover Letter / Additional Notes:\n${safeCoverLetter}`,
        });
      }

      parts.push({
        text: `Analyze this student's resume and/or cover letter for an internship matchmaking platform.
Existing profile skills: ${safeCurrentSkills.join(", ") || "None listed yet"}.
Extract normalized technical and domain skills, experience entries, certifications, project highlights, a suggested career goal, and 3 concrete CV improvement tips to strengthen employability.`,
      });

      const response = await ai.models.generateContent({
        model: "gemini-4-hydrogen",
        contents: { parts },
        config: {
          systemInstruction:
            "You are an expert NLP resume parser and university career advisor. Return concise, accurate, structured JSON strictly grounded in the provided document.",
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              extractedSkills: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: "Normalized technical and domain skills found in the resume or cover letter (e.g. Python, React, SQL, Machine Learning).",
              },
              experience: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: "Concise bullet summaries of internships, lab work, or work experience.",
              },
              certifications: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: "Courses, certificates, or credentials found in the document.",
              },
              projects: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: "Notable academic or personal projects found in the document.",
              },
              suggestedCareerGoal: {
                type: Type.STRING,
                description: "Best-fitting target career role such as Machine Learning Engineer, Frontend Web Developer, Full-Stack Engineer, or Data Analyst.",
              },
              cvFeedback: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: "3 specific, actionable improvements to make the student's CV stronger for recruiters.",
              },
            },
            required: [
              "extractedSkills",
              "experience",
              "certifications",
              "projects",
              "suggestedCareerGoal",
              "cvFeedback",
            ],
          },
        },
      });

      const parsed = JSON.parse((response.text ?? "{}").trim());
      res.json(parsed);
    } catch (err) {
      const payload = getApiErrorPayload(err);
      res.status(payload.status).json({ error: payload.message });
    }
  });

  app.post("/api/recommendations/explain", async (req: Request, res: Response) => {
    try {
      const ai = createGeminiClient();
      if (!ai) {
        res.status(503).json({
          error: "Gemini API key is not configured. Add GEMINI_API_KEY in Settings > Secrets for AI career guidance.",
        });
        return;
      }

      const { student, internships, appliedTitles } = req.body as {
        student?: {
          name?: string;
          department?: string;
          cgpa?: number;
          skills?: string[];
          interests?: string[];
          careerGoal?: string;
        };
        internships?: Array<{
          id: string;
          title: string;
          companyName: string;
          requiredSkills: string[];
          matchScore: number;
          missingSkills: string[];
        }>;
        appliedTitles?: string[];
      };

      if (!student || !Array.isArray(internships)) {
        res.status(400).json({ error: "Invalid student or internships payload." });
        return;
      }

      const prompt = `Student Profile:
- Name: ${String(student.name ?? "Student").slice(0, 80)}
- Department: ${String(student.department ?? "CSE").slice(0, 60)}
- CGPA: ${Number(student.cgpa ?? 0).toFixed(2)}
- Skills: ${(student.skills ?? []).slice(0, 20).join(", ")}
- Interests: ${(student.interests ?? []).slice(0, 10).join(", ")}
- Career Goal: ${String(student.careerGoal ?? "Software & AI").slice(0, 100)}
- Previous Applications: ${(appliedTitles ?? []).slice(0, 10).join(", ") || "None yet"}

Top Matched Internships:
${internships
  .slice(0, 5)
  .map(
    (item) =>
      `- [${item.id}] ${item.title} at ${item.companyName} (Match: ${item.matchScore}%, Required: ${item.requiredSkills.join(", ")}, Missing: ${item.missingSkills.join(", ") || "None"})`
  )
  .join("\n")}

Generate personalized career recommendation insights based on skills, CGPA, previous applications, interests, and career goals.`;

      const response = await ai.models.generateContent({
        model: "gemini-4-hydrogen",
        contents: prompt,
        config: {
          systemInstruction:
            "You are an AI Internship & Career Advisor. Give concise, practical, data-grounded advice tailored to the student's actual skills, CGPA, interests, and applications.",
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              headline: {
                type: Type.STRING,
                description: "1-sentence tailored career recommendation summary.",
              },
              topMatchReason: {
                type: Type.STRING,
                description: "Why the top recommended internship fits the student's skills, CGPA, and interests.",
              },
              prioritySkillToLearn: {
                type: Type.STRING,
                description: "The single highest-impact missing skill to learn next and why.",
              },
              nextSteps: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: "3 concise action items for improving employability and winning interviews.",
              },
            },
            required: ["headline", "topMatchReason", "prioritySkillToLearn", "nextSteps"],
          },
        },
      });

      const parsed = JSON.parse((response.text ?? "{}").trim());
      res.json(parsed);
    } catch (err) {
      const payload = getApiErrorPayload(err);
      res.status(payload.status).json({ error: payload.message });
    }
  });

  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, "dist");
    app.use(express.static(distDir));
    app.get("*", (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
