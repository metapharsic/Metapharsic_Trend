import { Role } from "@prisma/client";
import { withAuth, AuthedRequest } from "@/lib/with-auth";
import { ok, badRequest, notFound, apiError, forbidden } from "@/lib/api-response";
import { z } from "zod";
import { multiAgentCouncil } from "@/lib/multi-agent-council";
import {
  formatMultiAgentCouncilWhatsAppReport,
  formatMultiAgentCouncilExecutiveDigest,
  formatHistoricalWhatsAppReport,
} from "@/lib/whatsapp-reports";
import { sendWhatsAppMessage } from "@/lib/whatsapp";
import { sendEmail } from "@/lib/mailer";
import { db } from "@/lib/db";
import { asmTeamIds } from "@/lib/team-scope";
import { ReportsService } from "@/src/reports/reports.service";

const DISPATCH_MANAGER_ROLES: Role[] = [Role.ADMIN, Role.MD, Role.NSM, Role.ZSM, Role.RM, Role.ASM];

async function safeSendEmail(to: string, subject: string, body: string) {
  try {
    await sendEmail(to, subject, body);
  } catch (err) {
    console.error("[multi-agent/whatsapp] email fallback failed:", err);
  }
}

function calcDutyHours(report: any): number {
  const mins = (report?.expenseHrmsSummary?.attendanceDetails || []).reduce(
    (sum: number, a: any) => sum + (Number(a?.durationMinutes) || 0),
    0
  );
  return Math.round((mins / 60) * 10) / 10;
}

const SendReportSchema = z.object({
  targetType: z.enum(["INDIVIDUAL_MR", "ALL_MRS", "ALL_MRS_INDIVIDUALLY", "EXECUTIVE_FLEET", "CUSTOM_PHONE", "HISTORY_REQUEST"]),
  employeeId: z.string().optional(),
  customPhone: z.string().optional(),
  customMessage: z.string().optional(),
  selectedMrIds: z.array(z.string()).optional(),
  sendEmailToo: z.boolean().optional().default(false),
  period: z.enum(["daily", "weekly", "monthly", "custom", "all"]).optional().default("daily"),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
  includeDoctorVisits: z.boolean().optional().default(true),
  includeChemistCalls: z.boolean().optional().default(true),
  includeSalesOrders: z.boolean().optional().default(true),
  includeCollections: z.boolean().optional().default(true),
  includeDutyTiming: z.boolean().optional().default(true),
  includeExpenses: z.boolean().optional().default(true),
  includeRoutingGeofence: z.boolean().optional().default(true),
  includeFinancePnl: z.boolean().optional().default(true),
  includeAgentScorecard: z.boolean().optional().default(true),
  includeRiskActionItems: z.boolean().optional().default(true),
});

function sanitizePhoneForWhatsAppUrl(phone: string): string {
  // Remove non-digit chars except leading plus
  let cleaned = phone.replace(/[^0-9]/g, "");
  // If 10 digits (e.g. Indian mobile without country code), prepend 91
  if (cleaned.length === 10) {
    cleaned = `91${cleaned}`;
  }
  return cleaned;
}

/**
 * GET /api/mr/reports/multi-agent/whatsapp
 * Generates formatted WhatsApp Multi-Agent Council report text and direct click-to-chat links.
 */
