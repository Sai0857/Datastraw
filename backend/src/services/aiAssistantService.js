import { GoogleGenAI } from '@google/genai';
import { prisma } from '../config/database.js';
import { env } from '../config/env.js';
import {
  analyzeEmployeeUnavailabilityImpact,
  recommendBackupsForSlot,
} from './backupRecommendationService.js';
import { evaluateBrandProcessDayOperating } from './calendarService.js';
import { formatUtcDate, getDayOfWeekUtc, getMonthDates } from '../utils/dateUtils.js';

async function gatherVerifiedOperationalContext({ year, month, rosterId = null, question = '' }) {
  const dates = getMonthDates(year, month);
  const startDate = dates[0];
  const endDate = dates[dates.length - 1];

  const [
    targetRoster,
    employees,
    brands,
    processes,
    pods,
    openConflicts,
    pendingLeaves,
    approvedLeaves,
    holidays,
  ] = await Promise.all([
    rosterId
      ? prisma.roster.findUnique({
          where: { id: rosterId },
          include: {
            versions: { orderBy: { versionNumber: 'desc' }, take: 5 },
            conflicts: {
              where: { status: { in: ['OPEN', 'IN_REVIEW'] } },
              include: {
                employee: { select: { employeeCode: true, fullName: true } },
                brand: { select: { brandCode: true, name: true } },
                process: { select: { code: true, name: true } },
              },
              take: 30,
            },
          },
        })
      : prisma.roster.findFirst({
          where: { year, month },
          orderBy: { createdAt: 'desc' },
          include: {
            versions: { orderBy: { versionNumber: 'desc' }, take: 5 },
            conflicts: {
              where: { status: { in: ['OPEN', 'IN_REVIEW'] } },
              include: {
                employee: { select: { employeeCode: true, fullName: true } },
                brand: { select: { brandCode: true, name: true } },
                process: { select: { code: true, name: true } },
              },
              take: 30,
            },
          },
        }),
    prisma.employee.findMany({
      where: { employmentStatus: { in: ['ACTIVE', 'PROBATION', 'ON_LEAVE'] } },
      include: {
        pod: { select: { code: true, name: true } },
        assignments: {
          where: { isActive: true },
          include: { brand: { select: { name: true } }, process: { select: { code: true } } },
        },
      },
      orderBy: { employeeCode: 'asc' },
    }),
    prisma.brand.findMany({
      where: { operationalStatus: 'ACTIVE' },
      include: {
        pod: { select: { name: true } },
        brandProcesses: { where: { isActive: true }, include: { process: true } },
        coverageRules: { where: { isActive: true } },
      },
      orderBy: { brandCode: 'asc' },
    }),
    prisma.process.findMany({ where: { isActive: true }, orderBy: { code: 'asc' } }),
    prisma.pod.findMany({ where: { status: 'ACTIVE' }, orderBy: { code: 'asc' } }),
    prisma.rosterConflict.findMany({
      where: { status: { in: ['OPEN', 'IN_REVIEW'] } },
      include: {
        employee: { select: { employeeCode: true, fullName: true } },
        brand: { select: { name: true } },
        process: { select: { code: true, name: true } },
      },
      orderBy: [{ severity: 'asc' }, { date: 'asc' }],
      take: 40,
    }),
    prisma.leaveRequest.findMany({
      where: { status: 'PENDING' },
      include: { employee: { select: { employeeCode: true, fullName: true } } },
    }),
    prisma.leaveRequest.findMany({
      where: { status: 'APPROVED', startDate: { lte: endDate }, endDate: { gte: startDate } },
      include: { employee: { select: { employeeCode: true, fullName: true } } },
    }),
    prisma.holiday.findMany({ where: { date: { gte: startDate, lte: endDate } } }),
  ]);

  let rosterAssignments = [];
  if (targetRoster) {
    rosterAssignments = await prisma.rosterAssignment.findMany({
      where: { rosterId: targetRoster.id },
      include: {
        employee: { select: { id: true, employeeCode: true, fullName: true } },
        brand: { select: { id: true, name: true } },
        process: { select: { id: true, code: true, name: true } },
      },
    });
  }

  // Calculate per-employee workload & weekly-off counts from real DB records
  const workloadRanking = employees
    .map((e) => {
      const empRows = rosterAssignments.filter((r) => r.employeeId === e.id);
      const workingDays = new Set(empRows.filter((r) => r.status === 'WORKING').map((r) => formatUtcDate(r.date))).size;
      const weeklyOffs = empRows.filter((r) => r.status === 'WEEKLY_OFF' || r.status === 'COMP_OFF').length;
      const allocationPct = e.assignments.reduce((sum, a) => sum + a.allocationPercent, 0);
      return {
        id: e.id,
        employeeCode: e.employeeCode,
        fullName: e.fullName,
        pod: e.pod?.name || 'Unassigned',
        allocationPct,
        workingDays,
        weeklyOffs,
        brands: [...new Set(e.assignments.map((a) => a.brand.name))],
      };
    })
    .sort((a, b) => b.workingDays - a.workingDays || b.allocationPct - a.allocationPct);

  // Sunday / upcoming operating brand coverage analysis
  const sundayDates = dates.filter((d) => getDayOfWeekUtc(d) === 0);
  const nextSunday = sundayDates.find((d) => formatUtcDate(d) >= formatUtcDate(new Date())) || sundayDates[0] || dates[0];
  const nextSundayKey = formatUtcDate(nextSunday);

  const sundayCoverage = brands.map((b) => {
    const operatingProcesses = b.brandProcesses.filter((bp) =>
      evaluateBrandProcessDayOperating({
        brand: b,
        brandProcess: bp,
        process: bp.process,
        date: nextSunday,
        holidays,
        coverageRules: b.coverageRules,
      }).operates
    );
    const assignedToday = rosterAssignments.filter(
      (r) => r.brandId === b.id && r.status === 'WORKING' && formatUtcDate(r.date) === nextSundayKey
    );
    return {
      brandName: b.name,
      brandCode: b.brandCode,
      operatesOnSunday: operatingProcesses.length > 0,
      requiredSlots: operatingProcesses.reduce((s, bp) => s + bp.minStaffing, 0),
      scheduledSlots: assignedToday.length,
    };
  });

  // Check if question mentions a specific employee code like EMP001, EMP005, EMP012
  const empCodeMatch = /\b(EMP\d{3})\b/i.exec(question);
  let specificEmployeeBackupData = null;
  if (empCodeMatch) {
    const matchedCode = empCodeMatch[1].toUpperCase();
    const matchedEmp = employees.find((e) => e.employeeCode === matchedCode);
    if (matchedEmp) {
      if (targetRoster) {
        const impact = await analyzeEmployeeUnavailabilityImpact({
          rosterId: targetRoster.id,
          employeeId: matchedEmp.id,
          startDate: formatUtcDate(dates[0]),
          endDate: formatUtcDate(dates[Math.min(dates.length - 1, 6)]),
        });
        specificEmployeeBackupData = impact;
      } else if (matchedEmp.assignments.length > 0) {
        const firstAssign = matchedEmp.assignments[0];
        const rec = await recommendBackupsForSlot({
          brandId: firstAssign.brandId,
          processId: firstAssign.processId,
          date: formatUtcDate(dates[0]),
          excludeEmployeeId: matchedEmp.id,
        });
        specificEmployeeBackupData = {
          employee: { employeeCode: matchedEmp.employeeCode, fullName: matchedEmp.fullName },
          slotRecommendations: rec,
        };
      }
    }
  }

  // Process risk summary
  const processRisk = processes.map((proc) => {
    const relatedConflicts = openConflicts.filter((c) => c.processId === proc.id);
    const mappedBrands = brands.filter((b) => b.brandProcesses.some((bp) => bp.processId === proc.id)).length;
    return {
      code: proc.code,
      name: proc.name,
      mappedBrands,
      openConflicts: relatedConflicts.length,
    };
  });

  return {
    period: `${year}-${String(month).padStart(2, '0')}`,
    summary: {
      activeEmployees: employees.length,
      activeBrands: brands.length,
      activeProcesses: processes.length,
      activePods: pods.length,
      openConflictsCount: openConflicts.length,
      pendingLeavesCount: pendingLeaves.length,
      approvedLeavesInMonth: approvedLeaves.length,
      holidaysInMonth: holidays.map((h) => ({ name: h.name, date: formatUtcDate(h.date), type: h.holidayType })),
    },
    activeRoster: targetRoster
      ? {
          id: targetRoster.id,
          title: targetRoster.title,
          status: targetRoster.status,
          version: targetRoster.currentVersionNumber,
          coveragePercent: targetRoster.coveragePercent,
          conflictCount: targetRoster.conflictCount,
          hardConstraintPassed: targetRoster.hardConstraintPassed,
          versions: targetRoster.versions.map((v) => ({
            versionNumber: v.versionNumber,
            label: v.label,
            changeSummary: v.changeSummary,
            metrics: v.metricsSnapshot,
          })),
        }
      : null,
    topWorkloadEmployees: workloadRanking.slice(0, 8),
    mostWeeklyOffsEmployees: [...workloadRanking].sort((a, b) => b.weeklyOffs - a.weeklyOffs).slice(0, 6),
    nextSundayDate: nextSundayKey,
    nextSundayCoverage: sundayCoverage.filter((s) => s.operatesOnSunday),
    openConflicts: openConflicts.slice(0, 15).map((c) => ({
      code: c.conflictCode,
      type: c.conflictType,
      severity: c.severity,
      date: c.date ? formatUtcDate(c.date) : null,
      brand: c.brand?.name || null,
      process: c.process?.code || null,
      employee: c.employee ? `${c.employee.employeeCode} (${c.employee.fullName})` : null,
      description: c.description,
      suggestedResolution: c.suggestedResolution,
    })),
    pendingLeaves: pendingLeaves.map((l) => ({
      employee: `${l.employee.employeeCode} (${l.employee.fullName})`,
      type: l.leaveType,
      startDate: formatUtcDate(l.startDate),
      endDate: formatUtcDate(l.endDate),
      impactWarning: l.impactWarning,
    })),
    processRisk: processRisk.sort((a, b) => b.openConflicts - a.openConflicts),
    specificEmployeeBackupData,
  };
}

