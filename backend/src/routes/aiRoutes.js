import { Router } from 'express';
import {
  aiQuerySchema,
  deleteAiConversation,
  listAiConversations,
  queryAiAssistant,
} from '../controllers/aiController.js';
import { authenticate } from '../middleware/auth.js';
import { aiLimiter } from '../middleware/rateLimit.js';
import { validate } from '../middleware/validate.js';

const router = Router();

router.use(authenticate);
router.get('/conversations', listAiConversations);
router.post('/chat', aiLimiter, validate({ body: aiQuerySchema }), queryAiAssistant);
router.delete('/conversations/:id', deleteAiConversation);

export default router;