async function getMultiAgentWhatsAppPreview(req: AuthedRequest) {
  try {
    const url = new URL(req.url, "http://localhost");
    const employeeId = url.searchParams.get("employeeId") || url.searchParams.get("mrId");
    const customPhone = url.searchParams.get("customPhone");
    const customMessage = url.searchParams.get("customMessage") || undefined;
    const period = (url.searchParams.get("period") as any) || "daily";
    const startDate = url.searchParams.get("startDate") || undefined;
    const endDate = url.searchParams.get("endDate") || undefined;

    const parseBool = (param: string | null, def = true) => {
      if (param === null) return def;
      return param === "true" || param === "1";
    };

    const options = {
      period,
      startDate,
      endDate,
      customMessage,
      includeDoctorVisits: parseBool(url.searchParams.get("includeDoctorVisits")),
      includeChemistCalls: parseBool(url.searchParams.get("includeChemistCalls")),
      includeSalesOrders: parseBool(url.searchParams.get("includeSalesOrders")),
      includeCollections: parseBool(url.searchParams.get("includeCollections")),
      includeDutyTiming: parseBool(url.searchParams.get("includeDutyTiming")),
      includeExpenses: parseBool(url.searchParams.get("includeExpenses")),
      includeRoutingGeofence: parseBool(url.searchParams.get("includeRoutingGeofence")),
      includeFinancePnl: parseBool(url.searchParams.get("includeFinancePnl")),
      includeAgentScorecard: parseBool(url.searchParams.get("includeAgentScorecard")),
      includeRiskActionItems: parseBool(url.searchParams.get("includeRiskActionItems")),
    };

    const timeFilter = {
      period: period as "daily" | "weekly" | "monthly" | "custom" | "all",
      startDate,
      endDate,
    };

    const isManager = DISPATCH_MANAGER_ROLES.includes(req.user.role as Role);
    const teamAllowed = await asmTeamIds(req.user);

    if (employeeId) {
      if (!isManager) {
        // Fix IDOR: verify requested employeeId strictly matches the authenticated MR
        const myReport = await multiAgentCouncil.generateMrReport(req.user.sub, timeFilter);
        if (!myReport || (myReport.mrId !== employeeId && myReport.userId !== employeeId)) {
          return forbidden("You can only view your own Multi-Agent Council report");
        }
      }

      const report = await multiAgentCouncil.generateMrReport(employeeId, timeFilter);
      if (!report) return notFound("MR report could not be generated or MR not found");
      if (teamAllowed && !teamAllowed.includes(report.mrId)) {
        return forbidden("You can only view reports for your own team");
      }

      const whatsappText = formatMultiAgentCouncilWhatsAppReport(report, options);
      const recipientPhone = customPhone || report.phone;
      const cleanPhone = recipientPhone ? sanitizePhoneForWhatsAppUrl(recipientPhone) : "";
      const whatsappUrl = cleanPhone
        ? `https://wa.me/${cleanPhone}?text=${encodeURIComponent(whatsappText)}`
        : `https://wa.me/?text=${encodeURIComponent(whatsappText)}`;

      return ok({
        mode: "INDIVIDUAL",
        mrId: report.mrId,
        mrName: report.fullName,
        phone: recipientPhone,
        whatsappText,
        whatsappUrl,
        report,
        options,
      });
    }

    // If MR user without employeeId, default to their own report
    if (req.user.role === Role.MR) {
      const report = await multiAgentCouncil.generateMrReport(req.user.sub, timeFilter);
      if (!report) return notFound("Report not found for current MR");
      const whatsappText = formatMultiAgentCouncilWhatsAppReport(report, options);
      const cleanPhone = report.phone ? sanitizePhoneForWhatsAppUrl(report.phone) : "";
      const whatsappUrl = cleanPhone
        ? `https://wa.me/${cleanPhone}?text=${encodeURIComponent(whatsappText)}`
        : `https://wa.me/?text=${encodeURIComponent(whatsappText)}`;

      return ok({
        mode: "INDIVIDUAL",
        mrId: report.mrId,
        mrName: report.fullName,
        phone: report.phone,
        whatsappText,
        whatsappUrl,
        report,
        options,
      });
    }

    // Fleet Executive Digest for Managers
    const allReports = await multiAgentCouncil.generateAllMrReports(timeFilter, teamAllowed);
    const whatsappText = formatMultiAgentCouncilExecutiveDigest(allReports);
    const cleanPhone = customPhone ? sanitizePhoneForWhatsAppUrl(customPhone) : "";
    const whatsappUrl = cleanPhone
      ? `https://wa.me/${cleanPhone}?text=${encodeURIComponent(whatsappText)}`
      : `https://wa.me/?text=${encodeURIComponent(whatsappText)}`;

    return ok({
      mode: "EXECUTIVE_DIGEST",
      totalMrs: allReports.length,
      whatsappText,
      whatsappUrl,
      options,
      mrList: allReports.map((r) => ({
        id: r.mrId,
        name: r.fullName,
        phone: r.phone,
        grade: r.councilEvaluation.overallGrade,
        score: r.councilEvaluation.councilScore,
      })),
    });
  } catch (err) {
    console.error("[GET /api/mr/reports/multi-agent/whatsapp]", err);
    return apiError("INTERNAL_SERVER_ERROR", "Failed to generate Multi-Agent WhatsApp preview", 500);
  }
}