function generateDeterministicFallbackAnswer(question, context) {
  const q = question.toLowerCase();
  const cards = [];
  const lines = [];

  lines.push(
    `**Recommendation (Deterministic Engine Analysis — ${context.period})**: Based on verified PostgreSQL records:`
  );

  if (q.includes('highest workload') || q.includes('workload') || q.includes('over-allocated')) {
    const top = context.topWorkloadEmployees.slice(0, 5);
    lines.push('\n### Employees with Highest Workload');
    for (const e of top) {
      lines.push(
        `- **${e.employeeCode} (${e.fullName})** — ${e.pod} | ${e.workingDays} working days | ${e.allocationPct}% active brand allocation (${e.brands.join(', ') || 'Float pool'})`
      );
    }
    cards.push({ title: 'Top Workload Employees', items: top });
  } else if (q.includes('sunday') || q.includes('insufficient coverage')) {
    const under = context.nextSundayCoverage.filter((s) => s.scheduledSlots < s.requiredSlots);
    lines.push(`\n### Coverage Analysis for Sunday ${context.nextSundayDate}`);
    if (under.length === 0 && context.nextSundayCoverage.length > 0) {
      lines.push(
        `All ${context.nextSundayCoverage.length} Sunday-operating brands meet required staffing (${context.nextSundayCoverage.map((s) => `${s.brandName}: ${s.scheduledSlots}/${s.requiredSlots}`).join(', ')}).`
      );
    } else if (under.length > 0) {
      for (const s of under) {
        lines.push(`- **${s.brandName}**: ${s.scheduledSlots}/${s.requiredSlots} slots covered (Gap detected)`);
      }
    } else {
      lines.push('Generate a monthly roster first to evaluate date-level Sunday shift assignments.');
    }
    cards.push({ title: `Sunday (${context.nextSundayDate}) Operating Brands`, items: context.nextSundayCoverage });
  } else if (q.includes('backup') || q.includes('unavailable') || /\bemp\d{3}\b/i.test(q)) {
    const data = context.specificEmployeeBackupData;
    if (data?.slotEvaluations) {
      lines.push(
        `\n### Unavailability Impact & Backup Recommendations for ${data.employee.employeeCode} (${data.employee.fullName})`
      );
      lines.push(
        `- Affected working shifts in sample window: **${data.affectedShiftCount}** across **${data.affectedBrands.join(', ') || 'None'}**`
      );
      lines.push(`- Slots without immediate backup: **${data.uncoveredSlotCount}**`);
      for (const slot of data.slotEvaluations.slice(0, 5)) {
        const best = slot.backupOptions[0];
        lines.push(
          `- **${slot.date} (${slot.brand.name} — ${slot.process.code})**: ${
            best
              ? `Recommend **${best.employeeCode} (${best.fullName})** [Score ${best.suitabilityScore}/100 — ${best.reasons[0]}]`
              : 'No eligible backup available; manual pod reassignment required.'
          }`
        );
      }
      cards.push({ title: 'Deterministic Backup Evaluations', items: data.slotEvaluations.slice(0, 5) });
    } else if (data?.slotRecommendations) {
      const recs = data.slotRecommendations.recommendations;
      lines.push(`\n### Backup Candidates for ${data.employee.employeeCode} (${data.employee.fullName})`);
      for (const r of recs) {
        lines.push(`- **${r.employeeCode} (${r.fullName})** — Score ${r.suitabilityScore}/100 (${r.reasons.join('; ')})`);
      }
      cards.push({ title: 'Recommended Backups', items: recs });
    } else {
      lines.push(
        'Mention a valid employee code (e.g., `EMP001`, `EMP005`, `EMP012`) to compute deterministic backup candidates.'
      );
    }
  } else if (q.includes('weekly off') || q.includes('fair')) {
    lines.push('\n### Weekly-Off Distribution Analysis');
    for (const e of context.mostWeeklyOffsEmployees) {
      lines.push(`- **${e.employeeCode} (${e.fullName})**: ${e.weeklyOffs} weekly/holiday off days`);
    }
    lines.push(
      '\n**Recommendation**: Rotate non-Sunday off days among `OPERATE_365` cross-trained specialists to prevent single-resource burnout while maintaining 7-day SLA coverage.'
    );
    cards.push({ title: 'Weekly-Off Fairness Snapshot', items: context.mostWeeklyOffsEmployees });
  } else if (q.includes('compare') || q.includes('version')) {
    if (context.activeRoster?.versions?.length) {
      lines.push(`\n### Version History for ${context.activeRoster.title}`);
      for (const v of context.activeRoster.versions) {
        lines.push(`- **v${v.versionNumber} (${v.label})**: ${v.changeSummary}`);
      }
      cards.push({ title: 'Roster Versions', items: context.activeRoster.versions });
    } else {
      lines.push('No roster versions found for the selected period.');
    }
  } else if (q.includes('flagged') || q.includes('conflict') || q.includes('risk') || q.includes('process')) {
    lines.push('\n### Roster Flags & Operational Risk Summary');
    if (context.activeRoster) {
      lines.push(
        `- Active Roster: **${context.activeRoster.title}** (${context.activeRoster.status}) — Coverage: **${context.activeRoster.coveragePercent}%**, Open Conflicts: **${context.openConflicts.length}**`
      );
    }
    for (const c of context.openConflicts.slice(0, 6)) {
      lines.push(`- **[${c.severity}] ${c.code} (${c.type})**: ${c.description}`);
    }
    if (context.pendingLeaves.length > 0) {
      lines.push(
        `\n- **Pending Leave Impact**: ${context.pendingLeaves.filter((l) => l.impactWarning).length} of ${context.pendingLeaves.length} pending leaves carry coverage warnings.`
      );
    }
    cards.push({ title: 'Top Open Conflicts', items: context.openConflicts.slice(0, 6) });
  } else {
    lines.push(
      `\n- Workforce: **${context.summary.activeEmployees}** active employees across **${context.summary.activePods}** pods and **${context.summary.activeBrands}** brands.`
    );
    if (context.activeRoster) {
      lines.push(
        `- Current Roster: **${context.activeRoster.title}** (${context.activeRoster.status}) with **${context.activeRoster.coveragePercent}%** coverage and **${context.activeRoster.conflictCount}** total conflict records.`
      );
    }
    lines.push(
      `- Pending Leaves: **${context.summary.pendingLeavesCount}** | Open Conflicts: **${context.summary.openConflictsCount}**`
    );
    cards.push({ title: 'Live Operational Summary', items: [context.summary] });
  }

  return {
    answer: lines.join('\n'),
    cards,
    mode: 'deterministic-fallback',
    isRecommendation: true,
  };
}

