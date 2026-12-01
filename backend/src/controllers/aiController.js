import { z } from 'zod';
import { prisma } from '../config/database.js';
import { env } from '../config/env.js';
import { askWorkforceAssistant } from '../services/aiAssistantService.js';
import { NotFoundError } from '../utils/errors.js';
import { sendSuccess } from '../utils/response.js';

export const aiQuerySchema = z.object({
  question: z.string().trim().min(2).max(1500),
  conversationId: z.string().optional().nullable(),
  year: z.number().int().min(2024).max(2035).default(2026),
  month: z.number().int().min(1).max(12).default(12),
  rosterId: z.string().optional().nullable(),
});

export async function listAiConversations(req, res, next) {
  try {
    const conversations = await prisma.aiConversation.findMany({
      where: { userId: req.user.id },
      include: {
        messages: { orderBy: { createdAt: 'asc' } },
      },
      orderBy: { updatedAt: 'desc' },
      take: 25,
    });

    return sendSuccess(res, {
      geminiConfigured: Boolean(env.geminiApiKey),
      model: env.geminiModel,
      conversations,
    });
  } catch (error) {
    return next(error);
  }
}

export async function queryAiAssistant(req, res, next) {
  try {
    const { question, conversationId, year, month, rosterId } = req.body;
    const result = await askWorkforceAssistant({
      userId: req.user.id,
      conversationId,
      question,
      year,
      month,
      rosterId,
    });

    return sendSuccess(res, result, 'AI recommendation generated');
  } catch (error) {
    return next(error);
  }
}

export async function deleteAiConversation(req, res, next) {
  try {
    const { id } = req.params;
    const existing = await prisma.aiConversation.findFirst({ where: { id, userId: req.user.id } });
    if (!existing) throw new NotFoundError('AiConversation');
    await prisma.aiConversation.delete({ where: { id } });
    return sendSuccess(res, null, 'Conversation deleted');
  } catch (error) {
    return next(error);
  }
}
