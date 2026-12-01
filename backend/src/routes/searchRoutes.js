import { Router } from 'express';
import { prisma } from '../config/database.js';
import { authenticate } from '../middleware/auth.js';
import { sendSuccess } from '../utils/response.js';

const router = Router();
router.use(authenticate);

router.get('/', async (req, res, next) => {
  try {
    const q = String(req.query.q || '').trim();
    if (q.length < 2) {
      return sendSuccess(res, { employees: [], brands: [], processes: [], pods: [], rosters: [] });
    }

    const [employees, brands, processes, pods, rosters] = await Promise.all([
      prisma.employee.findMany({
        where: {
          OR: [
            { fullName: { contains: q, mode: 'insensitive' } },
            { employeeCode: { contains: q, mode: 'insensitive' } },
            { email: { contains: q, mode: 'insensitive' } },
          ],
        },
        select: { id: true, employeeCode: true, fullName: true, designation: true },
        take: 6,
      }),
      prisma.brand.findMany({
        where: {
          OR: [
            { name: { contains: q, mode: 'insensitive' } },
            { brandCode: { contains: q, mode: 'insensitive' } },
          ],
        },
        select: { id: true, brandCode: true, name: true, priority: true },
        take: 6,
      }),
      prisma.process.findMany({
        where: {
          OR: [
            { name: { contains: q, mode: 'insensitive' } },
            { code: { contains: q, mode: 'insensitive' } },
          ],
        },
        select: { id: true, code: true, name: true },
        take: 5,
      }),
      prisma.pod.findMany({
        where: {
          OR: [
            { name: { contains: q, mode: 'insensitive' } },
            { code: { contains: q, mode: 'insensitive' } },
          ],
        },
        select: { id: true, code: true, name: true },
        take: 4,
      }),
      prisma.roster.findMany({
        where: { title: { contains: q, mode: 'insensitive' } },
        select: { id: true, title: true, month: true, year: true, status: true },
        take: 4,
      }),
    ]);

    return sendSuccess(res, { employees, brands, processes, pods, rosters });
  } catch (error) {
    return next(error);
  }
});

export default router;
