import path from 'node:path';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcryptjs';
import { PrismaClient } from '@prisma/client';
import { toUtcDate } from '../src/utils/dateUtils.js';
import { generateMonthlyRoster } from '../src/services/schedulingEngine.js';

const __filename = fileURLToPath(import.meta.url);

const prisma = new PrismaClient();

export async function seedDatabase() {
  console.log('[seed] Resetting relational tables for clean DataStraw Workforce seed...');

  // Delete in dependency-safe order
  await prisma.aiMessage.deleteMany();
  await prisma.aiConversation.deleteMany();
  await prisma.auditLog.deleteMany();
  await prisma.notification.deleteMany();
  await prisma.rosterApproval.deleteMany();
  await prisma.rosterConflict.deleteMany();
  await prisma.rosterAssignment.deleteMany();
  await prisma.rosterVersion.deleteMany();
  await prisma.roster.deleteMany();
  await prisma.leaveRequest.deleteMany();
  await prisma.employeeAvailability.deleteMany();
  await prisma.employeePreference.deleteMany();
  await prisma.weeklyOffRule.deleteMany();
  await prisma.holiday.deleteMany();
  await prisma.coverageRule.deleteMany();
  await prisma.employeeAssignment.deleteMany();
  await prisma.brandProcess.deleteMany();
  await prisma.brand.deleteMany();
  await prisma.employeeQualifiedProcess.deleteMany();
  await prisma.processRequiredSkill.deleteMany();
  await prisma.process.deleteMany();
  await prisma.employeeSkill.deleteMany();
  await prisma.skill.deleteMany();
  await prisma.pod.updateMany({ data: { podLeadId: null } });
  await prisma.employee.deleteMany();
  await prisma.pod.deleteMany();
  await prisma.shift.deleteMany();
  await prisma.user.deleteMany();

  const passwordHashes = {
    admin: await bcrypt.hash('Admin@123', 10),
    manager: await bcrypt.hash('Manager@123', 10),
    podLead: await bcrypt.hash('PodLead@123', 10),
    teamLead: await bcrypt.hash('TeamLead@123', 10),
    employee: await bcrypt.hash('Employee@123', 10),
  };

  // 1. Shifts
  const shiftDefs = [
    { code: 'SHIFT-GEN', name: 'General Day Shift', startTime: '09:00', endTime: '18:00', durationHours: 8, isOvernight: false, colorHex: '#2563EB' },
    { code: 'SHIFT-AM', name: 'Morning Operations Shift', startTime: '06:00', endTime: '15:00', durationHours: 8, isOvernight: false, colorHex: '#06B6D4' },
    { code: 'SHIFT-PM', name: 'Evening Operations Shift', startTime: '14:00', endTime: '23:00', durationHours: 8, isOvernight: false, colorHex: '#7C3AED' },
    { code: 'SHIFT-NIGHT', name: 'Night Coverage Shift', startTime: '22:00', endTime: '07:00', durationHours: 8, isOvernight: true, colorHex: '#172554' },
  ];
  const shifts = {};
  for (const s of shiftDefs) {
    shifts[s.code] = await prisma.shift.create({ data: s });
  }

  // 2. Skills
  const skillDefs = [
    { code: 'SKL-CS', name: 'Omnichannel Customer Support', category: 'Support' },
    { code: 'SKL-ACC', name: 'Abandoned Cart Recovery', category: 'Conversion' },
    { code: 'SKL-RET', name: 'Retention & Winback', category: 'Growth' },
    { code: 'SKL-NDR', name: 'NDR & Logistics Resolution', category: 'Fulfillment' },
    { code: 'SKL-ORD', name: 'Order Management & WMS', category: 'Fulfillment' },
    { code: 'SKL-ESC', name: 'Tier-2 Escalation Handling', category: 'Support' },
    { code: 'SKL-SALES', name: 'Consultative Sales Support', category: 'Conversion' },
    { code: 'SKL-QA', name: 'Quality Assurance & Auditing', category: 'Quality' },
  ];
  const skills = {};
  for (const sk of skillDefs) {
    skills[sk.code] = await prisma.skill.create({ data: sk });
  }

  // 3. Processes
  const processDefs = [
    {
      code: 'CS',
      name: 'Customer Support (CS)',
      description: 'Inbound omnichannel ticket, chat, and email support for end customers.',
      operationalRules: 'SLA under 15m response; requires minimum 1 certified agent per operating shift.',
      defaultCalendarType: 'OPERATE_365',
      defaultMinStaffing: 1,
      operatingDays: [0, 1, 2, 3, 4, 5, 6],
      defaultShiftId: shifts['SHIFT-GEN'].id,
      reqSkills: ['SKL-CS'],
    },
    {
      code: 'ACC',
      name: 'Abandoned Cart Conversion (ACC)',
      description: 'Proactive outreach to recover high-intent checkout drop-offs.',
      operationalRules: 'Operates daily except major public holidays; outbound follow-up cadence.',
      defaultCalendarType: 'DAILY_EXCEPT_HOLIDAYS',
      defaultMinStaffing: 1,
      operatingDays: [0, 1, 2, 3, 4, 5, 6],
      defaultShiftId: shifts['SHIFT-AM'].id,
      reqSkills: ['SKL-ACC', 'SKL-SALES'],
    },
    {
      code: 'RET',
      name: 'Retention',
      description: 'Subscription save desk, loyalty engagement, and churn prevention.',
      operationalRules: 'Mon-Sat operations with Sundays and public holidays off.',
      defaultCalendarType: 'SUNDAYS_AND_HOLIDAYS_OFF',
      defaultMinStaffing: 1,
      operatingDays: [1, 2, 3, 4, 5, 6],
      defaultShiftId: shifts['SHIFT-GEN'].id,
      reqSkills: ['SKL-RET'],
    },
    {
      code: 'NDR',
      name: 'Non-Delivery Report Management (NDR)',
      description: 'Courier coordination and failed-delivery re-attempt resolution.',
      operationalRules: 'Mon-Sat operations synced with carrier dispatch hubs.',
      defaultCalendarType: 'SUNDAYS_AND_HOLIDAYS_OFF',
      defaultMinStaffing: 1,
      operatingDays: [1, 2, 3, 4, 5, 6],
      defaultShiftId: shifts['SHIFT-AM'].id,
      reqSkills: ['SKL-NDR'],
    },
    {
      code: 'ORD',
      name: 'Order Management',
      description: 'Order verification, COD confirmation, and fulfillment exception triage.',
      operationalRules: '365-day continuous order processing for high-velocity brands.',
      defaultCalendarType: 'OPERATE_365',
      defaultMinStaffing: 1,
      operatingDays: [0, 1, 2, 3, 4, 5, 6],
      defaultShiftId: shifts['SHIFT-GEN'].id,
      reqSkills: ['SKL-ORD'],
    },
    {
      code: 'ESC',
      name: 'Escalation Management',
      description: 'Executive & social escalation triage and chargeback defense.',
      operationalRules: 'Mon-Sat senior specialist coverage; public holidays off.',
      defaultCalendarType: 'SUNDAYS_AND_HOLIDAYS_OFF',
      defaultMinStaffing: 1,
      operatingDays: [1, 2, 3, 4, 5, 6],
      defaultShiftId: shifts['SHIFT-PM'].id,
      reqSkills: ['SKL-ESC', 'SKL-CS'],
    },
    {
      code: 'SALES',
      name: 'Sales Support',
      description: 'Pre-purchase product guidance, B2B quote desk, and concierge sales.',
      operationalRules: 'Mon-Fri core business hours coverage unless overridden.',
      defaultCalendarType: 'CUSTOM_DAYS',
      defaultMinStaffing: 1,
      operatingDays: [1, 2, 3, 4, 5],
      defaultShiftId: shifts['SHIFT-GEN'].id,
      reqSkills: ['SKL-SALES'],
    },
    {
      code: 'QA',
      name: 'Quality Assurance',
      description: 'Ticket calibration, CSAT auditing, and SOP compliance reviews.',
      operationalRules: 'Mon-Fri auditing cycle; Sundays and public holidays off.',
      defaultCalendarType: 'SUNDAYS_AND_HOLIDAYS_OFF',
      defaultMinStaffing: 1,
      operatingDays: [1, 2, 3, 4, 5],
      defaultShiftId: shifts['SHIFT-GEN'].id,
      reqSkills: ['SKL-QA'],
    },
  ];
  const processes = {};
  for (const p of processDefs) {
    const { reqSkills, ...procData } = p;
    const created = await prisma.process.create({ data: procData });
    processes[p.code] = created;
    for (const skCode of reqSkills) {
      await prisma.processRequiredSkill.create({
        data: { processId: created.id, skillId: skills[skCode].id, minimumLevel: 2 },
      });
    }
  }

  // 4. Operational Pods (4 Pods)
  const podDefs = [
    { code: 'POD-ALPHA', name: 'Alpha Commerce Pod', description: 'Luxury retail, lifestyle & activewear dedicated accounts.' },
    { code: 'POD-BETA', name: 'Beta Growth Pod', description: 'High-velocity D2C consumables and multi-process consumer electronics.' },
    { code: 'POD-GAMMA', name: 'Gamma Retention Pod', description: 'Skincare, home goods, and high-touch apparel retention pod.' },
    { code: 'POD-DELTA', name: 'Delta Enterprise Pod', description: 'Enterprise audio, multi-brand cross-skilled & Tier-2 escalation pod.' },
  ];
  const pods = {};
  for (const pd of podDefs) {
    pods[pd.code] = await prisma.pod.create({ data: pd });
  }

  // 5. System Users (Super Admin & Operations Manager)
  const superAdminUser = await prisma.user.create({
    data: {
      email: 'admin@datastraw.com',
      passwordHash: passwordHashes.admin,
      fullName: 'Vikramaditya Sen',
      role: 'SUPER_ADMIN',
      status: 'ACTIVE',
    },
  });

  const opsManagerUser = await prisma.user.create({
    data: {
      email: 'ops.manager@datastraw.com',
      passwordHash: passwordHashes.manager,
      fullName: 'Ananya Deshmukh',
      role: 'OPERATIONS_MANAGER',
      status: 'ACTIVE',
    },
  });

  // 6. 38 Employees across 4 Pods (Exceeds minimum 36 requirement)
  const employeeSpecs = [
    // POD-ALPHA (10 employees)
    { code: 'EMP001', name: 'Elena Vance', email: 'pod.alpha@datastraw.com', role: 'POD_LEAD', pod: 'POD-ALPHA', designation: 'Pod Lead — Alpha Commerce', shift: 'SHIFT-GEN', pattern: 'SUNDAY_ONLY', offDays: [0], cal: 'SUNDAYS_AND_HOLIDAYS_OFF', opDays: [1,2,3,4,5,6], skills: ['SKL-CS','SKL-ESC','SKL-QA'], procs: ['CS','ESC','QA'], isPodLead: true },
    { code: 'EMP002', name: 'Marcus Sterling', email: 'team.lead@datastraw.com', role: 'TEAM_LEADER', pod: 'POD-ALPHA', designation: 'Team Leader — Alpha Ops', shift: 'SHIFT-GEN', pattern: 'ROTATIONAL', offDays: [2], cal: 'DAILY_EXCEPT_HOLIDAYS', opDays: [0,1,3,4,5,6], skills: ['SKL-CS','SKL-ACC','SKL-ORD','SKL-ESC'], procs: ['CS','ACC','ORD','ESC'] },
    { code: 'EMP003', name: 'Rohan Kulkarni', email: 'rohan.kulkarni@datastraw.com', role: 'EMPLOYEE', pod: 'POD-ALPHA', designation: 'Senior Float Specialist', shift: 'SHIFT-GEN', pattern: 'ROTATIONAL', offDays: [3], cal: 'OPERATE_365', opDays: [0,1,2,4,5,6], skills: ['SKL-CS','SKL-ORD','SKL-ACC','SKL-NDR'], procs: ['CS','ORD','ACC','NDR'] },
    { code: 'EMP004', name: 'Meera Iyer', email: 'meera.iyer@datastraw.com', role: 'EMPLOYEE', pod: 'POD-ALPHA', designation: 'Cross-Brand Specialist', shift: 'SHIFT-AM', pattern: 'ROTATIONAL', offDays: [4], cal: 'OPERATE_365', opDays: [0,1,2,3,5,6], skills: ['SKL-CS','SKL-ACC','SKL-RET'], procs: ['CS','ACC','RET'] },
    { code: 'EMP005', name: 'Priya Nair', email: 'employee@datastraw.com', role: 'EMPLOYEE', pod: 'POD-ALPHA', designation: 'Dedicated Brand Specialist', shift: 'SHIFT-GEN', pattern: 'ROTATIONAL', offDays: [1], cal: 'OPERATE_365', opDays: [0,2,3,4,5,6], skills: ['SKL-CS','SKL-ORD','SKL-ACC'], procs: ['CS','ORD','ACC'] },
    { code: 'EMP006', name: 'Liam OConnor', email: 'liam.oconnor@datastraw.com', role: 'EMPLOYEE', pod: 'POD-ALPHA', designation: 'Dedicated Brand Specialist', shift: 'SHIFT-GEN', pattern: 'SUNDAY_ONLY', offDays: [0], cal: 'DAILY_EXCEPT_HOLIDAYS', opDays: [1,2,3,4,5,6], skills: ['SKL-CS','SKL-NDR','SKL-ORD'], procs: ['CS','NDR','ORD'] },
    { code: 'EMP007', name: 'Sofia Martinez', email: 'sofia.martinez@datastraw.com', role: 'EMPLOYEE', pod: 'POD-ALPHA', designation: 'Dedicated Brand Specialist', shift: 'SHIFT-GEN', pattern: 'SUNDAY_ONLY', offDays: [0], cal: 'SUNDAYS_AND_HOLIDAYS_OFF', opDays: [1,2,3,4,5,6], skills: ['SKL-CS','SKL-RET'], procs: ['CS','RET'] },
    { code: 'EMP008', name: 'Karan Malhotra', email: 'karan.malhotra@datastraw.com', role: 'EMPLOYEE', pod: 'POD-ALPHA', designation: 'Operations Backup Specialist', shift: 'SHIFT-PM', pattern: 'ROTATIONAL', offDays: [5], cal: 'OPERATE_365', opDays: [0,1,2,3,4,6], skills: ['SKL-CS','SKL-ORD','SKL-NDR','SKL-ESC'], procs: ['CS','ORD','NDR','ESC'] },
    { code: 'EMP009', name: 'Neha Verma', email: 'neha.verma@datastraw.com', role: 'EMPLOYEE', pod: 'POD-ALPHA', designation: 'Retention & Cart Specialist', shift: 'SHIFT-AM', pattern: 'SUNDAY_ONLY', offDays: [0], cal: 'DAILY_EXCEPT_HOLIDAYS', opDays: [1,2,3,4,5,6], skills: ['SKL-ACC','SKL-RET','SKL-SALES'], procs: ['ACC','RET','SALES'] },
    { code: 'EMP010', name: 'Daniel Cho', email: 'daniel.cho@datastraw.com', role: 'EMPLOYEE', pod: 'POD-ALPHA', designation: 'Fulfillment & QA Associate', shift: 'SHIFT-GEN', pattern: 'SATURDAY_SUNDAY', offDays: [0,6], cal: 'SUNDAYS_AND_HOLIDAYS_OFF', opDays: [1,2,3,4,5], skills: ['SKL-NDR','SKL-QA','SKL-ORD'], procs: ['NDR','QA','ORD'] },

    // POD-BETA (10 employees)
    { code: 'EMP011', name: 'Noah Bennett', email: 'pod.beta@datastraw.com', role: 'POD_LEAD', pod: 'POD-BETA', designation: 'Pod Lead — Beta Growth', shift: 'SHIFT-GEN', pattern: 'SUNDAY_ONLY', offDays: [0], cal: 'SUNDAYS_AND_HOLIDAYS_OFF', opDays: [1,2,3,4,5,6], skills: ['SKL-CS','SKL-ACC','SKL-ESC','SKL-QA'], procs: ['CS','ACC','ESC','QA'], isPodLead: true },
    { code: 'EMP012', name: 'Hannah Kim', email: 'hannah.kim@datastraw.com', role: 'TEAM_LEADER', pod: 'POD-BETA', designation: 'Team Leader — Beta Ops', shift: 'SHIFT-AM', pattern: 'ROTATIONAL', offDays: [2], cal: 'OPERATE_365', opDays: [0,1,3,4,5,6], skills: ['SKL-CS','SKL-NDR','SKL-ORD','SKL-ESC'], procs: ['CS','NDR','ORD','ESC'] },
    { code: 'EMP013', name: 'Dev Patel', email: 'dev.patel@datastraw.com', role: 'EMPLOYEE', pod: 'POD-BETA', designation: 'Dedicated Brand Specialist', shift: 'SHIFT-GEN', pattern: 'ROTATIONAL', offDays: [3], cal: 'OPERATE_365', opDays: [0,1,2,4,5,6], skills: ['SKL-CS','SKL-ORD','SKL-ACC'], procs: ['CS','ORD','ACC'] },
    { code: 'EMP014', name: 'Chloe Brooks', email: 'chloe.brooks@datastraw.com', role: 'EMPLOYEE', pod: 'POD-BETA', designation: 'Dedicated Brand Specialist', shift: 'SHIFT-GEN', pattern: 'SUNDAY_ONLY', offDays: [0], cal: 'DAILY_EXCEPT_HOLIDAYS', opDays: [1,2,3,4,5,6], skills: ['SKL-CS','SKL-ACC','SKL-SALES'], procs: ['CS','ACC','SALES'] },
    { code: 'EMP015', name: 'Arjun Sharma', email: 'arjun.sharma@datastraw.com', role: 'EMPLOYEE', pod: 'POD-BETA', designation: 'Multi-Process CS & ACC Specialist', shift: 'SHIFT-AM', pattern: 'ROTATIONAL', offDays: [1], cal: 'OPERATE_365', opDays: [0,2,3,4,5,6], skills: ['SKL-CS','SKL-ACC','SKL-SALES'], procs: ['CS','ACC','SALES'] },
    { code: 'EMP016', name: 'Tessa Laurent', email: 'tessa.laurent@datastraw.com', role: 'EMPLOYEE', pod: 'POD-BETA', designation: 'Multi-Process CS & NDR Specialist', shift: 'SHIFT-GEN', pattern: 'SUNDAY_ONLY', offDays: [0], cal: 'DAILY_EXCEPT_HOLIDAYS', opDays: [1,2,3,4,5,6], skills: ['SKL-CS','SKL-NDR','SKL-ORD'], procs: ['CS','NDR','ORD'] },
    { code: 'EMP017', name: 'Siddharth Rao', email: 'siddharth.rao@datastraw.com', role: 'EMPLOYEE', pod: 'POD-BETA', designation: 'Escalation & ACC Specialist', shift: 'SHIFT-PM', pattern: 'ROTATIONAL', offDays: [4], cal: 'DAILY_EXCEPT_HOLIDAYS', opDays: [0,1,2,3,5,6], skills: ['SKL-ESC','SKL-ACC','SKL-CS'], procs: ['ESC','ACC','CS'] },
    { code: 'EMP018', name: 'Grace Miller', email: 'grace.miller@datastraw.com', role: 'EMPLOYEE', pod: 'POD-BETA', designation: 'Pod Float Specialist', shift: 'SHIFT-GEN', pattern: 'ROTATIONAL', offDays: [5], cal: 'OPERATE_365', opDays: [0,1,2,3,4,6], skills: ['SKL-CS','SKL-ORD','SKL-NDR','SKL-ACC'], procs: ['CS','ORD','NDR','ACC'] },
    { code: 'EMP019', name: 'Kabir Joshi', email: 'kabir.joshi@datastraw.com', role: 'EMPLOYEE', pod: 'POD-BETA', designation: 'Cart Recovery Associate', shift: 'SHIFT-AM', pattern: 'ROTATIONAL', offDays: [6], cal: 'OPERATE_365', opDays: [0,1,2,3,4,5], skills: ['SKL-ACC','SKL-SALES','SKL-CS'], procs: ['ACC','SALES','CS'] },
    { code: 'EMP020', name: 'Isabella Rossi', email: 'isabella.rossi@datastraw.com', role: 'EMPLOYEE', pod: 'POD-BETA', designation: 'Night Operations Specialist', shift: 'SHIFT-NIGHT', pattern: 'ROTATIONAL', offDays: [2], cal: 'OPERATE_365', opDays: [0,1,3,4,5,6], skills: ['SKL-CS','SKL-ORD','SKL-ESC'], procs: ['CS','ORD','ESC'] },

    // POD-GAMMA (9 employees)
    { code: 'EMP021', name: 'Ethan Brooks', email: 'ethan.brooks@datastraw.com', role: 'EMPLOYEE', pod: 'POD-GAMMA', designation: 'Dedicated Brand Specialist', shift: 'SHIFT-GEN', pattern: 'SUNDAY_ONLY', offDays: [0], cal: 'SUNDAYS_AND_HOLIDAYS_OFF', opDays: [1,2,3,4,5,6], skills: ['SKL-CS','SKL-RET'], procs: ['CS','RET'] },
    { code: 'EMP022', name: 'Zara Hassan', email: 'zara.hassan@datastraw.com', role: 'EMPLOYEE', pod: 'POD-GAMMA', designation: 'Dedicated Brand Specialist', shift: 'SHIFT-GEN', pattern: 'SUNDAY_ONLY', offDays: [0], cal: 'CUSTOM_DAYS', opDays: [1,2,3,4,5,6], skills: ['SKL-CS','SKL-NDR','SKL-ORD'], procs: ['CS','NDR','ORD'] },
    { code: 'EMP023', name: 'Lucas Alvarez', email: 'pod.gamma@datastraw.com', role: 'POD_LEAD', pod: 'POD-GAMMA', designation: 'Pod Lead — Gamma Retention', shift: 'SHIFT-GEN', pattern: 'SUNDAY_ONLY', offDays: [0], cal: 'SUNDAYS_AND_HOLIDAYS_OFF', opDays: [1,2,3,4,5,6], skills: ['SKL-CS','SKL-RET','SKL-QA','SKL-ESC'], procs: ['CS','RET','QA','ESC'], isPodLead: true },
    { code: 'EMP024', name: 'Maya Lin', email: 'maya.lin@datastraw.com', role: 'TEAM_LEADER', pod: 'POD-GAMMA', designation: 'Team Leader — Gamma Ops', shift: 'SHIFT-GEN', pattern: 'ROTATIONAL', offDays: [1], cal: 'DAILY_EXCEPT_HOLIDAYS', opDays: [0,2,3,4,5,6], skills: ['SKL-CS','SKL-RET','SKL-ORD','SKL-QA'], procs: ['CS','RET','ORD','QA'] },
    { code: 'EMP025', name: 'Aisha Kapoor', email: 'aisha.kapoor@datastraw.com', role: 'EMPLOYEE', pod: 'POD-GAMMA', designation: 'Shared Retention & CS Specialist', shift: 'SHIFT-GEN', pattern: 'SUNDAY_ONLY', offDays: [0], cal: 'DAILY_EXCEPT_HOLIDAYS', opDays: [1,2,3,4,5,6], skills: ['SKL-CS','SKL-RET','SKL-ORD'], procs: ['CS','RET','ORD'] },
    { code: 'EMP026', name: 'Benjamin Wright', email: 'benjamin.wright@datastraw.com', role: 'EMPLOYEE', pod: 'POD-GAMMA', designation: 'Order & Retention Associate', shift: 'SHIFT-AM', pattern: 'ROTATIONAL', offDays: [3], cal: 'DAILY_EXCEPT_HOLIDAYS', opDays: [0,1,2,4,5,6], skills: ['SKL-ORD','SKL-RET','SKL-CS'], procs: ['ORD','RET','CS'] },
    { code: 'EMP027', name: 'Sana Qureshi', email: 'sana.qureshi@datastraw.com', role: 'EMPLOYEE', pod: 'POD-GAMMA', designation: 'QA & CS Specialist', shift: 'SHIFT-GEN', pattern: 'SATURDAY_SUNDAY', offDays: [0,6], cal: 'SUNDAYS_AND_HOLIDAYS_OFF', opDays: [1,2,3,4,5], skills: ['SKL-QA','SKL-CS','SKL-ESC'], procs: ['QA','CS','ESC'] },
    { code: 'EMP028', name: 'Oliver Grant', email: 'oliver.grant@datastraw.com', role: 'EMPLOYEE', pod: 'POD-GAMMA', designation: 'Retention Float Specialist', shift: 'SHIFT-PM', pattern: 'ROTATIONAL', offDays: [4], cal: 'DAILY_EXCEPT_HOLIDAYS', opDays: [0,1,2,3,5,6], skills: ['SKL-CS','SKL-RET','SKL-NDR'], procs: ['CS','RET','NDR'] },
    { code: 'EMP029', name: 'Diya Menon', email: 'diya.menon@datastraw.com', role: 'EMPLOYEE', pod: 'POD-GAMMA', designation: 'Order Fulfillment Backup', shift: 'SHIFT-GEN', pattern: 'SUNDAY_ONLY', offDays: [0], cal: 'DAILY_EXCEPT_HOLIDAYS', opDays: [1,2,3,4,5,6], skills: ['SKL-ORD','SKL-NDR','SKL-CS'], procs: ['ORD','NDR','CS'] },

    // POD-DELTA (9 employees)
    { code: 'EMP030', name: 'Vikram Rao', email: 'pod.delta@datastraw.com', role: 'POD_LEAD', pod: 'POD-DELTA', designation: 'Pod Lead — Delta Enterprise', shift: 'SHIFT-GEN', pattern: 'SUNDAY_ONLY', offDays: [0], cal: 'SUNDAYS_AND_HOLIDAYS_OFF', opDays: [1,2,3,4,5,6], skills: ['SKL-ESC','SKL-QA','SKL-CS','SKL-SALES'], procs: ['ESC','QA','CS','SALES'], isPodLead: true },
    { code: 'EMP031', name: 'Claire Dubois', email: 'claire.dubois@datastraw.com', role: 'TEAM_LEADER', pod: 'POD-DELTA', designation: 'Team Leader — Delta Ops', shift: 'SHIFT-PM', pattern: 'ROTATIONAL', offDays: [2], cal: 'DAILY_EXCEPT_HOLIDAYS', opDays: [0,1,3,4,5,6], skills: ['SKL-CS','SKL-ESC','SKL-ORD','SKL-SALES'], procs: ['CS','ESC','ORD','SALES'] },
    { code: 'EMP032', name: 'Owen Gallagher', email: 'owen.gallagher@datastraw.com', role: 'EMPLOYEE', pod: 'POD-DELTA', designation: 'Dedicated Brand Specialist', shift: 'SHIFT-GEN', pattern: 'SUNDAY_ONLY', offDays: [0], cal: 'DAILY_EXCEPT_HOLIDAYS', opDays: [1,2,3,4,5,6], skills: ['SKL-CS','SKL-ESC','SKL-SALES'], procs: ['CS','ESC','SALES'] },
    { code: 'EMP033', name: 'Tanvi Deshpande', email: 'tanvi.deshpande@datastraw.com', role: 'EMPLOYEE', pod: 'POD-DELTA', designation: 'Cross-Brand Escalation Lead', shift: 'SHIFT-GEN', pattern: 'SUNDAY_ONLY', offDays: [0], cal: 'DAILY_EXCEPT_HOLIDAYS', opDays: [1,2,3,4,5,6], skills: ['SKL-ESC','SKL-CS','SKL-ORD','SKL-QA'], procs: ['ESC','CS','ORD','QA'] },
    { code: 'EMP034', name: 'Mateo Silva', email: 'mateo.silva@datastraw.com', role: 'EMPLOYEE', pod: 'POD-DELTA', designation: 'Sales & Cart Specialist', shift: 'SHIFT-GEN', pattern: 'SATURDAY_SUNDAY', offDays: [0,6], cal: 'CUSTOM_DAYS', opDays: [1,2,3,4,5], skills: ['SKL-SALES','SKL-ACC','SKL-CS'], procs: ['SALES','ACC','CS'] },
    { code: 'EMP035', name: 'Nisha Agarwal', email: 'nisha.agarwal@datastraw.com', role: 'EMPLOYEE', pod: 'POD-DELTA', designation: 'QA & Compliance Analyst', shift: 'SHIFT-GEN', pattern: 'SATURDAY_SUNDAY', offDays: [0,6], cal: 'SUNDAYS_AND_HOLIDAYS_OFF', opDays: [1,2,3,4,5], skills: ['SKL-QA','SKL-ESC'], procs: ['QA','ESC'] },
    { code: 'EMP036', name: 'Julian Novak', email: 'julian.novak@datastraw.com', role: 'EMPLOYEE', pod: 'POD-DELTA', designation: 'Enterprise Support Specialist', shift: 'SHIFT-PM', pattern: 'ROTATIONAL', offDays: [5], cal: 'OPERATE_365', opDays: [0,1,2,3,4,6], skills: ['SKL-CS','SKL-ORD','SKL-ESC','SKL-NDR'], procs: ['CS','ORD','ESC','NDR'] },
    { code: 'EMP037', name: 'Ritika Bose', email: 'ritika.bose@datastraw.com', role: 'EMPLOYEE', pod: 'POD-DELTA', designation: 'NDR & Logistics Specialist', shift: 'SHIFT-AM', pattern: 'SUNDAY_ONLY', offDays: [0], cal: 'DAILY_EXCEPT_HOLIDAYS', opDays: [1,2,3,4,5,6], skills: ['SKL-NDR','SKL-ORD','SKL-CS'], procs: ['NDR','ORD','CS'] },
    { code: 'EMP038', name: 'Samuel Boateng', email: 'samuel.boateng@datastraw.com', role: 'EMPLOYEE', pod: 'POD-DELTA', designation: 'Cross-Pod Bench Specialist', shift: 'SHIFT-GEN', pattern: 'ROTATIONAL', offDays: [6], cal: 'OPERATE_365', opDays: [0,1,2,3,4,5], skills: ['SKL-CS','SKL-ACC','SKL-RET','SKL-ORD','SKL-NDR'], procs: ['CS','ACC','RET','ORD','NDR'] },
  ];

  const employees = {};
  const podLeadIds = {};

  for (const spec of employeeSpecs) {
    const hash =
      spec.role === 'POD_LEAD'
        ? passwordHashes.podLead
        : spec.role === 'TEAM_LEADER'
        ? passwordHashes.teamLead
        : passwordHashes.employee;

    const user = await prisma.user.create({
      data: {
        email: spec.email,
        passwordHash: hash,
        fullName: spec.name,
        role: spec.role,
        status: 'ACTIVE',
      },
    });

    const emp = await prisma.employee.create({
      data: {
        employeeCode: spec.code,
        userId: user.id,
        fullName: spec.name,
        email: spec.email,
        phone: `+1-555-01${spec.code.slice(-2)}`,
        department: 'Client Operations',
        designation: spec.designation,
        podId: pods[spec.pod].id,
        joiningDate: toUtcDate(2025, 3, 10),
        employmentStatus: 'ACTIVE',
        workingHoursPerDay: 8,
        maxWeeklyHours: 48,
        shiftPreferenceId: shifts[spec.shift].id,
        weeklyOffPattern: spec.pattern,
        availabilityStatus: 'AVAILABLE',
        calendarRuleType: spec.cal,
        operatingDays: spec.opDays,
        leaveBalanceAnnual: 18,
        leaveBalanceSick: 10,
        leaveBalanceCompOff: 2,
      },
    });

    employees[spec.code] = emp;

    if (spec.isPodLead) {
      podLeadIds[spec.pod] = emp.id;
      await prisma.pod.update({
        where: { id: pods[spec.pod].id },
        data: { podLeadId: emp.id },
      });
    }

    // Skills
    for (let i = 0; i < spec.skills.length; i += 1) {
      await prisma.employeeSkill.create({
        data: {
          employeeId: emp.id,
          skillId: skills[spec.skills[i]].id,
          proficiencyLevel: i === 0 ? 5 : 4,
        },
      });
    }

    // Qualified processes
    for (let i = 0; i < spec.procs.length; i += 1) {
      await prisma.employeeQualifiedProcess.create({
        data: {
          employeeId: emp.id,
          processId: processes[spec.procs[i]].id,
          isPrimary: i === 0,
        },
      });
    }

    // Preferences & WeeklyOffRule
    await prisma.employeePreference.create({
      data: {
        employeeId: emp.id,
        preferredShiftId: shifts[spec.shift].id,
        preferredOffDays: spec.offDays,
        avoidedOffDays: [],
        maxShiftsPerWeek: spec.offDays.length >= 2 ? 5 : 6,
        maxBrandsSimultaneous: 2,
      },
    });

    await prisma.weeklyOffRule.create({
      data: {
        employeeId: emp.id,
        podId: pods[spec.pod].id,
        ruleName: `${spec.code} Weekly Off Pattern`,
        patternType: spec.pattern,
        offDays: spec.offDays,
        maxConsecutiveWorkDays: 6,
        minWeeklyOffsPerMonth: 4,
        effectiveFrom: toUtcDate(2026, 1, 1),
      },
    });
  }

  // Link Pod Leads as reporting managers for non-lead employees in each pod
  for (const spec of employeeSpecs) {
    if (!spec.isPodLead && podLeadIds[spec.pod]) {
      await prisma.employee.update({
        where: { id: employees[spec.code].id },
        data: { podLeadId: podLeadIds[spec.pod] },
      });
    }
  }

  // 7. 10 Fictional Brands (8 single-resource 80%, 2 multi-resource 20%)
  const brandDefs = [
    {
      brandCode: 'BRD-001',
      name: 'Velora Luxe',
      description: 'Luxury fashion & accessories client requiring 365-day white-glove support.',
      clientContactName: 'Camille Laurent',
      clientContactEmail: 'camille@veloraluxe.example',
      clientContactPhone: '+1-212-555-0101',
      pod: 'POD-ALPHA',
      calendarRuleType: 'OPERATE_365',
      operatingDays: [0, 1, 2, 3, 4, 5, 6],
      priority: 'CRITICAL',
      minStaffingTotal: 1,
      isSingleResource: true,
      rulesSummary: '365-day continuous coverage including public holidays; 1 dedicated specialist.',
      processes: [
        { code: 'CS', calendarRuleType: 'OPERATE_365', operatingDays: [0,1,2,3,4,5,6], minStaffing: 1, shift: 'SHIFT-GEN', respectPublicHolidays: false },
        { code: 'ORD', calendarRuleType: 'OPERATE_365', operatingDays: [0,1,2,3,4,5,6], minStaffing: 1, shift: 'SHIFT-GEN', respectPublicHolidays: false },
      ],
    },
    {
      brandCode: 'BRD-002',
      name: 'Kinetix Gear',
      description: 'Performance cycling & outdoor equipment brand.',
      clientContactName: 'Trevor Vance',
      clientContactEmail: 'trevor@kinetixgear.example',
      clientContactPhone: '+1-303-555-0102',
      pod: 'POD-ALPHA',
      calendarRuleType: 'DAILY_EXCEPT_HOLIDAYS',
      operatingDays: [0, 1, 2, 3, 4, 5, 6],
      priority: 'HIGH',
      minStaffingTotal: 1,
      isSingleResource: true,
      rulesSummary: 'Daily operations excluding public holidays; single dedicated specialist.',
      processes: [
        { code: 'CS', calendarRuleType: 'DAILY_EXCEPT_HOLIDAYS', operatingDays: [0,1,2,3,4,5,6], minStaffing: 1, shift: 'SHIFT-GEN', respectPublicHolidays: true },
        { code: 'NDR', calendarRuleType: 'SUNDAYS_AND_HOLIDAYS_OFF', operatingDays: [1,2,3,4,5,6], minStaffing: 1, shift: 'SHIFT-GEN', respectPublicHolidays: true },
      ],
    },
    {
      brandCode: 'BRD-003',
      name: 'Aurelia Botanics',
      description: 'Organic wellness and botanical apothecary.',
      clientContactName: 'Clara Thorne',
      clientContactEmail: 'clara@aureliabotanics.example',
      clientContactPhone: '+1-415-555-0103',
      pod: 'POD-ALPHA',
      calendarRuleType: 'SUNDAYS_AND_HOLIDAYS_OFF',
      operatingDays: [1, 2, 3, 4, 5, 6],
      priority: 'MEDIUM',
      minStaffingTotal: 1,
      isSingleResource: true,
      rulesSummary: 'Monday-Saturday operations; Sundays and client/public holidays off.',
      processes: [
        { code: 'CS', calendarRuleType: 'SUNDAYS_AND_HOLIDAYS_OFF', operatingDays: [1,2,3,4,5,6], minStaffing: 1, shift: 'SHIFT-GEN', respectPublicHolidays: true },
        { code: 'RET', calendarRuleType: 'SUNDAYS_AND_HOLIDAYS_OFF', operatingDays: [1,2,3,4,5,6], minStaffing: 1, shift: 'SHIFT-GEN', respectPublicHolidays: true },
      ],
    },
    {
      brandCode: 'BRD-004',
      name: 'Nordic Brew Co.',
      description: 'Specialty coffee subscription & espresso hardware.',
      clientContactName: 'Soren Lindqvist',
      clientContactEmail: 'soren@nordicbrew.example',
      clientContactPhone: '+1-206-555-0104',
      pod: 'POD-BETA',
      calendarRuleType: 'OPERATE_365',
      operatingDays: [0, 1, 2, 3, 4, 5, 6],
      priority: 'HIGH',
      minStaffingTotal: 1,
      isSingleResource: true,
      rulesSummary: '365-day coffee subscription support; single primary specialist with Beta backups.',
      processes: [
        { code: 'CS', calendarRuleType: 'OPERATE_365', operatingDays: [0,1,2,3,4,5,6], minStaffing: 1, shift: 'SHIFT-GEN', respectPublicHolidays: false },
        { code: 'ACC', calendarRuleType: 'DAILY_EXCEPT_HOLIDAYS', operatingDays: [0,1,2,3,4,5,6], minStaffing: 1, shift: 'SHIFT-GEN', respectPublicHolidays: true },
      ],
    },
    {
      brandCode: 'BRD-005',
      name: 'Solstice Active',
      description: 'Athleisure & performance apparel label.',
      clientContactName: 'Maya Chen',
      clientContactEmail: 'maya@solsticeactive.example',
      clientContactPhone: '+1-310-555-0105',
      pod: 'POD-BETA',
      calendarRuleType: 'DAILY_EXCEPT_HOLIDAYS',
      operatingDays: [0, 1, 2, 3, 4, 5, 6],
      priority: 'MEDIUM',
      minStaffingTotal: 1,
      isSingleResource: true,
      rulesSummary: 'Daily operations except public holidays; 1 dedicated agent.',
      processes: [
        { code: 'CS', calendarRuleType: 'DAILY_EXCEPT_HOLIDAYS', operatingDays: [0,1,2,3,4,5,6], minStaffing: 1, shift: 'SHIFT-GEN', respectPublicHolidays: true },
        { code: 'SALES', calendarRuleType: 'CUSTOM_DAYS', operatingDays: [1,2,3,4,5], minStaffing: 1, shift: 'SHIFT-GEN', respectPublicHolidays: true },
      ],
    },
    {
      brandCode: 'BRD-006',
      name: 'Verve Skincare',
      description: 'Dermatologist-formulated skincare line.',
      clientContactName: 'Nadia Al-Mansoor',
      clientContactEmail: 'nadia@verveskin.example',
      clientContactPhone: '+1-646-555-0106',
      pod: 'POD-GAMMA',
      calendarRuleType: 'SUNDAYS_AND_HOLIDAYS_OFF',
      operatingDays: [1, 2, 3, 4, 5, 6],
      priority: 'HIGH',
      minStaffingTotal: 1,
      isSingleResource: true,
      rulesSummary: 'Mon-Sat operations; Sundays & holidays off; shared retention support.',
      processes: [
        { code: 'CS', calendarRuleType: 'SUNDAYS_AND_HOLIDAYS_OFF', operatingDays: [1,2,3,4,5,6], minStaffing: 1, shift: 'SHIFT-GEN', respectPublicHolidays: true },
        { code: 'RET', calendarRuleType: 'SUNDAYS_AND_HOLIDAYS_OFF', operatingDays: [1,2,3,4,5,6], minStaffing: 1, shift: 'SHIFT-GEN', respectPublicHolidays: true },
      ],
    },
    {
      brandCode: 'BRD-007',
      name: 'TerraCraft Home',
      description: 'Artisanal ceramics and sustainable home furnishings.',
      clientContactName: 'jonah@terracraft.example',
      clientContactEmail: 'jonah@terracraft.example',
      clientContactPhone: '+1-512-555-0107',
      pod: 'POD-GAMMA',
      calendarRuleType: 'CUSTOM_DAYS',
      operatingDays: [1, 2, 3, 4, 5, 6],
      priority: 'MEDIUM',
      minStaffingTotal: 1,
      isSingleResource: true,
      rulesSummary: 'Custom Mon-Sat shipping & support schedule.',
      processes: [
        { code: 'CS', calendarRuleType: 'CUSTOM_DAYS', operatingDays: [1,2,3,4,5,6], minStaffing: 1, shift: 'SHIFT-GEN', respectPublicHolidays: true },
        { code: 'NDR', calendarRuleType: 'CUSTOM_DAYS', operatingDays: [1,2,3,4,5,6], minStaffing: 1, shift: 'SHIFT-GEN', respectPublicHolidays: true },
      ],
    },
    {
      brandCode: 'BRD-008',
      name: 'Lumen Audio',
      description: 'Hi-Fi headphones, studio monitors, and acoustic accessories.',
      clientContactName: 'Henrik Sato',
      clientContactEmail: 'henrik@lumenaudio.example',
      clientContactPhone: '+1-408-555-0108',
      pod: 'POD-DELTA',
      calendarRuleType: 'DAILY_EXCEPT_HOLIDAYS',
      operatingDays: [0, 1, 2, 3, 4, 5, 6],
      priority: 'HIGH',
      minStaffingTotal: 1,
      isSingleResource: true,
      rulesSummary: 'Daily operations except holidays; high-priority warranty & sales desk.',
      processes: [
        { code: 'CS', calendarRuleType: 'DAILY_EXCEPT_HOLIDAYS', operatingDays: [0,1,2,3,4,5,6], minStaffing: 1, shift: 'SHIFT-GEN', respectPublicHolidays: true },
        { code: 'ESC', calendarRuleType: 'SUNDAYS_AND_HOLIDAYS_OFF', operatingDays: [1,2,3,4,5,6], minStaffing: 1, shift: 'SHIFT-GEN', respectPublicHolidays: true },
      ],
    },
    {
      brandCode: 'BRD-009',
      name: 'Apex Electronics',
      description: 'Flagship multi-process consumer electronics & smart home brand.',
      clientContactName: 'Rachel Sterling',
      clientContactEmail: 'rachel@apexelectronics.example',
      clientContactPhone: '+1-650-555-0109',
      pod: 'POD-BETA',
      calendarRuleType: 'OPERATE_365',
      operatingDays: [0, 1, 2, 3, 4, 5, 6],
      priority: 'CRITICAL',
      minStaffingTotal: 3,
      isSingleResource: false,
      rulesSummary: 'Multi-resource account with process-specific calendars (CS 365d, NDR Mon-Sat, ESC Mon-Sat).',
      processes: [
        { code: 'CS', calendarRuleType: 'OPERATE_365', operatingDays: [0,1,2,3,4,5,6], minStaffing: 2, shift: 'SHIFT-AM', respectPublicHolidays: false },
        { code: 'ACC', calendarRuleType: 'DAILY_EXCEPT_HOLIDAYS', operatingDays: [0,1,2,3,4,5,6], minStaffing: 1, shift: 'SHIFT-AM', respectPublicHolidays: true },
        { code: 'NDR', calendarRuleType: 'SUNDAYS_AND_HOLIDAYS_OFF', operatingDays: [1,2,3,4,5,6], minStaffing: 1, shift: 'SHIFT-GEN', respectPublicHolidays: true },
        { code: 'ESC', calendarRuleType: 'SUNDAYS_AND_HOLIDAYS_OFF', operatingDays: [1,2,3,4,5,6], minStaffing: 1, shift: 'SHIFT-PM', respectPublicHolidays: true },
      ],
    },
    {
      brandCode: 'BRD-010',
      name: 'Meridian Apparel',
      description: 'Omnichannel seasonal fashion house with shared retention and QA.',
      clientContactName: 'Olivia Thorne',
      clientContactEmail: 'olivia@meridianapparel.example',
      clientContactPhone: '+1-917-555-0110',
      pod: 'POD-GAMMA',
      calendarRuleType: 'DAILY_EXCEPT_HOLIDAYS',
      operatingDays: [0, 1, 2, 3, 4, 5, 6],
      priority: 'CRITICAL',
      minStaffingTotal: 3,
      isSingleResource: false,
      rulesSummary: 'Multi-resource brand with shared CS/Retention/Order & Mon-Fri QA processes.',
      processes: [
        { code: 'CS', calendarRuleType: 'DAILY_EXCEPT_HOLIDAYS', operatingDays: [0,1,2,3,4,5,6], minStaffing: 2, shift: 'SHIFT-GEN', respectPublicHolidays: true },
        { code: 'RET', calendarRuleType: 'SUNDAYS_AND_HOLIDAYS_OFF', operatingDays: [1,2,3,4,5,6], minStaffing: 1, shift: 'SHIFT-GEN', respectPublicHolidays: true },
        { code: 'ORD', calendarRuleType: 'OPERATE_365', operatingDays: [0,1,2,3,4,5,6], minStaffing: 1, shift: 'SHIFT-AM', respectPublicHolidays: false },
        { code: 'QA', calendarRuleType: 'CUSTOM_DAYS', operatingDays: [1,2,3,4,5], minStaffing: 1, shift: 'SHIFT-GEN', respectPublicHolidays: true },
      ],
    },
  ];
  // Fix BRD-007 clientContactName clean string
  brandDefs[6].clientContactName = 'Jonah Mercer';

  const brands = {};
  for (const b of brandDefs) {
    const { pod, processes: bpList, ...brandData } = b;
    const createdBrand = await prisma.brand.create({
      data: {
        ...brandData,
        podId: pods[pod].id,
      },
    });
    brands[b.brandCode] = createdBrand;

    for (const bp of bpList) {
      await prisma.brandProcess.create({
        data: {
          brandId: createdBrand.id,
          processId: processes[bp.code].id,
          calendarRuleType: bp.calendarRuleType,
          operatingDays: bp.operatingDays,
          minStaffing: bp.minStaffing,
          shiftId: shifts[bp.shift].id,
          respectPublicHolidays: bp.respectPublicHolidays,
        },
      });
    }
  }

  // 8. Resource Allocations (EmployeeAssignment)
  // Covers dedicated single-resource brands, multi-resource brands, shared processes, and cross-brand assignments
  const assignmentSpecs = [
    // Single-resource dedicated brands (with cross-trained primary/backup options where realistic)
    { emp: 'EMP005', brand: 'BRD-001', proc: 'CS', shift: 'SHIFT-GEN', pct: 60, primary: true },
    { emp: 'EMP005', brand: 'BRD-001', proc: 'ORD', shift: 'SHIFT-GEN', pct: 40, primary: true },
    { emp: 'EMP003', brand: 'BRD-001', proc: 'CS', shift: 'SHIFT-GEN', pct: 30, primary: false, notes: 'Rotational backup for Velora Luxe' },
    { emp: 'EMP003', brand: 'BRD-001', proc: 'ORD', shift: 'SHIFT-GEN', pct: 20, primary: false, notes: 'Rotational backup for Velora Luxe ORD' },

    { emp: 'EMP006', brand: 'BRD-002', proc: 'CS', shift: 'SHIFT-GEN', pct: 60, primary: true },
    { emp: 'EMP006', brand: 'BRD-002', proc: 'NDR', shift: 'SHIFT-GEN', pct: 40, primary: true },
    { emp: 'EMP008', brand: 'BRD-002', proc: 'CS', shift: 'SHIFT-PM', pct: 25, primary: false, notes: 'Backup pool' },

    { emp: 'EMP007', brand: 'BRD-003', proc: 'CS', shift: 'SHIFT-GEN', pct: 50, primary: true },
    { emp: 'EMP007', brand: 'BRD-003', proc: 'RET', shift: 'SHIFT-GEN', pct: 50, primary: true },

    { emp: 'EMP013', brand: 'BRD-004', proc: 'CS', shift: 'SHIFT-GEN', pct: 60, primary: true },
    { emp: 'EMP013', brand: 'BRD-004', proc: 'ACC', shift: 'SHIFT-GEN', pct: 40, primary: true },
    { emp: 'EMP018', brand: 'BRD-004', proc: 'CS', shift: 'SHIFT-GEN', pct: 30, primary: false, notes: 'Shared Pod Beta backup' },

    { emp: 'EMP014', brand: 'BRD-005', proc: 'CS', shift: 'SHIFT-GEN', pct: 65, primary: true },
    { emp: 'EMP014', brand: 'BRD-005', proc: 'SALES', shift: 'SHIFT-GEN', pct: 35, primary: true },

    { emp: 'EMP021', brand: 'BRD-006', proc: 'CS', shift: 'SHIFT-GEN', pct: 60, primary: true },
    { emp: 'EMP021', brand: 'BRD-006', proc: 'RET', shift: 'SHIFT-GEN', pct: 40, primary: true },
    // Cross-brand shared employee EMP025 across BRD-006 and BRD-010
    { emp: 'EMP025', brand: 'BRD-006', proc: 'RET', shift: 'SHIFT-GEN', pct: 35, primary: false, notes: 'Cross-brand shared retention coverage' },

    { emp: 'EMP022', brand: 'BRD-007', proc: 'CS', shift: 'SHIFT-GEN', pct: 50, primary: true },
    { emp: 'EMP022', brand: 'BRD-007', proc: 'NDR', shift: 'SHIFT-GEN', pct: 50, primary: true },

    { emp: 'EMP032', brand: 'BRD-008', proc: 'CS', shift: 'SHIFT-GEN', pct: 60, primary: true },
    { emp: 'EMP032', brand: 'BRD-008', proc: 'ESC', shift: 'SHIFT-GEN', pct: 40, primary: true },
    // Cross-brand employee EMP033 across BRD-008 and BRD-010
    { emp: 'EMP033', brand: 'BRD-008', proc: 'ESC', shift: 'SHIFT-GEN', pct: 35, primary: false, notes: 'Cross-brand Tier-2 escalation backup' },

    // Multi-resource Brand BRD-009 (Apex Electronics): 3 primary + shared CS + backups
    { emp: 'EMP015', brand: 'BRD-009', proc: 'CS', shift: 'SHIFT-AM', pct: 60, primary: true },
    { emp: 'EMP015', brand: 'BRD-009', proc: 'ACC', shift: 'SHIFT-AM', pct: 40, primary: true },
    { emp: 'EMP016', brand: 'BRD-009', proc: 'CS', shift: 'SHIFT-GEN', pct: 60, primary: true },
    { emp: 'EMP016', brand: 'BRD-009', proc: 'NDR', shift: 'SHIFT-GEN', pct: 40, primary: true },
    { emp: 'EMP017', brand: 'BRD-009', proc: 'ESC', shift: 'SHIFT-PM', pct: 60, primary: true },
    { emp: 'EMP017', brand: 'BRD-009', proc: 'CS', shift: 'SHIFT-PM', pct: 40, primary: false },
    { emp: 'EMP019', brand: 'BRD-009', proc: 'ACC', shift: 'SHIFT-AM', pct: 50, primary: false },
    { emp: 'EMP020', brand: 'BRD-009', proc: 'CS', shift: 'SHIFT-NIGHT', pct: 50, primary: false },

    // Multi-resource Brand BRD-010 (Meridian Apparel): 3 primary + cross-brand shared + backups
    { emp: 'EMP025', brand: 'BRD-010', proc: 'CS', shift: 'SHIFT-GEN', pct: 65, primary: true },
    { emp: 'EMP026', brand: 'BRD-010', proc: 'ORD', shift: 'SHIFT-AM', pct: 60, primary: true },
    { emp: 'EMP026', brand: 'BRD-010', proc: 'CS', shift: 'SHIFT-AM', pct: 40, primary: true },
    { emp: 'EMP027', brand: 'BRD-010', proc: 'QA', shift: 'SHIFT-GEN', pct: 50, primary: true },
    { emp: 'EMP027', brand: 'BRD-010', proc: 'CS', shift: 'SHIFT-GEN', pct: 50, primary: false },
    { emp: 'EMP028', brand: 'BRD-010', proc: 'RET', shift: 'SHIFT-PM', pct: 60, primary: true },
    { emp: 'EMP033', brand: 'BRD-010', proc: 'CS', shift: 'SHIFT-GEN', pct: 45, primary: false },
    { emp: 'EMP029', brand: 'BRD-010', proc: 'ORD', shift: 'SHIFT-GEN', pct: 40, primary: false },
  ];

  for (const a of assignmentSpecs) {
    await prisma.employeeAssignment.create({
      data: {
        employeeId: employees[a.emp].id,
        brandId: brands[a.brand].id,
        processId: processes[a.proc].id,
        shiftId: shifts[a.shift].id,
        startDate: toUtcDate(2026, 1, 1),
        allocationPercent: a.pct,
        isPrimary: a.primary,
        isActive: true,
        notes: a.notes || null,
      },
    });
  }

  // 9. Holidays (Nov 2026, Dec 2026, Jan 2027)
  const holidayDefs = [
    { name: 'Thanksgiving Day', date: toUtcDate(2026, 11, 26), holidayType: 'PUBLIC', isMandatoryOff: false, description: 'National public holiday.' },
    { name: 'Client Annual Audit Holiday (Aurelia)', date: toUtcDate(2026, 12, 18), holidayType: 'CLIENT_SPECIFIC', brandId: brands['BRD-003'].id, isMandatoryOff: false, description: 'Aurelia Botanics internal warehouse shutdown.' },
    { name: 'Christmas Day', date: toUtcDate(2026, 12, 25), holidayType: 'PUBLIC', isMandatoryOff: false, description: 'Global public holiday (365-day brands remain operational).' },
    { name: 'Boxing Day Regional Holiday', date: toUtcDate(2026, 12, 26), holidayType: 'REGIONAL', region: 'EMEA/UK', isMandatoryOff: false, description: 'Regional public holiday.' },
    { name: 'New Year Day', date: toUtcDate(2027, 1, 1), holidayType: 'PUBLIC', isMandatoryOff: false, description: 'Global New Year public holiday.' },
  ];
  for (const h of holidayDefs) {
    await prisma.holiday.create({ data: h });
  }

  // 10. Coverage Rules (special date overrides & emergency working days)
  await prisma.coverageRule.createMany({
    data: [
      {
        brandId: brands['BRD-009'].id,
        processId: processes['CS'].id,
        ruleName: 'Apex Electronics Year-End Surge Staffing',
        ruleType: 'SPECIAL_OVERRIDE',
        effectiveDate: toUtcDate(2026, 12, 24),
        minStaffing: 2,
        maxStaffing: 4,
        isSpecialOperatingDay: true,
        notes: 'Holiday shopping surge requires minimum 2 CS agents.',
      },
      {
        brandId: brands['BRD-001'].id,
        processId: processes['CS'].id,
        ruleName: 'Velora Luxe Christmas Emergency Coverage',
        ruleType: 'SPECIAL_OVERRIDE',
        effectiveDate: toUtcDate(2026, 12, 25),
        minStaffing: 1,
        isEmergencyWorkingDay: true,
        isSpecialOperatingDay: true,
        notes: '365-day luxury SLA requires active CS coverage on Dec 25.',
      },
      {
        brandId: brands['BRD-010'].id,
        processId: processes['ORD'].id,
        ruleName: 'Meridian Apparel End-of-Season Dispatch Day',
        ruleType: 'SPECIAL_OVERRIDE',
        effectiveDate: toUtcDate(2026, 12, 26),
        minStaffing: 1,
        isSpecialOperatingDay: true,
        notes: 'Boxing Day order fulfillment override.',
      },
    ],
  });

  // 11. Employee Availability Overrides & Leave Requests (December 2026)
  await prisma.employeeAvailability.createMany({
    data: [
      { employeeId: employees['EMP009'].id, date: toUtcDate(2026, 12, 10), availabilityType: 'APPROVED_LEAVE', reason: 'Family travel', source: 'LEAVE_APPROVED', createdById: opsManagerUser.id },
      { employeeId: employees['EMP009'].id, date: toUtcDate(2026, 12, 11), availabilityType: 'APPROVED_LEAVE', reason: 'Family travel', source: 'LEAVE_APPROVED', createdById: opsManagerUser.id },
      { employeeId: employees['EMP016'].id, date: toUtcDate(2026, 12, 14), availabilityType: 'APPROVED_LEAVE', reason: 'Medical checkup', source: 'LEAVE_APPROVED', createdById: opsManagerUser.id },
      { employeeId: employees['EMP016'].id, date: toUtcDate(2026, 12, 15), availabilityType: 'APPROVED_LEAVE', reason: 'Medical checkup', source: 'LEAVE_APPROVED', createdById: opsManagerUser.id },
      { employeeId: employees['EMP025'].id, date: toUtcDate(2026, 12, 28), availabilityType: 'COMP_OFF', reason: 'Comp-off for Black Friday weekend shift', source: 'MANAGER_OVERRIDE', createdById: opsManagerUser.id },
      { employeeId: employees['EMP005'].id, date: toUtcDate(2026, 12, 20), availabilityType: 'PLANNED_LEAVE', reason: 'Requested winter leave (pending review)', source: 'EMPLOYEE_SUBMITTED', createdById: employees['EMP005'].userId },
    ],
  });

  await prisma.leaveRequest.createMany({
    data: [
      {
        employeeId: employees['EMP009'].id,
        leaveType: 'ANNUAL',
        startDate: toUtcDate(2026, 12, 10),
        endDate: toUtcDate(2026, 12, 11),
        totalDays: 2,
        reason: 'Annual family travel',
        status: 'APPROVED',
        impactWarning: false,
        reviewerId: opsManagerUser.id,
        reviewerComment: 'Approved; Pod Alpha has sufficient floaters.',
        reviewedAt: new Date(),
      },
      {
        employeeId: employees['EMP016'].id,
        leaveType: 'SICK',
        startDate: toUtcDate(2026, 12, 14),
        endDate: toUtcDate(2026, 12, 15),
        totalDays: 2,
        reason: 'Scheduled dental procedure',
        status: 'APPROVED',
        impactWarning: true,
        impactDetails: { affectedBrands: ['Apex Electronics'], note: 'Backup CS EMP017/EMP020 or NDR backup needed on Dec 14-15.' },
        reviewerId: opsManagerUser.id,
        reviewerComment: 'Approved with backup allocation from Beta pool.',
        reviewedAt: new Date(),
      },
      {
        employeeId: employees['EMP005'].id,
        leaveType: 'ANNUAL',
        startDate: toUtcDate(2026, 12, 20),
        endDate: toUtcDate(2026, 12, 22),
        totalDays: 3,
        reason: 'Personal holiday travel',
        status: 'PENDING',
        impactWarning: true,
        impactDetails: {
          affectedBrands: ['Velora Luxe'],
          affectedProcesses: ['Customer Support (CS)', 'Order Management'],
          message: 'EMP005 is primary dedicated specialist for 365-day brand Velora Luxe. Assign backup EMP003 before approval.',
        },
      },
      {
        employeeId: employees['EMP015'].id,
        leaveType: 'COMP_OFF',
        startDate: toUtcDate(2026, 12, 28),
        endDate: toUtcDate(2026, 12, 28),
        totalDays: 1,
        reason: 'Comp-off exchange for holiday coverage',
        status: 'PENDING',
        impactWarning: false,
        impactDetails: { affectedBrands: ['Apex Electronics'], message: 'EMP016 & EMP019 available for coverage.' },
      },
      {
        employeeId: employees['EMP022'].id,
        leaveType: 'CASUAL',
        startDate: toUtcDate(2026, 12, 4),
        endDate: toUtcDate(2026, 12, 5),
        totalDays: 2,
        reason: 'Personal errand',
        status: 'REJECTED',
        impactWarning: true,
        reviewerId: opsManagerUser.id,
        reviewerComment: 'Cannot approve without backup for TerraCraft Home NDR queue.',
        reviewedAt: new Date(),
      },
    ],
  });

  // 12. Initial Welcome Notifications & Audit Log
  await prisma.notification.createMany({
    data: [
      {
        userId: opsManagerUser.id,
        title: 'Leave Request Impact Flagged',
        message: 'Priya Nair (EMP005) requested leave Dec 20–22. Impact detected on Velora Luxe (365-day dedicated brand).',
        type: 'LEAVE_SUBMITTED',
        relatedEntityType: 'LeaveRequest',
      },
      {
        userId: superAdminUser.id,
        title: 'DataStraw Workforce Initialized',
        message: '38 employees, 10 brands, 4 pods, and 8 processes are ready for monthly roster generation.',
        type: 'SYSTEM',
      },
      {
        userId: employees['EMP001'].userId,
        title: 'Pod Alpha Readiness Check',
        message: 'Velora Luxe, Kinetix Gear, and Aurelia Botanics calendars are configured for December 2026.',
        type: 'SYSTEM',
      },
    ],
  });

  await prisma.auditLog.create({
    data: {
      actorId: superAdminUser.id,
      actorEmail: superAdminUser.email,
      actorRole: superAdminUser.role,
      action: 'SYSTEM_SEED',
      entityType: 'Database',
      afterValue: {
        employees: 38,
        brands: 10,
        pods: 4,
        processes: 8,
      },
    },
  });

  // 13. Generate real November 2026 (Published) & December 2026 (Draft) rosters using deterministic engine
  const novResult = await generateMonthlyRoster({
    year: 2026,
    month: 11,
    title: 'Company-Wide November 2026 Roster',
    createdById: opsManagerUser.id,
  });

  if (novResult.validation.hardConstraintPassed) {
    await prisma.roster.update({
      where: { id: novResult.roster.id },
      data: { status: 'PUBLISHED', publishedAt: toUtcDate(2026, 10, 28) },
    });
    await prisma.rosterApproval.createMany({
      data: [
        {
          rosterId: novResult.roster.id,
          versionNumber: 1,
          stage: 'SUBMITTED_FOR_POD_REVIEW',
          action: 'SUBMIT',
          actorId: opsManagerUser.id,
          comments: 'Submitted November company-wide schedule.',
        },
        {
          rosterId: novResult.roster.id,
          versionNumber: 1,
          stage: 'OPS_MANAGER_APPROVAL',
          action: 'APPROVE',
          actorId: opsManagerUser.id,
          comments: 'All coverage constraints validated.',
        },
        {
          rosterId: novResult.roster.id,
          versionNumber: 1,
          stage: 'PUBLISHED',
          action: 'PUBLISH',
          actorId: opsManagerUser.id,
          comments: 'Published for November operations.',
        },
      ],
    });
  }

  const decResult = await generateMonthlyRoster({
    year: 2026,
    month: 12,
    title: 'Company-Wide December 2026 Roster',
    createdById: opsManagerUser.id,
  });

  console.log(
    `[seed] Seeded 40 users, 38 employees, 4 pods, 10 brands, 8 processes, 8 skills, holidays, leaves & 2 rosters (Nov coverage ${novResult.validation.coveragePercent}%, Dec coverage ${decResult.validation.coveragePercent}%).`
  );
  return { superAdminUser, opsManagerUser, pods, brands, processes, employees, shifts, novRoster: novResult.roster, decRoster: decResult.roster };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isMain) {
  seedDatabase()
    .then(async () => {
      await prisma.$disconnect();
    })
    .catch(async (error) => {
      console.error('[seed] Failed:', error);
      await prisma.$disconnect();
      process.exit(1);
    });
}
