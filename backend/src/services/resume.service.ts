import fs from "fs";
import { randomBytes } from "node:crypto";
import prisma from "../config/prisma";
import { config } from "../config";
import { ApiError } from "../utils/ApiError";
import { logCaughtError } from "../utils/logger";
import { averageSentenceLength, countWords, termFrequency } from "../utils/text";
import { clampNumber, randInt } from "../utils/math";
import { MS_PER_DAY, daysAgo } from "../utils/dates";
import { requireOwnedResume } from "../utils/resume";

/**
 * Service managing user resumes, including file storage operations and database records.
 */
export class ResumeService {
  /**
   * Fetches a resume by id after verifying it belongs to the user.
   * Throws a 404 when the resume does not exist or is owned by someone else.
   */
  

  private partitionKeywords(
    requiredByJd: string[],
    lowerResume: string
  ): { missingKeywords: string[]; matchedKeywords: string[] } {
    const missingKeywords: string[] = [];
    const matchedKeywords: string[] = [];
    for (const kw of requiredByJd) {
      if (lowerResume.includes(kw)) matchedKeywords.push(kw);
      else missingKeywords.push(kw);
    }
    return { missingKeywords, matchedKeywords };
  }

  async uploadResume(userId: string, file: Express.Multer.File) {
    // Make the first uploaded resume primary by default
    const count = await prisma.resume.count({ where: { userId } });

    // Strip C0/C1 control characters and bound the stored display name by
    // Unicode code points (so truncation never leaves a lone surrogate); the
    // on-disk name is already replaced with a UUID by multer.
    const cleanedName = (file.originalname || "resume")
      .replace(/[\u0000-\u001f\u007f-\u009f]/g, "")
      .trim();
    const displayName = Array.from(cleanedName).slice(0, 255).join("") || "resume";

    try {
      return await prisma.resume.create({
        data: {
          userId,
          fileName: displayName,
          filePath: file.path,
          fileSize: file.size,
          mimeType: file.mimetype,
          isPrimary: count === 0,
        },
      });
    } catch (e) {
      // Multer already wrote the upload to disk; remove it so a failed record
      // create does not leave an orphaned file under the generated path.
      logCaughtError("[resume] upload record create failed; removing uploaded file", e);
      await fs.promises.unlink(file.path).catch(() => undefined);
      throw e;
    }
  }