/**
 * POST /api/mr/reports/multi-agent/whatsapp
 * Dispatches Multi-Agent Council WhatsApp reports to MRs, Admins, or custom phone numbers.
  * STRICT ACCESS CONTROL: Management roles (ADMIN, MD, NSM, ZSM, RM, ASM) can dispatch fleet/individual reports.
  * Field MRs can dispatch/preview their own individual report.
  */
async function dispatchMultiAgentWhatsAppReport(req: AuthedRequest) {
  try {
    const isManager = DISPATCH_MANAGER_ROLES.includes(req.user.role as Role);
    const teamAllowed = await asmTeamIds(req.user);

    const body = await req.json();
    const parsed = SendReportSchema.safeParse(body);
    if (!parsed.success) return badRequest("Validation error", parsed.error.flatten());

    const {
      targetType,
      employeeId,
      customPhone,
      customMessage,
      selectedMrIds,
      sendEmailToo,
      period = "daily",
      startDate,
      endDate,
      ...selectiveOptions
    } = parsed.data;

    const timeFilter = {
      period: period as "daily" | "weekly" | "monthly" | "custom" | "all",
      startDate,
      endDate,
    };

    const options = {
      period,
      startDate,
      endDate,
      customMessage,
      ...selectiveOptions,
    };

    const startTime = Date.now();

    if ((targetType === "ALL_MRS_INDIVIDUALLY" || targetType === "ALL_MRS" || targetType === "EXECUTIVE_FLEET") && !isManager) {
      return forbidden("Access Denied: Administrator or Manager privileges required to broadcast reports.");
    }

    // ─────────────────────────────────────────────────────────────
    // CASE A: DISPATCH INDIVIDUAL DAILY REPORT TO ALL MRS
    // ─────────────────────────────────────────────────────────────
    if (targetType === "ALL_MRS_INDIVIDUALLY" || targetType === "ALL_MRS") {
      let allReports = await multiAgentCouncil.generateAllMrReports(timeFilter, teamAllowed);
      if (selectedMrIds) {
        if (selectedMrIds.length === 0) {
          return badRequest("Select at least one MR recipient before dispatching.");
        }
        const idSet = new Set(selectedMrIds);
        allReports = allReports.filter((r) => idSet.has(r.mrId) || idSet.has(r.userId));
      }
      const results: Array<{
        mrId: string;
        recipient: string;
        phone: string | null;
        territory: string;
        doctorCalls: number;
        chemistCalls: number;
        salesTodayPtr: number;
        collectionsToday: number;
        dutyHours: number;
        councilScore: number;
        overallGrade: string;
        sent: boolean;
        reason?: string;
        whatsappUrl?: string;
      }> = [];

      // Collect agent evaluation statistics across the fleet
      const agentScoreMap = new Map<string, { totalScore: number; count: number; passCount: number; warnCount: number; failCount: number; domainScope: string; agentName: string }>();

      for (const report of allReports) {
        const messageText = formatMultiAgentCouncilWhatsAppReport(report, options);
        const recipientPhone = report.phone;
        const territoryName = report.territories?.map((t: any) => t.name).join(", ") || "General";

        // Aggregate agent statuses
        (report.councilEvaluation?.agentStatuses || []).forEach((ag) => {
          const prev = agentScoreMap.get(ag.agentCode) || {
            totalScore: 0,
            count: 0,
            passCount: 0,
            warnCount: 0,
            failCount: 0,
            domainScope: ag.domain || "Field Operations",
            agentName: ag.agentName,
          };
          prev.totalScore += ag.score;
          prev.count += 1;
          if (ag.status === "ONLINE_PASS") prev.passCount += 1;
          else if (ag.status === "ONLINE_WARNING") prev.warnCount += 1;
          else prev.failCount += 1;
          agentScoreMap.set(ag.agentCode, prev);
        });

        if (recipientPhone) {
          const cleanPhone = sanitizePhoneForWhatsAppUrl(recipientPhone);
          const waUrl = `https://wa.me/${cleanPhone}?text=${encodeURIComponent(messageText)}`;
          const waRes = await sendWhatsAppMessage(recipientPhone, messageText);

          results.push({
            mrId: report.mrId,
            recipient: report.fullName,
            phone: recipientPhone,
            territory: territoryName,
            doctorCalls: report.dcrSummary?.doctorVisits || 0,
            chemistCalls: report.dcrSummary?.chemistVisits || 0,
            salesTodayPtr: report.commercialSummary?.totalRevenuePtr || 0,
            collectionsToday: report.commercialSummary?.collections?.totalCollected || 0,
            dutyHours: calcDutyHours(report),
            councilScore: report.councilEvaluation?.councilScore || 0,
            overallGrade: report.councilEvaluation?.overallGrade || "A",
            sent: waRes.sent,
            reason: waRes.reason,
            whatsappUrl: waUrl,
          });
        } else {
          results.push({
            mrId: report.mrId,
            recipient: report.fullName,
            phone: null,
            territory: territoryName,
            doctorCalls: report.dcrSummary?.doctorVisits || 0,
            chemistCalls: report.dcrSummary?.chemistVisits || 0,
            salesTodayPtr: report.commercialSummary?.totalRevenuePtr || 0,
            collectionsToday: report.commercialSummary?.collections?.totalCollected || 0,
            dutyHours: calcDutyHours(report),
            councilScore: report.councilEvaluation?.councilScore || 0,
            overallGrade: report.councilEvaluation?.overallGrade || "A",
            sent: false,
            reason: "missing_phone_number",
          });
        }

        if (sendEmailToo && report.email) {
          await safeSendEmail(report.email, `Trend MR — Personalized Daily Audit Report (${report.fullName})`, messageText);
        }
        await ReportsService.logWhatsAppDispatch({
          senderId: req.user.sub,
          employeeId: report.mrId,
          recipientPhone: recipientPhone || "NO_PHONE",
          recipientName: report.fullName,
          targetType: "ALL_MRS_INDIVIDUALLY",
          period,
          messageText,
          sent: Boolean(results[results.length - 1]?.sent),
          status: results[results.length - 1]?.sent ? "DELIVERED" : "FAILED",
          reason: results[results.length - 1]?.reason,
          multiAgentScore: report.councilEvaluation?.councilScore,
          multiAgentGrade: report.councilEvaluation?.overallGrade,
        }).catch(() => undefined);
      }

      // Compile Fleet-wide Multi-Agent Council Domain Status Matrix
      const councilAgentStatuses = Array.from(agentScoreMap.entries()).map(([code, data]) => {
        const avgScore = data.count > 0 ? Math.round(data.totalScore / data.count) : 100;
        const status = data.failCount > 0 ? "ONLINE_ALERT" : data.warnCount > 0 ? "ONLINE_WARNING" : "ONLINE_PASS";
        return {
          agentCode: code,
          agentName: data.agentName,
          domainScope: data.domainScope,
          status,
          score: avgScore,
          latencyMs: allReports.length > 0 ? Math.round((Date.now() - startTime) / allReports.length) : 0,
          findings: [`Evaluated across ${data.count} field MRs.`, `${data.passCount} MRs achieved full compliance.`],
          warnings: data.warnCount > 0 ? [`${data.warnCount} MRs flagged with advisory warnings.`] : [],
        };
      });

      return ok({
        success: true,
        message: `Personalized Daily Multi-Agent Reports successfully dispatched to ${results.filter((r) => r.sent).length}/${allReports.length} MRs individually.`,
        mode: "ALL_MRS_INDIVIDUALLY",
        timeframe: options.period,
        dispatchedCount: results.filter((r) => r.sent).length,
        totalTargets: allReports.length,
        executionLatencyMs: Date.now() - startTime,
        agentStatuses: councilAgentStatuses,
        details: results,
      });
    }

    // ─────────────────────────────────────────────────────────────
    // CASE B: DISPATCH TO A SINGLE INDIVIDUAL MR
    // ─────────────────────────────────────────────────────────────
    if (targetType === "INDIVIDUAL_MR") {
      const targetId = isManager ? employeeId : req.user.sub;
      if (!targetId) return badRequest("employeeId is required for INDIVIDUAL_MR");
      const report = await multiAgentCouncil.generateMrReport(targetId, timeFilter);
      if (!report) return notFound("MR report not found");
      if (!isManager && employeeId && employeeId !== report.mrId && employeeId !== report.userId) {
        return forbidden("You may only dispatch your own Multi-Agent Council report.");
      }
      if (teamAllowed && !teamAllowed.includes(report.mrId)) {
        return forbidden("You may only dispatch reports for your own team.");
      }

      const messageText = formatMultiAgentCouncilWhatsAppReport(report, options);
      const recipientPhone = customPhone || report.phone;

      if (!recipientPhone) {
        return badRequest(`No phone number found for MR ${report.fullName}`);
      }

      const cleanPhone = sanitizePhoneForWhatsAppUrl(recipientPhone);
      const waUrl = `https://wa.me/${cleanPhone}?text=${encodeURIComponent(messageText)}`;
      const waRes = await sendWhatsAppMessage(recipientPhone, messageText);

      if (sendEmailToo && report.email) {
        await safeSendEmail(report.email, `Trend MR — Daily Audit Report (${report.fullName})`, messageText);
      }
      await ReportsService.logWhatsAppDispatch({
        senderId: req.user.sub,
        employeeId: report.mrId,
        recipientPhone,
        recipientName: report.fullName,
        targetType: "INDIVIDUAL_MR",
        period,
        messageText,
        sent: waRes.sent,
        status: waRes.sent ? "DELIVERED" : "FAILED",
        reason: waRes.reason,
        multiAgentScore: report.councilEvaluation?.councilScore,
        multiAgentGrade: report.councilEvaluation?.overallGrade,
      }).catch(() => undefined);

      return ok({
        success: true,
        message: `Personalized report dispatched to ${report.fullName} individually.`,
        mode: "INDIVIDUAL_MR",
        timeframe: options.period,
        dispatchedCount: waRes.sent ? 1 : 0,
        totalTargets: 1,
        executionLatencyMs: Date.now() - startTime,
        agentStatuses: report.councilEvaluation?.agentStatuses || [],
        details: [
          {
            mrId: report.mrId,
            recipient: report.fullName,
            phone: recipientPhone,
            territory: report.territories?.map((t: any) => t.name).join(", ") || "General",
            doctorCalls: report.dcrSummary?.doctorVisits || 0,
            chemistCalls: report.dcrSummary?.chemistVisits || 0,
            salesTodayPtr: report.commercialSummary?.totalRevenuePtr || 0,
            collectionsToday: report.commercialSummary?.collections?.totalCollected || 0,
            dutyHours: calcDutyHours(report),
            councilScore: report.councilEvaluation?.councilScore || 0,
            overallGrade: report.councilEvaluation?.overallGrade || "A",
            sent: waRes.sent,
            reason: waRes.reason,
            whatsappUrl: waUrl,
          },
        ],
        whatsappText: messageText,
        whatsappUrl: waUrl,
      });
    }

    // ─────────────────────────────────────────────────────────────
    // CASE C: DISPATCH EXECUTIVE FLEET DIGEST TO MANAGEMENT
    // ─────────────────────────────────────────────────────────────
    if (targetType === "EXECUTIVE_FLEET") {
      const allReports = await multiAgentCouncil.generateAllMrReports(timeFilter, teamAllowed);
      const messageText = formatMultiAgentCouncilExecutiveDigest(allReports);
      const results: Array<{ recipient: string; phone?: string | null; sent: boolean; reason?: string; whatsappUrl?: string }> = [];

      if (customPhone) {
        const cleanPhone = sanitizePhoneForWhatsAppUrl(customPhone);
        const waUrl = `https://wa.me/${cleanPhone}?text=${encodeURIComponent(messageText)}`;
        const waRes = await sendWhatsAppMessage(customPhone, messageText);
        results.push({
          recipient: "Custom Executive Phone",
          phone: customPhone,
          sent: waRes.sent,
          reason: waRes.reason,
          whatsappUrl: waUrl,
        });

        return ok({
          success: true,
          message: "Executive Fleet Digest dispatched to custom phone.",
          dispatchedCount: waRes.sent ? 1 : 0,
          totalTargets: 1,
          details: results,
          whatsappText: messageText,
          whatsappUrl: waUrl,
        });
      }

      const management = await db.employee.findMany({
        where: { user: { role: { in: ["ADMIN", "MD", "NSM", "ZSM", "RM", "ASM"] }, isActive: true } },
        include: { user: { select: { email: true } } },
      });

      for (const mgr of management) {
        if (mgr.phone) {
          const cleanPhone = sanitizePhoneForWhatsAppUrl(mgr.phone);
          const waUrl = `https://wa.me/${cleanPhone}?text=${encodeURIComponent(messageText)}`;
          const waRes = await sendWhatsAppMessage(mgr.phone, messageText);
          results.push({
            recipient: `${mgr.firstName} ${mgr.lastName}`,
            phone: mgr.phone,
            sent: waRes.sent,
            reason: waRes.reason,
            whatsappUrl: waUrl,
          });
        }
        if (sendEmailToo && mgr.user?.email) {
          await safeSendEmail(mgr.user.email, "Fleet Multi-Agent Executive Council Digest", messageText);
        }
      }

      return ok({
        success: true,
        message: `Executive Fleet Digest dispatched to ${results.filter((r) => r.sent).length} executive management recipients.`,
        dispatchedCount: results.filter((r) => r.sent).length,
        totalTargets: management.length,
        details: results,
        whatsappText: messageText,
      });
    }

    // ─────────────────────────────────────────────────────────────
    // CASE D: DISPATCH TO CUSTOM PHONE
    // ─────────────────────────────────────────────────────────────
    if (targetType === "CUSTOM_PHONE") {
      if (!customPhone) return badRequest("customPhone is required for CUSTOM_PHONE target");
      const cleanPhone = sanitizePhoneForWhatsAppUrl(customPhone);

      let messageText = "";
      if (!isManager) {
        const report = await multiAgentCouncil.generateMrReport(req.user.sub, timeFilter);
        if (!report) return notFound("MR report not found");
        if (employeeId && employeeId !== report.mrId && employeeId !== report.userId) {
          return forbidden("You may only send your own report.");
        }
        messageText = formatMultiAgentCouncilWhatsAppReport(report, options);
      } else if (employeeId) {
        const report = await multiAgentCouncil.generateMrReport(employeeId, timeFilter);
        if (!report) return notFound("MR report not found");
        if (teamAllowed && !teamAllowed.includes(report.mrId)) {
          return forbidden("You may only send reports for your own team.");
        }
        messageText = formatMultiAgentCouncilWhatsAppReport(report, options);
      } else {
        const allReports = await multiAgentCouncil.generateAllMrReports(timeFilter, teamAllowed);
        messageText = formatMultiAgentCouncilExecutiveDigest(allReports);
      }

      const waUrl = `https://wa.me/${cleanPhone}?text=${encodeURIComponent(messageText)}`;
      const waRes = await sendWhatsAppMessage(customPhone, messageText);

      await ReportsService.logWhatsAppDispatch({
        senderId: req.user.sub,
        employeeId: employeeId || null,
        recipientPhone: customPhone,
        recipientName: "Custom Phone",
        targetType: "CUSTOM_PHONE",
        period: period,
        messageText: messageText,
        sent: waRes.sent,
        status: waRes.sent ? "DELIVERED" : "FAILED",
        reason: waRes.reason,
      });

      return ok({
        success: true,
        message: `Report dispatched to ${customPhone}.`,
        dispatchedCount: waRes.sent ? 1 : 0,
        totalTargets: 1,
        details: [
          {
            recipient: "Custom Phone",
            phone: customPhone,
            sent: waRes.sent,
            reason: waRes.reason,
            whatsappUrl: waUrl,
          },
        ],
        whatsappText: messageText,
        whatsappUrl: waUrl,
      });
    }

    // ─────────────────────────────────────────────────────────────
    // CASE E: DISPATCH HISTORICAL INTELLIGENCE REPORT
    // ─────────────────────────────────────────────────────────────
    if (targetType === "HISTORY_REQUEST") {
      const targetEmpId = isManager ? employeeId : req.user.sub;
      if (!targetEmpId) return badRequest("employeeId is required for HISTORY_REQUEST");

      const report = await multiAgentCouncil.generateMrReport(targetEmpId, timeFilter);
      if (!report) return notFound("Historical report could not be compiled");
      if (!isManager && employeeId && employeeId !== report.mrId && employeeId !== report.userId) {
        return forbidden("You may only request your own historical report.");
      }
      if (teamAllowed && !teamAllowed.includes(report.mrId)) {
        return forbidden("You may only request reports for your own team.");
      }

      const recipientPhone = customPhone || report.phone;
      if (!recipientPhone) return badRequest(`No phone number for ${report.fullName}`);

      const startDateStr = startDate || "Earliest Record";
      const endDateStr = endDate || new Date().toISOString().split("T")[0];

      const historicalText = formatHistoricalWhatsAppReport(
        customMessage || `Historical Intelligence Audit (${period.toUpperCase()})`,
        report.fullName,
        startDateStr,
        endDateStr,
        {
          totalInvoicedSales: report.commercialSummary?.invoicedRevenuePtr || 0,
          totalBookedSales: report.commercialSummary?.totalRevenuePtr || 0,
          totalOrdersCount: report.commercialSummary?.totalOrdersCount || 0,
          invoicedOrdersCount: report.commercialSummary?.invoicedOrdersCount || 0,
          totalDoctorCalls: report.dcrSummary?.doctorVisits || 0,
          totalChemistCalls: report.dcrSummary?.chemistVisits || 0,
          totalCollections: report.commercialSummary?.collections?.totalCollected || 0,
          multiAgentGrade: report.councilEvaluation?.overallGrade,
          multiAgentScore: report.councilEvaluation?.councilScore,
        }
      );

      const cleanPhone = sanitizePhoneForWhatsAppUrl(recipientPhone);
      const waUrl = `https://wa.me/${cleanPhone}?text=${encodeURIComponent(historicalText)}`;
      const waRes = await sendWhatsAppMessage(recipientPhone, historicalText);

      await ReportsService.logWhatsAppDispatch({
        senderId: req.user.sub,
        employeeId: report.mrId,
        recipientPhone,
        recipientName: report.fullName,
        targetType: "HISTORY_REQUEST",
        period,
        messageText: historicalText,
        sent: waRes.sent,
        status: waRes.sent ? "DELIVERED" : "FAILED",
        reason: waRes.reason,
        multiAgentScore: report.councilEvaluation?.councilScore,
        multiAgentGrade: report.councilEvaluation?.overallGrade,
      });

      if (sendEmailToo && report.email) {
        await safeSendEmail(report.email, `Trend MR — Historical Intelligence Report (${report.fullName})`, historicalText);
      }

      return ok({
        success: true,
        message: `Historical Intelligence Report dispatched to ${report.fullName} (${recipientPhone}).`,
        mode: "HISTORY_REQUEST",
        timeframe: period,
        dispatchedCount: waRes.sent ? 1 : 0,
        totalTargets: 1,
        details: [
          {
            mrId: report.mrId,
            recipient: report.fullName,
            phone: recipientPhone,
            sent: waRes.sent,
            reason: waRes.reason,
            whatsappUrl: waUrl,
          },
        ],
        whatsappText: historicalText,
        whatsappUrl: waUrl,
      });
    }

    return badRequest("Invalid targetType specified");
  } catch (err) {
    console.error("[POST /api/mr/reports/multi-agent/whatsapp]", err);
    return apiError("INTERNAL_SERVER_ERROR", "Failed to dispatch Multi-Agent WhatsApp report", 500);
  }
}

export const GET = withAuth(getMultiAgentWhatsAppPreview, [
  ...DISPATCH_MANAGER_ROLES,
  Role.MR,
]);

// Management roles and MRs (self-report only) authorized for WhatsApp dispatch
export const POST = withAuth(dispatchMultiAgentWhatsAppReport, [
  ...DISPATCH_MANAGER_ROLES,
  Role.MR,
]);