export async function askWorkforceAssistant({
  userId,
  conversationId = null,
  question,
  year = 2026,
  month = 12,
  rosterId = null,
}) {
  const context = await gatherVerifiedOperationalContext({ year, month, rosterId, question });

  let conversation = conversationId
    ? await prisma.aiConversation.findFirst({ where: { id: conversationId, userId } })
    : null;

  if (!conversation) {
    conversation = await prisma.aiConversation.create({
      data: {
        userId,
        title: question.slice(0, 65),
        rosterId: rosterId || context.activeRoster?.id || null,
      },
    });
  }

  await prisma.aiMessage.create({
    data: {
      conversationId: conversation.id,
      role: 'user',
      content: question,
    },
  });

  let assistantResponse;

  if (env.geminiApiKey) {
    try {
      const ai = new GoogleGenAI({ apiKey: env.geminiApiKey });
      const systemInstruction = `You are DataStraw AI Workforce Assistant, an enterprise workforce operations advisor.
STRICT SAFETY RULES:
1. NEVER invent employee IDs, names, brands, assignments, or statistics. ONLY cite entities and numbers present in the VERIFIED_OPERATIONAL_CONTEXT JSON below.
2. Clearly identify your output as an operational recommendation/analysis. You cannot directly publish rosters or override hard scheduling constraints.
3. All backup recommendations must respect the deterministic scheduling engine scoring provided in the context.
4. Keep answers concise, structured with markdown bullets/headings, and actionable for Operations Managers and Pod Leads.`;

      const prompt = `USER QUESTION: ${question}

VERIFIED_OPERATIONAL_CONTEXT (from PostgreSQL & Deterministic Engine):
${JSON.stringify(context, null, 2)}`;

      const response = await ai.models.generateContent({
        model: env.geminiModel || 'gemini-3.8-flash',
        contents: prompt,
        config: {
          systemInstruction,
          temperature: 0.2,
        },
      });

      const text = response?.text?.trim();
      if (text) {
        assistantResponse = {
          answer: text,
          cards: [
            ...(context.specificEmployeeBackupData ? [{ title: 'Verified Backup Analysis', items: context.specificEmployeeBackupData.slotEvaluations?.slice(0, 4) || [] }] : []),
            ...(context.openConflicts.length > 0 ? [{ title: 'Active Conflicts Snapshot', items: context.openConflicts.slice(0, 4) }] : []),
          ],
          mode: 'gemini',
          model: env.geminiModel || 'gemini-3.8-flash',
          isRecommendation: true,
        };
      }
    } catch (error) {
      console.error('[ai] Gemini API call failed, switching to verified deterministic fallback:', error?.message || error);
    }
  }

  if (!assistantResponse) {
    assistantResponse = generateDeterministicFallbackAnswer(question, context);
  }

  const savedMessage = await prisma.aiMessage.create({
    data: {
      conversationId: conversation.id,
      role: 'assistant',
      content: assistantResponse.answer,
      metadata: {
        mode: assistantResponse.mode,
        model: assistantResponse.model || null,
        isRecommendation: true,
        cards: assistantResponse.cards,
        period: context.period,
      },
    },
  });

  await prisma.aiConversation.update({
    where: { id: conversation.id },
    data: { updatedAt: new Date() },
  });

  return {
    conversationId: conversation.id,
    message: savedMessage,
    mode: assistantResponse.mode,
    isRecommendation: true,
    verifiedSummary: context.summary,
  };
}