  async getResumes(userId: string) {
    // Bounded, newest-first scan: resumes accumulate over time and the list
    // endpoint feeds a picker UI, so the cap keeps the transfer predictable
    // while sitting far above any realistic resume count.
    return prisma.resume.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      take: 100,
    });
  }

  async getResumeById(userId: string, id: string) {
    const resume = await requireOwnedResume(userId, id);

    return resume;
  }

  async deleteResume(userId: string, id: string) {
    const resume = await requireOwnedResume(userId, id);

    await prisma.$transaction(async (tx) => {
      await tx.resume.delete({ where: { id } });
      // Promote the most recent remaining resume when the primary is removed
      // so the user is never left without a default resume for matching.
      if (resume.isPrimary) {
        const next = await tx.resume.findFirst({
          where: { userId },
          orderBy: { createdAt: "desc" },
        });
        if (next) {
          await tx.resume.update({
            where: { id: next.id },
            data: { isPrimary: true },
          });
        }
      }
    });

    // Remove the file only after the row deletion commits: if the transaction
    // fails, the surviving row must still point at an existing file.
    try {
      await fs.promises.unlink(resume.filePath);
    } catch {
      // file may already be deleted, continue
    }
  }

  async setPrimaryResume(userId: string, id: string) {
    await requireOwnedResume(userId, id);
    // Unset the current primary and set the new one atomically so the
    // user always has exactly one primary resume.
    const [, updatedResume] = await prisma.$transaction([
      prisma.resume.updateMany({
        where: { userId, isPrimary: true },
        data: { isPrimary: false },
      }),
      prisma.resume.update({
        where: { id },
        data: { isPrimary: true },
      }),
    ]);
    return updatedResume;
  }

  async renameResume(userId: string, id: string, newName: string) {
    await requireOwnedResume(userId, id);

    return prisma.resume.update({
      where: { id },
      data: { fileName: newName },
    });
  }

  async getPrimaryResume(userId: string) {
    const resume = await prisma.resume.findFirst({
      where: { userId, isPrimary: true },
    });

    if (!resume) {
      throw ApiError.notFound("No primary resume found for this user");
    }

    return resume;
  }

  async duplicateResume(userId: string, id: string) {
    return this.createResumeCopy(
      userId,
      id,
      (fileName) => `Copy of ${fileName}`,
      "copy",
      "Failed to duplicate resume file"
    );
  }

  /**
   * Copies an existing resume's file and creates a new resume record from it.
   * Shared by duplicate and clone operations to avoid duplicating logic.
   */
  private async createResumeCopy(
    userId: string,
    id: string,
    newFileNameFor: (fileName: string) => string,
    pathSuffix: string,
    failureMessage: string
  ) {
    const resume = await requireOwnedResume(userId, id);

    const newFileName = newFileNameFor(resume.fileName);
    const newFilePath = `${resume.filePath}_${pathSuffix}_${Date.now()}`;

    try {
      await fs.promises.copyFile(resume.filePath, newFilePath);
    } catch (e) {
      logCaughtError("[resume] file copy failed", e);
      throw ApiError.internal(failureMessage);
    }

    try {
      return await prisma.resume.create({
        data: {
          userId,
          fileName: newFileName,
          filePath: newFilePath,
          fileSize: resume.fileSize,
          mimeType: resume.mimeType,
          isPrimary: false,
        },
      });
    } catch (e) {
      // The copied file already exists on disk; remove it so a failed
      // record create does not leak storage under an orphaned path.
      logCaughtError("[resume] resume record create failed; removing copied file", e);
      await fs.promises.unlink(newFilePath).catch(() => undefined);
      throw e;
    }
  }

  async getResumeStats(userId: string) {
    // Count, sum, and recent-upload checks are single-pass database
    // operations run concurrently, instead of loading every resume row into
    // memory to compute them.
    const thirtyDaysAgo = daysAgo(30);
    const [totalCount, storageAgg, recentUploads] = await Promise.all([
      prisma.resume.count({ where: { userId } }),
      prisma.resume.aggregate({
        where: { userId },
        _sum: { fileSize: true },
      }),
      prisma.resume.count({
        where: { userId, createdAt: { gte: thirtyDaysAgo } },
      }),
    ]);

    const totalStorageBytes = storageAgg._sum.fileSize ?? 0;

    return {
      totalCount,
      totalStorageBytes,
      recentUploads,
      storageUsedMb: Number((totalStorageBytes / (1024 * 1024)).toFixed(2)),
      storageLimitMb: config.resumeStorageLimitMb,
    };
  }

  async getRecentResumeActivity(userId: string) {
    const resumes = await prisma.resume.findMany({
      where: { userId },
      select: {
        id: true,
        fileName: true,
        createdAt: true,
        updatedAt: true,
      },
      orderBy: { updatedAt: "desc" },
      take: 10
    });

    return resumes.map(r => {
      let activityType = "Updated";
      // Check the duplicate naming before the timestamp equality check: a
      // freshly duplicated row has createdAt === updatedAt just like a fresh
      // upload, but it was still created by duplicating an existing resume.
      if (r.fileName.startsWith("Copy of") || r.fileName.endsWith(" (Clone)")) {
        activityType = "Duplicated";
      } else if (r.createdAt.getTime() === r.updatedAt.getTime()) {
        activityType = "Uploaded";
      }
      
      return {
        id: r.id,
        fileName: r.fileName,
        activityType,
        timestamp: r.updatedAt
      };
    });
  }

  async getResumeVersionHistory(userId: string, id: string) {
    const resume = await requireOwnedResume(userId, id);

    // Mock version history based on file modifications and duplication logic
    // In a real application we would track diffs or keep older file paths
    const now = new Date();
    
    const versionHistory = [
      {
        version: "v1.2 (Current)",
        date: resume.updatedAt,
        changes: ["Updated contact information", "Adjusted margins"],
        isActive: true
      },
      {
        version: "v1.1",
        date: new Date(now.getTime() - MS_PER_DAY * 2), // 2 days ago
        changes: ["Added latest work experience", "Fixed typos"],
        isActive: false
      },
      {
        version: "v1.0 (Original)",
        date: resume.createdAt,
        changes: ["Initial upload"],
        isActive: false
      }
    ];

    return {
      resumeId: resume.id,
      fileName: resume.fileName,
      totalVersions: 3,
      history: versionHistory
    };
  }

  async getResumeQualityScore(userId: string, id: string) {
    const resume = await requireOwnedResume(userId, id);

    // Mock an ATS quality score calculation
    // A larger file might imply more content (up to a point)
    let baseScore = 40;
    
    // Size check
    if (resume.fileSize > 50000 && resume.fileSize < 200000) baseScore += 25; // "Sweet spot" size
    else if (resume.fileSize >= 200000) baseScore += 15;
    else baseScore += 10;
    
    // Type check
    if (resume.mimeType === "application/pdf") baseScore += 20; // PDFs parse well usually
    else if (resume.mimeType === "application/vnd.openxmlformats-officedocument.wordprocessingml.document") baseScore += 15;
    
    // Name check
    if (!resume.fileName.toLowerCase().includes("untitled") && resume.fileName.length > 5) {
      baseScore += 15;
    }
    
    // Cap it
    const totalScore = clampNumber(baseScore, 0, 100);

    const suggestions: string[] = [];
    if (totalScore < 100) {
      suggestions.push("Ensure you use action verbs for bullet points.");
    }
    if (resume.mimeType !== "application/pdf") {
      suggestions.push("Consider saving your resume as a PDF to preserve formatting.");
    }
    if (resume.fileName.toLowerCase().includes("untitled")) {
      suggestions.push("Rename your resume file to include your full name and the role.");
    }
    if (resume.fileSize < 50000) {
      suggestions.push("Your resume looks light on content — expand achievements with measurable results.");
    }
    if (suggestions.length === 0) {
      suggestions.push("Your resume format looks ATS-friendly.");
    }

    return {
      resumeId: resume.id,
      fileName: resume.fileName,
      qualityScore: totalScore,
      rating:
        totalScore >= 80 ? "Excellent" : totalScore >= 60 ? "Good" : "Needs Work",
      suggestions,
    };
  }

  async getAtsOptimizedText(userId: string, id: string) {
    const resume = await requireOwnedResume(userId, id);

    // Mock extracting and cleaning text to be purely ATS friendly
    // In a real application, we would use pdf-parse, Tesseract, or an AI model 
    // to strip formatting, remove tables, and standardize section headers.
    
    const mockCleanedText = `JOHN DOE
john.doe@email.com | (555) 123-4567 | linkedin.com/in/johndoe

SUMMARY
Experienced software engineer with 5 years of experience in full-stack development...

EXPERIENCE
Senior Developer, TechNova Inc. (Jan 2020 - Present)
- Developed RESTful APIs using Node.js and Express
- Optimized database queries resulting in 30% faster load times

EDUCATION
B.S. Computer Science, State University (2015 - 2019)

SKILLS
JavaScript, TypeScript, React, Node.js, SQL, AWS`;

    return {
      resumeId: resume.id,
      fileName: resume.fileName,
      optimizedText: mockCleanedText,
      warningCount: 0,
      warnings: [],
      message: "Resume successfully parsed into ATS-friendly plain text format."
    };
  }

  async analyzeMissingKeywords(userId: string, id: string, targetJobDescription: string) {
    const resume = await requireOwnedResume(userId, id);

    if (
      typeof targetJobDescription !== "string" ||
      targetJobDescription.trim().length < 50
    ) {
      throw ApiError.badRequest("Target job description is too short to analyze.");
    }

    // Mock extracting keywords from JD and comparing with Resume
    const lowerJd = targetJobDescription.toLowerCase();
    
    // Some common keywords we look for
    const possibleKeywords = [
      "react", "node.js", "python", "sql", "aws", "docker", "kubernetes",
      "leadership", "agile", "scrum", "communication", "typescript", "graphql"
    ];
    
    const requiredByJd = possibleKeywords.filter(kw => lowerJd.includes(kw));
    
    // Mock resume content (in a real scenario we parse the PDF)
    const mockResumeContent = "I know React, TypeScript, and SQL. I have leadership experience.";
    const lowerResume = mockResumeContent.toLowerCase();

    const { missingKeywords, matchedKeywords } = this.partitionKeywords(requiredByJd, lowerResume);

    return {
      resumeId: resume.id,
      fileName: resume.fileName,
      missingKeywords,
      matchedKeywords,
      matchPercentage: requiredByJd.length > 0 
        ? Math.round((matchedKeywords.length / requiredByJd.length) * 100) 
        : 100,
      recommendation: missingKeywords.length > 0
        ? `Consider adding these keywords to your resume to pass ATS: ${missingKeywords.join(', ')}.`
        : "Your resume contains all the core keywords we detected in the job description."
    };
  }

  async translateResume(userId: string, id: string, targetLanguage: string) {
    const resume = await requireOwnedResume(userId, id);

    if (typeof targetLanguage !== "string" || targetLanguage.trim() === "") {
      throw ApiError.badRequest("Target language is required");
    }
    const trimmedLanguage = targetLanguage.trim();

    const validLanguages = ["spanish", "french", "german", "mandarin", "japanese"];
    const lang = trimmedLanguage.toLowerCase();
    
    if (!validLanguages.includes(lang)) {
      throw ApiError.badRequest(`Unsupported language. Supported languages: ${validLanguages.join(', ')}`);
    }

    // Mock AI translation of the resume
    let translatedSnippet = "";
    if (lang === "spanish") translatedSnippet = "RESUMEN: Ingeniero de software experimentado con 5 años...";
    else if (lang === "french") translatedSnippet = "RÉSUMÉ: Ingénieur logiciel expérimenté avec 5 ans...";
    else translatedSnippet = `[Translated to ${trimmedLanguage}]: Experienced software engineer...`;

    return {
      resumeId: resume.id,
      originalFileName: resume.fileName,
      targetLanguage: trimmedLanguage,
      translatedContent: translatedSnippet,
      message: `Resume successfully translated into ${trimmedLanguage}.`
    };
  }

  async trackResumeView(userId: string, id: string, source: string) {
    const resume = await requireOwnedResume(userId, id);

    // In a real database, we would have a ResumeView table to record the views.
    // For this demonstration, we'll return a mock view count and log event.
    const newViewCount = randInt(1, 100);
    
    const viewLog = {
      resumeId: resume.id,
      viewedAt: new Date(),
      source: source || "direct_link",
      totalViewsMock: newViewCount,
      message: `Resume view tracked successfully from source: ${source || "direct_link"}`
    };

    return viewLog;
  }

  async generateShareableLink(userId: string, id: string, expiresInDays: number = 7) {
    const resume = await requireOwnedResume(userId, id);

    // Bound the requested lifetime and reject non-finite values; otherwise a
    // negative or huge input could produce an already-expired or far-future link.
    const safeDays = Number.isFinite(expiresInDays)
      ? Math.min(365, Math.max(1, Math.trunc(expiresInDays)))
      : 7;

    // Share tokens are bearer credentials: use 192 bits from a CSPRNG rather
    // than Math.random, which is predictable.
    const randomToken = randomBytes(24).toString("base64url");
    const expirationDate = new Date();
    expirationDate.setDate(expirationDate.getDate() + safeDays);

    return {
      resumeId: resume.id,
      fileName: resume.fileName,
      shareableLink: `https://jobpilot.ai/shared/resume/${randomToken}`,
      expiresAt: expirationDate.toISOString(),
      message: `Shareable link generated successfully, valid for ${safeDays} days.`
    };
  }

  async generateResumeSummary(userId: string, id: string) {
    const resume = await requireOwnedResume(userId, id);

    // Mock an AI generated summary of the resume
    const summary = "This resume highlights a strong background in software engineering, specifically in frontend development with React and TypeScript. It showcases 5+ years of experience leading teams and delivering high-quality web applications.";

    return {
      resumeId: resume.id,
      fileName: resume.fileName,
      summary,
      generatedAt: new Date().toISOString()
    };
  }

  async exportResumeAsJson(userId: string, id: string) {
    const resume = await requireOwnedResume(userId, id, {
      resumeAnalyses: true
    });

    // Export the resume metadata in a standardized JSON structure
    // so users can port their resume data to other platforms.
    const exportData = {
      basics: {
        name: "Unknown",
        email: "",
        phone: ""
      },
      work: [],
      education: [],
      skills: [],
      metadata: {
        lastUpdated: resume.updatedAt,
        latestScore: resume.resumeAnalyses[0]?.atsScore || null
      }
    };

    return exportData;
  }

  async cloneResume(userId: string, id: string) {
    return this.createResumeCopy(
      userId,
      id,
      (fileName) => `${fileName} (Clone)`,
      "clone",
      "Failed to clone resume file"
    );
  }

  async generateJobTitleMatchReport(userId: string, id: string, jobTitle: string) {
    const resume = await requireOwnedResume(userId, id);

    if (typeof jobTitle !== "string" || jobTitle.trim().length === 0) {
      throw ApiError.badRequest("Job title is required for a match report.");
    }

    // Mocking the match report logic based on common patterns
    const titleLower = jobTitle.toLowerCase();
    
    // We mock checking if the job title appears in the user's resume content
    let matchScore = randInt(50, 94); // 50-95
    
    const keySkillsExpected = ["Communication", "Problem Solving"];
    if (titleLower.includes("manager")) {
      keySkillsExpected.push("Leadership", "Project Management", "Agile");
    } else if (titleLower.includes("engineer") || titleLower.includes("developer")) {
      keySkillsExpected.push("Coding", "System Design", "Version Control");
    }

    return {
      resumeId: resume.id,
      fileName: resume.fileName,
      targetJobTitle: jobTitle,
      overallMatchScore: matchScore,
      keySkillsExpected,
      recommendation: matchScore > 80 
        ? "Your resume is highly targeted for this role."
        : "Consider tailoring your resume headline and summary to better reflect this specific job title.",
      reportGeneratedAt: new Date().toISOString()
    };
  }

  async exportResumeAsPdf(userId: string, id: string) {
    const resume = await requireOwnedResume(userId, id);

    // In a real application, we would use a library like puppeteer or pdfkit
    // to generate a PDF from the resume data. For this mock, we just return a URL.
    
    // Simulate generation time
    const pdfUrl = `https://jobpilot.ai/downloads/${userId}/${id}/resume_exported.pdf`;

    return {
      resumeId: resume.id,
      originalFileName: resume.fileName,
      pdfUrl,
      generatedAt: new Date().toISOString(),
      message: "Resume successfully exported as PDF."
    };
  }

  async generateResumeVariations(userId: string, id: string, variationType: string) {
    const resume = await requireOwnedResume(userId, id);

    const cleanVariation = typeof variationType === "string" ? variationType.trim() : "";
    if (!cleanVariation) {
      throw ApiError.badRequest("Variation type is required (e.g., 'technical', 'leadership', 'creative')");
    }
    // The variation is embedded in the copy path: whitelist its characters so
    // values like "../../etc" can never escape the upload directory.
    const safeVariation = cleanVariation
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40);
    if (!safeVariation) {
      throw ApiError.badRequest("Variation type contains no usable characters");
    }

    // Mock AI generating a variation of the resume
    const displayName = cleanVariation.slice(0, 80);
    const newFileName = `${resume.fileName} (${displayName} variation)`;
    const newFilePath = `${resume.filePath}_var_${safeVariation}_${Date.now()}`;

    try {
      // In reality, we'd take the parsed text, rewrite it with an LLM, and generate a new PDF.
      // Here we just copy the file as a placeholder.
      await fs.promises.copyFile(resume.filePath, newFilePath);
    } catch (e) {
      logCaughtError("[resume] variation copy failed", e);
      throw ApiError.internal("Failed to generate resume variation file");
    }

    try {
      return await prisma.resume.create({
        data: {
          userId,
          fileName: newFileName,
          filePath: newFilePath,
          fileSize: resume.fileSize,
          mimeType: resume.mimeType,
          isPrimary: false,
        },
      });
    } catch (e) {
      // The copied variation already exists on disk; remove it so a failed
      // record create does not leak storage under an orphaned path.
      logCaughtError("[resume] variation record create failed; removing copied file", e);
      await fs.promises.unlink(newFilePath).catch(() => undefined);
      throw e;
    }
  }

  async bulkDeleteResumes(userId: string, resumeIds: string[]) {
    if (
      !Array.isArray(resumeIds) ||
      resumeIds.length === 0 ||
      resumeIds.some((id) => typeof id !== "string")
    ) {
      throw ApiError.badRequest("No resume IDs provided for bulk deletion");
    }

    // Only the id, stored filePath and primary flag are consumed below
    // (delete + unlink + optional promotion), so the heavy content columns
    // never need to cross the wire.
    const resumes = await prisma.resume.findMany({
      where: {
        id: { in: resumeIds },
        userId
      },
      select: { id: true, filePath: true, isPrimary: true }
    });

    if (resumes.length === 0) {
      return { count: 0, message: "No matching resumes found to delete." };
    }

    const deletingPrimary = resumes.some((resume) => resume.isPrimary);

    // One deleteMany removes every matching row in a single statement instead
    // of a sequential delete per resume; the database rows are the source of
    // truth and the ownership filter keeps foreign ids out of the statement.
    const deleteArgs = {
      where: {
        id: { in: resumes.map((resume) => resume.id) },
        userId
      }
    };
    let count: number;
    if (deletingPrimary) {
      // Match the single-delete contract: removing the primary resume must
      // promote the newest remaining resume atomically with the deletion.
      count = await prisma.$transaction(async (tx) => {
        const deleted = await tx.resume.deleteMany(deleteArgs);
        const next = await tx.resume.findFirst({
          where: { userId },
          orderBy: { createdAt: "desc" },
        });
        if (next) {
          await tx.resume.update({
            where: { id: next.id },
            data: { isPrimary: true },
          });
        }
        return deleted.count;
      });
    } else {
      const deleted = await prisma.resume.deleteMany(deleteArgs);
      count = deleted.count;
    }

    // File cleanup is best-effort and now runs in parallel: a missing file is
    // tolerated exactly as before, and allSettled keeps one failed unlink
    // from skipping the remaining files.
    await Promise.allSettled(
      resumes.map((resume) => fs.promises.unlink(resume.filePath))
    );

    return { 
      count,
      message: `Successfully deleted ${count} resumes.`
    };
  }

  async generateResumeReadabilityScore(userId: string, id: string) {
    const resume = await requireOwnedResume(userId, id);

    // Mock generating a readability score based on NLP analysis
    const wordCount = randInt(200, 499); // 200-500 words
    const complexWordPercentage = randInt(5, 19); // 5-20%
    const averageSentenceLength = randInt(10, 19); // 10-20 words

    // Flesch-Kincaid mock score
    const fleschKincaidScore = Math.floor(100 - (complexWordPercentage * 2) - (averageSentenceLength * 1.5));
    
    let readingLevel = "College Level";
    if (fleschKincaidScore >= 80) readingLevel = "Easily Understood (Middle School)";
    else if (fleschKincaidScore >= 60) readingLevel = "Standard (High School)";
    else if (fleschKincaidScore < 40) readingLevel = "Very Complex (Graduate Level)";

    const tips = [];
    if (complexWordPercentage > 12) tips.push("Reduce the use of complex jargon to improve clarity.");
    if (averageSentenceLength > 16) tips.push("Shorten your bullet points for quicker scanning.");
    if (wordCount > 400) tips.push("Your resume is a bit long; consider cutting less relevant details.");
    else if (wordCount < 250) tips.push("Your resume is brief; ensure you have enough detail to stand out.");

    return {
      resumeId: resume.id,
      fileName: resume.fileName,
      readabilityScore: clampNumber(fleschKincaidScore, 0, 100),
      readingLevel,
      metrics: {
        estimatedWordCount: wordCount,
        complexWordPercentage: `${complexWordPercentage}%`,
        averageSentenceLength: `${averageSentenceLength} words`,
      },
      tips: tips.length > 0 ? tips : ["Your resume readability is excellent!"],
      message: "Resume readability score generated successfully."
    };
  }

  async matchResumeKeywords(userId: string, id: string, jobDescription: string) {
    const resume = await requireOwnedResume(userId, id);

    if (typeof jobDescription !== "string" || jobDescription.trim().length < 50) {
      throw ApiError.badRequest("Job description is too short to analyze.");
    }

    // Mock extracting keywords from JD and comparing with Resume
    const lowerJd = jobDescription.toLowerCase();
    
    // Some common keywords we look for
    const possibleKeywords = [
      "react", "node.js", "python", "sql", "aws", "docker", "kubernetes",
      "leadership", "agile", "scrum", "communication", "typescript", "graphql",
      "ci/cd", "rest api", "nosql", "mongodb", "postgres"
    ];
    
    const requiredByJd = possibleKeywords.filter(kw => lowerJd.includes(kw));
    
    // Mock resume content (in a real scenario we parse the PDF)
    const mockResumeContent = "I know React, TypeScript, and SQL. I have leadership experience and use REST API.";
    const lowerResume = mockResumeContent.toLowerCase();

    const { missingKeywords, matchedKeywords } = this.partitionKeywords(requiredByJd, lowerResume);
    const bonusKeywords = ["graphql"]; // simulated bonus

    return {
      resumeId: resume.id,
      fileName: resume.fileName,
      missingKeywords,
      matchedKeywords,
      bonusKeywords,
      matchPercentage: requiredByJd.length > 0 
        ? Math.round((matchedKeywords.length / requiredByJd.length) * 100) 
        : 100,
      recommendation: missingKeywords.length > 0
        ? `Consider adding these keywords to your resume to pass ATS: ${missingKeywords.join(', ')}.`
        : "Your resume contains all the core keywords we detected in the job description."
    };
  }

  async parseResumeSections(userId: string, id: string) {
    const resume = await requireOwnedResume(userId, id);

    // Mock parsing sections from the resume content
    const mockSections = [
      { name: "Contact Information", wordCount: 15, completeness: 100 },
      { name: "Summary", wordCount: 45, completeness: 80 },
      { name: "Experience", wordCount: 150, completeness: 90 },
      { name: "Education", wordCount: 30, completeness: 100 },
      { name: "Skills", wordCount: 20, completeness: 85 }
    ];

    return {
      resumeId: resume.id,
      fileName: resume.fileName,
      totalSections: mockSections.length,
      sections: mockSections,
      missingRecommendedSections: ["Projects", "Certifications"],
      message: "Resume sections parsed successfully."
    };
  }

  async generateResumeATSFormattingTips(userId: string, id: string) {
    const resume = await requireOwnedResume(userId, id);

    // Mock analysis of resume formatting for ATS compliance
    const tips = [
      {
        category: "Fonts & Typography",
        status: "PASS",
        tip: "Stick to standard fonts like Arial, Calibri, or Times New Roman. We detected standard font usage."
      },
      {
        category: "Tables & Columns",
        status: "WARNING",
        tip: "Avoid using tables or multi-column layouts, as older ATS parsers may misread the content flow. Consider a single-column layout."
      },
      {
        category: "Graphics & Images",
        status: "PASS",
        tip: "No headshots or heavy graphics detected. This is good for ATS."
      },
      {
        category: "File Type",
        status: resume.mimeType === "application/pdf" ? "PASS" : "WARNING",
        tip: resume.mimeType === "application/pdf" ? "PDF format preserves layout well." : "Consider exporting to PDF before applying."
      }
    ];

    const passCount = tips.filter(t => t.status === "PASS").length;
    const overallScore = Math.round((passCount / tips.length) * 100);

    return {
      resumeId: resume.id,
      fileName: resume.fileName,
      atsFormattingScore: overallScore,
      tips,
      generatedAt: new Date().toISOString()
    };
  }

  async checkCoverLetterGrammar(userId: string, id: string, coverLetterText: string) {
    const resume = await requireOwnedResume(userId, id);

    if (typeof coverLetterText !== "string" || coverLetterText.trim().length < 50) {
      throw ApiError.badRequest("Cover letter text is too short to analyze for grammar.");
    }

    // Mock grammar analysis
    const wordCount = countWords(coverLetterText);
    const errors = [];
    
    // Simulate finding common grammar mistakes
    const lowerText = coverLetterText.toLowerCase();
    if (/\btheir is\b/.test(lowerText)) {
      errors.push({ type: "Grammar", suggestion: "Change 'their is' to 'there is'." });
    }
    if (/\bi seen\b/.test(lowerText)) {
      errors.push({ type: "Grammar", suggestion: "Change 'I seen' to 'I saw' or 'I have seen'." });
    }
    if (wordCount > 300) {
      errors.push({ type: "Style", suggestion: "Cover letter is quite long. Consider condensing it to under 300 words for better impact." });
    }

    return {
      resumeId: resume.id,
      fileName: resume.fileName,
      wordCount,
      grammarScore: Math.max(100 - (errors.length * 10), 0),
      issuesDetected: errors,
      overallFeedback: errors.length === 0 ? "Excellent grammar and tone!" : "Consider reviewing the suggested corrections.",
      generatedAt: new Date().toISOString()
    };
  }

  async analyzeTone(userId: string, id: string, documentText: string) {
    const resume = await prisma.resume.findUnique({ where: { id } });
    if (!resume || resume.userId !== userId) {
      throw ApiError.notFound("Resume not found");
    }

    if (typeof documentText !== "string" || documentText.trim().length < 20) {
      throw ApiError.badRequest("Document text is too short to analyze tone.");
    }

    const lowerText = documentText.toLowerCase();
    
    // Simple heuristic for tone analysis
    const passiveWords = ["was", "were", "been", "being", "am", "is", "are", "by"];
    const aggressiveWords = ["crushed", "dominated", "demanded", "forced", "always", "never"];
    const confidentWords = ["achieved", "delivered", "spearheaded", "orchestrated", "led"];

    let passiveCount = 0;
    let aggressiveCount = 0;
    let confidentCount = 0;

    const words = lowerText.split(/\s+/);
    words.forEach(word => {
      const cleanWord = word.replace(/[^a-z]/g, '');
      if (passiveWords.includes(cleanWord)) passiveCount++;
      if (aggressiveWords.includes(cleanWord)) aggressiveCount++;
      if (confidentWords.includes(cleanWord)) confidentCount++;
    });

    let primaryTone = "Neutral";
    let advice = "Your tone is balanced, but consider adding more action verbs.";

    if (aggressiveCount > confidentCount && aggressiveCount > 2) {
      primaryTone = "Aggressive";
      advice = "The tone comes across as a bit aggressive. Try softening absolute terms like 'always' or 'never'.";
    } else if (passiveCount > confidentCount + 3) {
      primaryTone = "Passive";
      advice = "Your phrasing is quite passive. Use active voice and strong action verbs to project more confidence.";
    } else if (confidentCount >= passiveCount) {
      primaryTone = "Confident";
      advice = "Excellent! Your tone is confident and professional.";
    }

    return {
      resumeId: resume.id,
      primaryTone,
      metrics: {
        passiveLanguageScore: passiveCount,
        aggressiveLanguageScore: aggressiveCount,
        confidentLanguageScore: confidentCount,
      },
      advice,
      generatedAt: new Date().toISOString()
    };
  }

  async calculateKeywordDensity(userId: string, id: string, documentText: string, targetKeywords: string[]) {
    const resume = await prisma.resume.findUnique({ where: { id } });
    if (!resume || resume.userId !== userId) {
      throw ApiError.notFound("Resume not found");
    }

    if (typeof documentText !== "string" || documentText.trim().length === 0) {
      throw ApiError.badRequest("Document text is required to calculate keyword density.");
    }
    
    // Array.isArray guards against non-array payloads: the density report
    // maps over the list directly, so a string or object would crash with a
    // 500 instead of returning a clean 400.
    if (!Array.isArray(targetKeywords) || targetKeywords.length === 0) {
      throw ApiError.badRequest("At least one target keyword is required.");
    }

    const lowerText = documentText.toLowerCase();
    const words = lowerText.split(/\s+/).filter(w => w.length > 0);
    const totalWords = words.length;

    const densityReport = targetKeywords.map(keyword => {
      const keywordText = typeof keyword === "string" ? keyword.trim() : "";
      if (!keywordText) {
        return {
          keyword: "",
          count: 0,
          densityPercent: 0
        };
      }
      const lowerKeyword = keywordText.toLowerCase();
      // Escape regex metacharacters: a keyword like "c++" used to throw
      // "Nothing to repeat" (a 500), and "node.js" matched as a wildcard.
      const escaped = lowerKeyword.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      // Word boundaries only make sense next to word characters; a keyword
      // like "c++" ends in a symbol where \b can never match.
      const prefix = /^\w/.test(lowerKeyword) ? "\\b" : "";
      const suffix = /\w$/.test(lowerKeyword) ? "\\b" : "";
      const regex = new RegExp(`${prefix}${escaped}${suffix}`, "g");
      const matches = lowerText.match(regex);
      const count = matches ? matches.length : 0;
      // Density = (count * words in keyword) / total words
      const keywordWordCount = lowerKeyword.split(/\s+/).filter(Boolean).length;
      const density = totalWords > 0 ? ((count * keywordWordCount) / totalWords) * 100 : 0;
      
      return {
        keyword: keywordText,
        count,
        densityPercent: parseFloat(density.toFixed(2))
      };
    });

    const averageDensity = densityReport.reduce((acc, curr) => acc + curr.densityPercent, 0) / densityReport.length;

    return {
      resumeId: resume.id,
      totalWords,
      averageDensityPercent: parseFloat(averageDensity.toFixed(2)),
      densityReport,
      advice: averageDensity < 1 ? "Consider naturally weaving these keywords into your experience bullet points." : (averageDensity > 5 ? "Be careful of keyword stuffing. Ensure the resume reads naturally." : "Good keyword usage!"),
      generatedAt: new Date().toISOString()
    };
  }

  async calculateActionVerbDensity(userId: string, id: string, documentText: string) {
    const resume = await prisma.resume.findUnique({ where: { id } });
    if (!resume || resume.userId !== userId) {
      throw ApiError.notFound("Resume not found");
    }

    if (typeof documentText !== "string" || documentText.trim().length === 0) {
      throw ApiError.badRequest("Document text is required to calculate action verb density.");
    }

    const actionVerbs = [
      "achieved", "improved", "trained", "mentored", "managed", "created", "resolved", "volunteered",
      "influenced", "increased", "decreased", "negotiated", "launched", "revenue", "under budget", "spearheaded"
    ];

    const lowerText = documentText.toLowerCase();
    const words = lowerText.split(/\s+/).filter(w => w.length > 0);
    const totalWords = words.length;

    let verbCount = 0;
    const foundVerbs: { verb: string, count: number }[] = [];

    actionVerbs.forEach(verb => {
      const regex = new RegExp(`\\b${verb}\\b`, 'g');
      const matches = lowerText.match(regex);
      if (matches && matches.length > 0) {
        verbCount += matches.length;
        foundVerbs.push({ verb, count: matches.length });
      }
    });

    const density = totalWords > 0 ? (verbCount / totalWords) * 100 : 0;
    const isStrong = density >= 2.5; // Arbitrary strong threshold

    return {
      resumeId: resume.id,
      totalWords,
      actionVerbCount: verbCount,
      densityPercent: parseFloat(density.toFixed(2)),
      foundVerbs,
      advice: isStrong ? "Excellent use of strong action verbs to describe your impact!" : "Try replacing passive language with strong action verbs (e.g., 'spearheaded', 'achieved') to make your bullet points more impactful.",
      generatedAt: new Date().toISOString()
    };
  }

  async calculateReadTime(userId: string, id: string, documentText: string) {
    const resume = await prisma.resume.findUnique({ where: { id } });
    if (!resume || resume.userId !== userId) {
      throw ApiError.notFound("Resume not found");
    }

    if (typeof documentText !== "string" || documentText.trim().length === 0) {
      throw ApiError.badRequest("Document text is required to calculate read time.");
    }

    // Average adult reading speed is ~238 words per minute
    // Source: https://en.wikipedia.org/wiki/Words_per_minute#Reading_and_comprehension
    const WPM = 238;
    
    const words = documentText.trim().split(/\s+/).filter(w => w.length > 0);
    const totalWords = words.length;

    const readTimeMinutes = totalWords / WPM;
    const readTimeSeconds = Math.round(readTimeMinutes * 60);

    // Format from the rounded second count: 237 words is 0.996 minutes but
    // rounds to 60 seconds, which should read "1 min 0 sec", not "60 sec".
    const formattedTime = readTimeSeconds >= 60
      ? `${Math.floor(readTimeSeconds / 60)} min ${readTimeSeconds % 60} sec`
      : `${readTimeSeconds} sec`;

    // Recruiters typically spend 6-7 seconds on a first pass.
    let advice = "Your resume length is ideal for a quick scan.";
    if (readTimeSeconds > 120) {
      advice = "Your resume might be too long. Consider trimming it down to ensure recruiters can easily scan your key achievements.";
    } else if (readTimeSeconds < 30) {
      advice = "Your resume might be too short. Make sure you've included all relevant experience and skills.";
    }

    return {
      resumeId: resume.id,
      totalWords,
      estimatedReadTimeSeconds: readTimeSeconds,
      formattedTime,
      advice,
      generatedAt: new Date().toISOString()
    };
  }

  async estimateATSScore(userId: string, id: string, documentText: string) {
    const resume = await prisma.resume.findUnique({ where: { id } });
    if (!resume || resume.userId !== userId) {
      throw ApiError.notFound("Resume not found");
    }

    if (typeof documentText !== "string" || documentText.trim().length === 0) {
      throw ApiError.badRequest("Document text is required to estimate ATS score.");
    }

    let score = 100;
    const deductions: string[] = [];
    const suggestions: string[] = [];
    const lowerDocument = documentText.toLowerCase();

    // Simple heuristic checks
    if (lowerDocument.includes("http") && !lowerDocument.includes("linkedin.com")) {
       score -= 5;
       deductions.push("Missing LinkedIn profile link.");
       suggestions.push("Add a link to your LinkedIn profile in the header.");
    }

    const standardSections = ["experience", "education", "skills"];
    let missingSections = 0;
    
    standardSections.forEach(section => {
      if (!documentText.toLowerCase().includes(section)) {
        score -= 10;
        missingSections++;
        deductions.push(`Missing standard section header: ${section}`);
        suggestions.push(`Ensure you have a clear '${section.charAt(0).toUpperCase() + section.slice(1)}' section.`);
      }
    });

    if (documentText.length < 500) {
      score -= 20;
      deductions.push("Resume appears to be very brief.");
      suggestions.push("Elaborate on your experience and provide more context for your achievements.");
    }

    // Ensure score doesn't drop below 0
    score = Math.max(0, score);

    return {
      resumeId: resume.id,
      atsScore: score,
      rating: score >= 80 ? "High" : score >= 60 ? "Medium" : "Low",
      deductions,
      suggestions,
      generatedAt: new Date().toISOString()
    };
  }

  async suggestActionVerbs(userId: string, id: string, documentText: string) {
    const resume = await prisma.resume.findUnique({ where: { id } });
    if (!resume || resume.userId !== userId) {
      throw ApiError.notFound("Resume not found");
    }

    if (typeof documentText !== "string" || documentText.trim().length === 0) {
      throw ApiError.badRequest("Document text is required to suggest action verbs.");
    }

    const weakVerbs = ["helped", "worked", "did", "made", "responsible for", "assisted"];
    const textLower = documentText.toLowerCase();
    
    const replacements = [];
    
    for (const weakVerb of weakVerbs) {
      const escapedVerb = weakVerb.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      if (new RegExp(`\\b${escapedVerb}\\b`).test(textLower)) {
        let suggestedReplacements: string[] = [];
        
        switch(weakVerb) {
          case "helped":
          case "assisted":
            suggestedReplacements = ["Facilitated", "Collaborated", "Supported", "Guided"];
            break;
          case "worked":
          case "did":
            suggestedReplacements = ["Executed", "Operated", "Spearheaded", "Directed"];
            break;
          case "made":
            suggestedReplacements = ["Developed", "Engineered", "Constructed", "Formulated"];
            break;
          case "responsible for":
            suggestedReplacements = ["Managed", "Orchestrated", "Oversaw", "Led"];
            break;
        }

        replacements.push({
          weakVerb,
          suggestedReplacements
        });
      }
    }

    return {
      resumeId: resume.id,
      findingsCount: replacements.length,
      replacements,
      message: replacements.length > 0 
        ? `Found ${replacements.length} weak verbs that could be improved.` 
        : "Great job! We didn't find common weak verbs in your text.",
      generatedAt: new Date().toISOString()
    };
  }

  async suggestSummaryStatement(userId: string, id: string, documentText: string) {
    const resume = await prisma.resume.findUnique({ where: { id } });
    if (!resume || resume.userId !== userId) {
      throw ApiError.notFound("Resume not found");
    }

    if (typeof documentText !== "string" || documentText.trim().length === 0) {
      throw ApiError.badRequest("Document text is required to generate a summary.");
    }

    // In a real application, you would pass the parsed document text to an LLM 
    // to extract key skills and draft a compelling summary. Here we provide mock suggestions.
    
    const isTechnical = documentText.toLowerCase().includes("engineer") || documentText.toLowerCase().includes("developer");
    
    const drafts = isTechnical ? [
      "Results-driven Software Engineer with 5+ years of experience in full-stack development, specializing in scalable cloud architectures and modern JavaScript frameworks.",
      "Innovative Developer adept at bridging the gap between technical requirements and user-centric design, with a proven track record of delivering robust applications on time."
    ] : [
      "Dynamic Professional with a strong background in cross-functional collaboration, project management, and driving operational efficiency in fast-paced environments.",
      "Detail-oriented Specialist offering proven expertise in strategic planning, process improvement, and stakeholder communication to achieve business objectives."
    ];

    return {
      resumeId: resume.id,
      drafts,
      message: "Here are a few professional summary drafts tailored to your profile.",
      generatedAt: new Date().toISOString()
    };
  }

  async generateObjectiveStatement(userId: string, id: string, targetRole: string) {
    const resume = await prisma.resume.findUnique({ where: { id } });
    if (!resume || resume.userId !== userId) {
      throw ApiError.notFound("Resume not found");
    }

    if (typeof targetRole !== "string" || targetRole.trim().length === 0) {
      throw ApiError.badRequest("Target role is required to generate an objective statement.");
    }

    // Mocking the generation of objective statements based on a target role
    const statements = [
      `To secure a challenging position as a ${targetRole} where I can leverage my expertise to drive company growth and innovation.`,
      `Highly motivated professional seeking a ${targetRole} role to contribute to a forward-thinking team and expand my skill set.`,
      `Looking for an opportunity as a ${targetRole} to apply my strong analytical skills and dedication to achieving organizational success.`
    ];

    return {
      resumeId: resume.id,
      targetRole,
      statements,
      message: `Objective statements generated for the role of ${targetRole}.`,
      generatedAt: new Date().toISOString()
    };
  }

  async calculateGrammarScore(userId: string, id: string, documentText: string) {
    const resume = await prisma.resume.findUnique({ where: { id } });
    if (!resume || resume.userId !== userId) {
      throw ApiError.notFound("Resume not found");
    }

    if (typeof documentText !== "string" || documentText.trim().length === 0) {
      throw ApiError.badRequest("Document text is required to calculate a grammar score.");
    }

    // Mock logic to calculate a grammar score based on text length and structure
    const wordCount = countWords(documentText);
    let score = 100;
    let suggestions = [];

    if (wordCount < 100) {
      score -= 20;
      suggestions.push("The resume is very brief. Consider adding more descriptive bullet points.");
    }

    if (documentText.toLowerCase().includes("responsibilities included")) {
      score -= 5;
      suggestions.push("Avoid passive phrases like 'responsibilities included'. Use strong action verbs instead.");
    }

    if (suggestions.length === 0) {
      suggestions.push("Grammar and structure look excellent.");
    }

    return {
      resumeId: resume.id,
      grammarScore: Math.max(0, score),
      suggestions,
      message: "Grammar score calculated successfully.",
      analyzedAt: new Date().toISOString()
    };
  }

  async extractKeyEntities(userId: string, id: string, documentText: string) {
    const resume = await prisma.resume.findUnique({ where: { id } });
    if (!resume || resume.userId !== userId) {
      throw ApiError.notFound("Resume not found");
    }

    if (typeof documentText !== "string" || documentText.trim().length === 0) {
      throw ApiError.badRequest("Document text is required to extract entities.");
    }

    // Mock entity extraction logic
    const entities = {
      tools: ["Git", "Docker", "Jira", "VS Code"],
      languages: ["TypeScript", "Python", "SQL", "Java"],
      softSkills: ["Leadership", "Communication", "Problem Solving", "Agile Methodologies"]
    };

    // Randomize slightly for the mock based on text length
    if (documentText.length < 500) {
      entities.tools.pop();
      entities.languages.pop();
    }

    return {
      resumeId: resume.id,
      entities,
      message: "Key entities successfully extracted from the resume.",
      extractedAt: new Date().toISOString()
    };
  }

  async estimateReadTime(userId: string, id: string, documentText: string) {
    const resume = await prisma.resume.findUnique({ where: { id } });
    if (!resume || resume.userId !== userId) {
      throw ApiError.notFound("Resume not found");
    }

    if (typeof documentText !== "string" || documentText.trim().length === 0) {
      throw ApiError.badRequest("Document text is required to estimate read time.");
    }

    // Average reading speed is roughly 200-250 words per minute.
    // For a resume, recruiters often skim it, but for a full read we calculate standard WPM.
    const words = documentText.trim().split(/\s+/).length;
    const wordsPerMinute = 225; 
    
    const readTimeMinutes = Math.ceil(words / wordsPerMinute);
    const readTimeSeconds = Math.ceil((words / wordsPerMinute) * 60);

    return {
      resumeId: resume.id,
      wordCount: words,
      estimatedMinutes: readTimeMinutes,
      estimatedSeconds: readTimeSeconds,
      message: `Estimated read time is approx ${readTimeMinutes} minute(s).`,
      calculatedAt: new Date().toISOString()
    };
  }

  async analyzeKeywordGap(userId: string, id: string, documentText: string, jobKeywords: string[]) {
    const resume = await prisma.resume.findUnique({ where: { id } });
    if (!resume || resume.userId !== userId) {
      throw ApiError.notFound("Resume not found");
    }

    if (typeof documentText !== "string" || documentText.trim().length === 0) {
      throw ApiError.badRequest("Document text is required to analyze keyword gap.");
    }

    if (!Array.isArray(jobKeywords) || jobKeywords.length === 0) {
      throw ApiError.badRequest("At least one job keyword is required.");
    }

    const normalizedText = documentText.toLowerCase();
    const covered: { keyword: string; occurrences: number }[] = [];
    const missing: string[] = [];

    for (const keyword of jobKeywords) {
      if (typeof keyword !== "string") continue;
      const needle = keyword.trim().toLowerCase();
      if (needle.length === 0) continue;

      let occurrences = 0;
      let index = normalizedText.indexOf(needle);
      while (index !== -1) {
        occurrences += 1;
        index = normalizedText.indexOf(needle, index + needle.length);
      }

      if (occurrences > 0) {
        covered.push({ keyword: keyword.trim(), occurrences });
      } else {
        missing.push(keyword.trim());
      }
    }

    const total = covered.length + missing.length;
    const coveragePercent = total > 0 ? Math.round((covered.length / total) * 100) : 0;

    return {
      resumeId: resume.id,
      keywordsChecked: total,
      coveragePercent,
      covered,
      missing,
      advice: coveragePercent >= 70
        ? "Strong keyword alignment — your resume mirrors the job description well."
        : `Consider weaving ${missing.length} missing keyword(s) into your experience bullets where truthful.`,
      analyzedAt: new Date().toISOString()
    };
  }

  async scoreResumeCompleteness(userId: string, id: string, documentText: string) {
    const resume = await prisma.resume.findUnique({ where: { id } });
    if (!resume || resume.userId !== userId) {
      throw ApiError.notFound("Resume not found");
    }

    if (typeof documentText !== "string" || documentText.trim().length === 0) {
      throw ApiError.badRequest("Document text is required to score completeness.");
    }

    const text = documentText.toLowerCase();
    const sections: { name: string; weight: number; patterns: RegExp[] }[] = [
      {
        name: "contact",
        weight: 20,
        // Require a literal dot in the email domain and accept plain phone
        // numbers without a leading plus; the old /@\w+.\w+/ matched any
        // character as the dot and treated "ada@examplecom" as valid.
        patterns: [
          /[\w.+-]+@[\w-]+\.[\w.-]+/,
          /\+?\d[\d\s().-]{7,}\d/,
        ],
      },
      { name: "summary", weight: 10, patterns: [/summary|profile|objective/] },
      { name: "experience", weight: 30, patterns: [/experience|employment|work history/] },
      { name: "education", weight: 15, patterns: [/education|bachelor|master|b\.?tech|university|college/] },
      { name: "skills", weight: 15, patterns: [/skills|technologies|tech stack/] },
      { name: "projects", weight: 10, patterns: [/projects?|portfolio/] }
    ];

    const present: string[] = [];
    const absent: string[] = [];
    let score = 0;

    for (const section of sections) {
      const found = section.patterns.some((p) => p.test(text));
      if (found) {
        present.push(section.name);
        score += section.weight;
      } else {
        absent.push(section.name);
      }
    }

    const grade = score >= 90 ? "excellent" : score >= 70 ? "good" : score >= 45 ? "needs work" : "incomplete";

    return {
      resumeId: resume.id,
      score,
      grade,
      presentSections: present,
      absentSections: absent,
      message: absent.length === 0
        ? "All expected resume sections are present — nice work."
        : `Add these missing section(s) to raise your completeness: ${absent.join(", ")}.`,
      scoredAt: new Date().toISOString()
    };
  }

  async analyzeBulletImpact(userId: string, id: string, documentText: string) {
    const resume = await prisma.resume.findUnique({ where: { id } });
    if (!resume || resume.userId !== userId) {
      throw ApiError.notFound("Resume not found");
    }

    if (typeof documentText !== "string" || documentText.trim().length === 0) {
      throw ApiError.badRequest("Document text is required to analyze bullets.");
    }

    const ACTION_VERBS = new Set([
      "built", "led", "designed", "shipped", "launched", "improved", "reduced", "increased",
      "automated", "migrated", "optimized", "scaled", "delivered", "drove", "owned",
      "created", "implemented", "streamlined", "mentored", "resolved"
    ]);

    const bullets = documentText
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => /^[-•*▪‣]/.test(line))
      .map((line) => line.replace(/^[-•*▪‣]\s*/, ""))
      .filter((line) => line.length > 0);

    if (bullets.length === 0) {
      throw ApiError.badRequest("No bullet points detected in the provided text.");
    }

    const evaluated = bullets.map((bullet) => {
      const firstWord = bullet.toLowerCase().split(/\s+/)[0].replace(/[^a-z]/g, "");
      const hasVerb = ACTION_VERBS.has(firstWord);
      const hasMetric = /\d+(\.\d+)?\s*(%|x|k|m|bn)?|\d+\s*(users|clients|requests|ms|hours|days)/i.test(bullet);
      const words = bullet.split(/\s+/).length;
      const strong = hasVerb && hasMetric && words <= 40;
      return {
        text: bullet.slice(0, 80),
        startsWithActionVerb: hasVerb,
        hasMetric,
        wordCount: words,
        verdict: strong ? "strong" : hasVerb || hasMetric ? "needs-metric-or-verb" : "weak"
      };
    });

    const strongCount = evaluated.filter((b) => b.verdict === "strong").length;
    const impactPercent = Math.round((strongCount / evaluated.length) * 100);

    return {
      resumeId: resume.id,
      totalBullets: evaluated.length,
      strongBullets: strongCount,
      impactPercent,
      weakest: evaluated.filter((b) => b.verdict === "weak").slice(0, 5),
      message: impactPercent >= 50
        ? `${impactPercent}% of bullets are strong (action verb + metric).`
        : `Only ${impactPercent}% of bullets pair an action verb with a metric — tighten the weakest first.`
    };
  }

  async analyzeSectionBalance(userId: string, id: string, documentText: string) {
    const resume = await prisma.resume.findUnique({ where: { id } });
    if (!resume || resume.userId !== userId) {
      throw ApiError.notFound("Resume not found");
    }
    if (typeof documentText !== "string" || documentText.trim().length === 0) {
      throw ApiError.badRequest("Document text is required to analyze section balance.");
    }

    const sectionDefs: { name: string; header: RegExp; idealShare: [number, number] }[] = [
      { name: "summary", header: /^(summary|profile|objective)\b/i, idealShare: [0.05, 0.12] },
      { name: "experience", header: /^(experience|employment|work history)\b/i, idealShare: [0.45, 0.65] },
      { name: "education", header: /^(education|academic)\b/i, idealShare: [0.08, 0.2] },
      { name: "skills", header: /^(skills|technologies|tech stack)\b/i, idealShare: [0.08, 0.2] },
    ];

    const lines = documentText.split("\n").map((l) => l.trim()).filter(Boolean);
    const totalWords = countWords(documentText);
    if (totalWords === 0) {
      throw ApiError.badRequest("Document has no words to analyze.");
    }

    const buckets: Record<string, string[]> = {};
    let current: string | null = null;
    for (const line of lines) {
      const matched = sectionDefs.find((s) => s.header.test(line));
      if (matched) {
        current = matched.name;
        buckets[current] = buckets[current] ?? [];
        continue;
      }
      if (current) buckets[current].push(line);
    }

    const sections = sectionDefs.map((def) => {
      const content = buckets[def.name] ?? [];
      const words = content.reduce((sum, l) => sum + countWords(l), 0);
      const share = words / totalWords;
      let status: "missing" | "underweight" | "balanced" | "overweight";
      if (words === 0) status = "missing";
      else if (share < def.idealShare[0]) status = "underweight";
      else if (share > def.idealShare[1]) status = "overweight";
      else status = "balanced";
      return {
        name: def.name,
        words,
        sharePercent: Math.round(share * 1000) / 10,
        idealRangePercent: `${def.idealShare[0] * 100}–${def.idealShare[1] * 100}`,
        avgSentenceWords: content.length > 0 ? averageSentenceLength(content.join(" ")) : 0,
        status,
      };
    });

    const issues = sections.filter((s) => s.status !== "balanced");
    const longestSentence = Math.max(...lines.map((l) => countWords(l)), 0);

    return {
      resumeId: resume.id,
      totalWords,
      sections,
      longestLineWords: longestSentence,
      balanced: issues.length === 0,
      message: issues.length === 0
        ? "Section word allocation sits inside recommended ranges."
        : `Fix ${issues.length} lopsided section(s): ${issues.map((i) => `${i.name} (${i.status})`).join(", ")}.`,
      analyzedAt: new Date().toISOString()
    };
  }

  async getKeywordDensityHeatmap(userId: string, id: string, documentText: string) {
    const resume = await requireOwnedResume(userId, id);
    if (typeof documentText !== "string" || documentText.trim().length === 0) {
      throw ApiError.badRequest("Document text is required to build a keyword heatmap.");
    }

    const totalWords = countWords(documentText);
    const terms = termFrequency(documentText, 20);

    const STUFFING_THRESHOLD = 3; // percent of total words
    const THIN_THRESHOLD = 0.5;

    const cells = terms.map((entry) => {
      const densityPercent = totalWords > 0 ? (entry.count / totalWords) * 100 : 0;
      const band =
        densityPercent >= STUFFING_THRESHOLD ? "overused" :
        densityPercent >= THIN_THRESHOLD ? "healthy" : "thin";
      return { term: entry.term, count: entry.count, densityPercent: Number(densityPercent.toFixed(2)), band };
    });

    const overused = cells.filter((cell) => cell.band === "overused").map((cell) => cell.term);
    const topSkills = cells.filter((cell) => cell.band === "healthy").slice(0, 5).map((cell) => cell.term);

    return {
      resumeId: resume.id,
      totalWords,
      cells,
      overusedTerms: overused,
      balancedTopTerms: topSkills,
      message: overused.length > 0
        ? `${overused.join(", ")} repeated ${STUFFING_THRESHOLD}%+ of the document — ATS may flag this as keyword stuffing.`
        : `Keyword spread looks natural across ${cells.length} tracked terms.`,
      mappedAt: new Date().toISOString()
    };
  }

  async runAtsFormatChecklist(userId: string, id: string, documentText: string) {
    const resume = await requireOwnedResume(userId, id);
    if (typeof documentText !== "string" || documentText.trim().length === 0) {
      throw ApiError.badRequest("Document text is required for the ATS format checklist.");
    }

    const checks = [
      {
        name: "Contact email present",
        passed: /[\w.+-]+@[\w-]+\.[\w.-]+/.test(documentText),
        fix: "Add a plain-text email address near the top."
      },
      {
        name: "Phone number present",
        passed: /(\+?\d[\d\s().-]{7,}\d)/.test(documentText),
        fix: "Include a phone number in the header block."
      },
      {
        name: "Standard section headings",
        passed: /(experience|work history)/i.test(documentText) && /(education)/i.test(documentText) && /(skills)/i.test(documentText),
        fix: "Use conventional headings: Experience, Education, Skills."
      },
      {
        name: "No decorative glyphs",
        passed: !/[★☆◆■●▪→]|[\u2500-\u25FF]/.test(documentText),
        fix: "Replace symbols and box-drawing characters — many ATS parsers drop them."
      },
      {
        name: "Recognizable date format",
        passed: /(\b(19|20)\d{2}\b)/.test(documentText) || /\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.? \d{4}/i.test(documentText),
        fix: "Add year values (e.g. 2021–2024) so the parser can build a timeline."
      },
      {
        name: "Within scannable length",
        passed: countWords(documentText) <= 900,
        fix: "Trim below ~900 words; parsers and recruiters both lose the plot past that."
      },
    ];

    const passedCount = checks.filter((check) => check.passed).length;
    const score = Math.round((passedCount / checks.length) * 100);
    const failures = checks.filter((check) => !check.passed);

    return {
      resumeId: resume.id,
      checks,
      passed: passedCount,
      total: checks.length,
      score,
      verdict: score >= 85 ? "ats-safe" : score >= 60 ? "ats-risky" : "ats-likely-broken",
      fixes: failures.map((check) => check.fix),
      message: failures.length === 0
        ? "All format checks pass — this resume should parse cleanly."
        : `${failures.length} of ${checks.length} checks failed: ${failures.map((f) => f.name).join("; ")}.`,
      checkedAt: new Date().toISOString()
    };
  }
}
